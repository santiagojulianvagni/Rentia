'use client';

// Mercado Pago de la tienda en el panel: tarjeta de Integraciones y la sección «Mercado Pago»
// (al lado de Cashflow). Rentia solo lee: no puede mover ni retirar plata.
import { HandCoins, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { confirmDialog } from './rp-confirm';
import RetryNotice from './retry-notice';
import { laterPayout, type MpSummary } from '../../lib/mercadopago-money';
import type { MercadoPagoPanel } from '../../server/mercadopago-view';
import '../../app/panel/area-operacion.css';
import '../../app/panel/area-mercado-pago.css';

export type MercadoPagoView=MercadoPagoPanel;
export type MercadoPagoConnection=NonNullable<MercadoPagoPanel['connection']>;
export type MercadoPagoMoney=NonNullable<MercadoPagoPanel['money']>;

const URL_MESSAGES:Record<string,string>={
  connected:'Mercado Pago quedó conectado. Rentia solo mira: no puede mover ni retirar tu plata.',
  not_configured:'La conexión con Mercado Pago todavía no está habilitada.',
  forbidden:'Solo quien administra las conexiones de la cuenta puede conectar Mercado Pago.',
  denied:'No se autorizó el acceso a Mercado Pago. Podés conectarlo cuando quieras.',
  oauth:'Mercado Pago no envió un código válido. Probá conectar de nuevo.',
  state:'No pudimos validar la vuelta desde Mercado Pago. Empezá la conexión de nuevo desde Rentia.',
  session:'Tu sesión de Rentia cambió durante la autorización. Volvé a ingresar y conectá de nuevo.',
  connection:'No pudimos completar la conexión con Mercado Pago. Probá de nuevo en unos minutos.',
};
const REFRESH_ERRORS:Record<string,string>={
  too_soon:'Ya actualizamos hace poco. Probá de nuevo en unos minutos.',
  reauthorize:'Mercado Pago pidió volver a conectar la cuenta.',
  rate_limit:'Mercado Pago pidió una pausa. Probá de nuevo en unos minutos.',
  forbidden:'Mercado Pago no nos dejó leer tus cobros. Volvé a conectar y aceptá los permisos.',
};
const refreshError=(code:string|null|undefined)=>code?REFRESH_ERRORS[code]||'No pudimos leer Mercado Pago. Probá de nuevo en unos minutos.':'';

const asDate=(day:string)=>new Date(`${day}T12:00:00Z`);
const dayShort=new Intl.DateTimeFormat('es-AR',{weekday:'short',day:'numeric',month:'short',timeZone:'UTC'});
const dayMonth=new Intl.DateTimeFormat('es-AR',{day:'numeric',month:'short',timeZone:'America/Argentina/Buenos_Aires'});
const fullDate=new Intl.DateTimeFormat('es-AR',{day:'numeric',month:'numeric',year:'numeric',timeZone:'America/Argentina/Buenos_Aires'});
const pct=(value:number)=>`${new Intl.NumberFormat('es-AR',{minimumFractionDigits:1,maximumFractionDigits:1}).format(value*100)}%`;
const oneDecimal=(value:number)=>new Intl.NumberFormat('es-AR',{maximumFractionDigits:1}).format(value);
const plural=(count:number,one:string,many:string)=>`${count.toLocaleString('es-AR')} ${count===1?one:many}`;

export function relativeTime(value:string|null,now=Date.now()) {
  const time=Date.parse(value||'');
  if(!Number.isFinite(time))return 'todavía sin datos';
  const minutes=Math.max(0,Math.round((now-time)/60000));
  if(minutes<1)return 'recién';
  if(minutes<60)return `hace ${plural(minutes,'minuto','minutos')}`;
  const hours=Math.round(minutes/60);
  if(hours<24)return `hace ${plural(hours,'hora','horas')}`;
  return `hace ${plural(Math.round(hours/24),'día','días')}`;
}

// Lo guardado más viejo que esto se actualiza solo al abrir la sección.
const STALE_MS=60*60_000;
const HISTORY_ROUNDS=12;

// Estado de la sección: lo que guarda Rentia de Mercado Pago para el período elegido, el botón de actualizar
// y la opción del Cashflow. Al abrirla se actualiza sola si hace rato que no se lee, y trae los cobros viejos
// que falten.
export function useMercadoPago(query:string,canManage:boolean) {
  const [view,setView]=useState<MercadoPagoView|null>(null);
  const [failed,setFailed]=useState(false);
  const [busy,setBusy]=useState(false);
  const [updating,setUpdating]=useState(false);
  const [message,setMessage]=useState('');
  const latest=useRef(query),started=useRef(false);
  const load=useCallback(async()=>{
    latest.current=query;
    try {
      const response=await fetch(`/api/mercadopago?${query}`,{cache:'no-store'});
      if(!response.ok)throw new Error(String(response.status));
      const next=await response.json() as MercadoPagoView;
      // Si mientras tanto se eligió otro período, esta respuesta ya no va.
      if(latest.current===query){setView(next);setFailed(false);}
    } catch { if(latest.current===query)setFailed(true); }
  },[query]);
  useEffect(()=>{queueMicrotask(()=>void load());},[load]);
  const send=useCallback(async(body:Record<string,unknown>)=>{
    const asked=latest.current;
    const response=await fetch(`/api/mercadopago?${asked}`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
    const result=await response.json().catch(()=>({})) as Partial<MercadoPagoView>&{error?:string|null;ok?:boolean};
    if(result.connection!==undefined&&latest.current===asked)setView({available:result.available??false,cooldownSeconds:result.cooldownSeconds??300,connection:result.connection??null,money:result.money??null} as MercadoPagoView);
    return {status:response.status,ok:response.ok&&!result.error,error:result.error||null,connection:result.connection};
  },[]);
  const post=useCallback(async(body:Record<string,unknown>)=>{
    setBusy(true);setMessage('');
    try {
      const result=await send(body);
      if(!result.ok)setMessage(result.status===403?'No tenés permiso para cambiar esto.':refreshError(result.error||'unavailable'));
      else if(body.action==='refresh')setMessage('Listo: actualizamos tu Mercado Pago.');
    } catch { setMessage(refreshError('unavailable')); }
    finally { setBusy(false); }
  },[send]);
  const connection=view?.connection;
  useEffect(()=>{
    if(started.current||!canManage||connection?.status!=='connected')return;
    started.current=true;
    const stale=Date.now()-(Date.parse(connection.fetchedAt||'')||0)>STALE_MS;
    if(!stale&&connection.historyDone)return;
    void (async()=>{
      setUpdating(true);
      try {
        let done=connection.historyDone;
        if(stale){const result=await send({action:'refresh'});if(result.connection)done=result.connection.historyDone;}
        for(let round=0;!done&&round<HISTORY_ROUNDS;round++) {
          const result=await send({action:'history'});
          if(!result.ok||!result.connection)break;
          done=result.connection.historyDone;
        }
      } catch { /* queda lo guardado; el botón y la tarea diaria lo vuelven a intentar */ }
      finally { setUpdating(false); }
    })();
  },[connection,canManage,send]);
  const refresh=useCallback(()=>post({action:'refresh'}),[post]);
  const setCashflow=useCallback((enabled:boolean)=>post({action:'cashflow',enabled}),[post]);
  const disconnect=useCallback(async()=>{
    const result=await disconnectMercadoPago();
    if(result.ok)setView(current=>current?{...current,connection:null,money:null} as MercadoPagoView:current);
    if(result.message)setMessage(result.message);
  },[]);
  return {view,failed,busy,updating,message,load,refresh,setCashflow,disconnect};
}

async function disconnectMercadoPago():Promise<{ok:boolean;message:string}> {
  if(!await confirmDialog({title:'¿Desconectar Mercado Pago?',message:'Rentia borra el permiso y los cobros que leyó, y deja de mostrar tu plata de Mercado Pago. Las ventas que ya tienen la comisión real la conservan. Podés volver a conectarlo cuando quieras.',confirmLabel:'Desconectar',danger:true}))return {ok:false,message:''};
  const response=await fetch('/api/integrations/mercadopago/disconnect',{method:'POST'}).catch(()=>null);
  if(response?.ok)return {ok:true,message:'Mercado Pago se desconectó. Rentia ya no lee tu cuenta.'};
  return {ok:false,message:response?.status===403?'Solo quien administra las conexiones puede desconectar Mercado Pago.':'No pudimos desconectar Mercado Pago. Probá de nuevo en unos minutos.'};
}

// Estado para la tarjeta de Integraciones: sale del área Configuración (no de Finanzas), así quien
// maneja las conexiones la ve aunque no pueda ver la plata.
type MercadoPagoStatus={available:boolean;connection:{status:'connected'|'reauthorize';mpUserId:string;fetchedAt:string|null}|null};
function useMercadoPagoStatus() {
  const [view,setView]=useState<MercadoPagoStatus|null>(null);
  const [message,setMessage]=useState('');
  useEffect(()=>{
    let cancelled=false;
    fetch('/api/integrations/mercadopago/status',{cache:'no-store'}).then(response=>response.ok?response.json() as Promise<MercadoPagoStatus>:null).then(value=>{if(!cancelled&&value)setView(value);}).catch(()=>undefined);
    return ()=>{cancelled=true;};
  },[]);
  const disconnect=useCallback(async()=>{
    const result=await disconnectMercadoPago();
    if(result.ok)setView(current=>current?{...current,connection:null}:current);
    if(result.message)setMessage(result.message);
  },[]);
  return {view,message,disconnect};
}

function Switch({on,set,disabled,children}:{on:boolean;set:(value:boolean)=>void;disabled?:boolean;children:ReactNode}) {
  return <label className="p-op-switch" style={disabled?{opacity:.6}:undefined}><input type="checkbox" checked={on} disabled={disabled} onChange={event=>set(event.target.checked)}/><i/>{children}</label>;
}

function ConnectButton({label='Conectar Mercado Pago'}:{label?:string}) {
  return <a className="p-mp-btn" href="/api/integrations/mercadopago/start"><HandCoins size={16} aria-hidden="true"/>{label}</a>;
}

// Tarjeta de Integraciones. Sin las credenciales de la app de Mercado Pago en el servidor, «Próximamente».
export function MercadoPagoIntegrationCard({canManage,index=6,onOpen,onConnection}:{canManage:boolean;index?:number;onOpen?:()=>void;onConnection?:(connected:boolean)=>void}) {
  const {view,message,disconnect}=useMercadoPagoStatus();
  const style={'--i':index} as CSSProperties;
  const connection=view?.connection||null;
  useEffect(()=>{if(view)onConnection?.(Boolean(view.connection));},[view,onConnection]);
  const logo=<img className="p-logo32 p-lg p-mp-logo" src="/brands/mercado-pago.svg" alt=""/>;
  if(!view?.available&&!connection)return <div className="p-card p-reveal p-integCard p-integSoon" style={style}><div className="p-integ">{logo}<div className="p-meta"><b>Mercado Pago</b><span className="p-chip p-n">Próximamente</span><p>Tu plata disponible, lo que se libera cada día y las comisiones reales de tus cobros.</p></div><div className="p-actions"><button type="button" className="p-btn" disabled>Próximamente</button></div></div></div>;
  return <div className="p-card p-reveal p-integCard" style={style}><div className="p-integ">{logo}
    <div className="p-meta"><b>Mercado Pago</b>{connection?.status==='connected'&&<span className="p-chip p-g">✓ Conectada</span>}{connection?.status==='reauthorize'&&<span className="p-chip p-a">Volver a conectar</span>}
      <p>Plata disponible, lo que se libera cada día, comisiones y devoluciones de tus cobros.</p>
      <small>{connection?`Cuenta ${connection.mpUserId} · actualizado ${relativeTime(connection.fetchedAt)}`:'OAuth 2 · solo lectura: Rentia no puede mover ni retirar tu plata'}</small>
      {message&&<small aria-live="polite">{message}</small>}
    </div>
    <div className="p-actions">{connection
      ?<>{connection.status==='reauthorize'&&canManage?<a className="p-btn p-primary" href="/api/integrations/mercadopago/start">Volver a conectar</a>:<button type="button" className="p-btn" onClick={onOpen}>Ver mi plata</button>}{canManage&&<button type="button" className="p-btn" onClick={()=>void disconnect()}>Desconectar</button>}</>
      :canManage?<a className="p-btn p-primary" href="/api/integrations/mercadopago/start">Conectar</a>:<small className="p-sub">Solo quien administra la cuenta puede conectarla.</small>}
    </div>
  </div></div>;
}

// Mensaje de la vuelta desde Mercado Pago (?mp=connected o ?mp_error=…).
function useUrlMessage() {
  const [text,setText]=useState<{text:string;ok:boolean}|null>(null);
  useEffect(()=>{
    const params=new URLSearchParams(window.location.search);
    const error=params.get('mp_error'),ok=params.get('mp');
    queueMicrotask(()=>{
      if(error)setText({text:URL_MESSAGES[error]||URL_MESSAGES.connection,ok:false});
      else if(ok==='connected')setText({text:URL_MESSAGES.connected,ok:true});
    });
  },[]);
  return text;
}

const MAX_DAYS=10;
const FIRST_PAYMENTS=6;

// Cuánto cambió contra el período anterior, en palabras.
function change(value:number,previous:number|undefined) {
  if(previous===undefined||!(previous>0))return '';
  const diff=Math.round((value/previous-1)*100);
  return diff===0?'Igual que en el período anterior':`${Math.abs(diff).toLocaleString('es-AR')}% ${diff>0?'más':'menos'} que en el período anterior`;
}

const parsePercent=(value:string)=>{const clean=value.trim().replace(',','.');return /^\d{1,2}(\.\d{0,3})?$/.test(clean)?Number(clean):null;};

// «¿Te conviene cobrar más tarde?»: la comisión por esperar la pone la tienda (Mercado Pago no la informa).
function LaterPayoutCard({month,money,onNavigate}:{month:MercadoPagoMoney['month'];money:(value:number)=>string;onNavigate?:(section:string)=>void}) {
  const [percent,setPercent]=useState('');
  const [days,setDays]=useState('');
  const [plusIva,setPlusIva]=useState(true);
  const offered=parsePercent(percent),wait=/^\d{1,3}$/.test(days.trim())?Number(days):null;
  const result=offered===null?null:laterPayout({collected:month.collected,processing:month.processing,offeredPercent:offered,plusIva,days:wait??0});
  return <div className="p-card p-reveal p-mp-later">
    <div className="p-cardHead"><div><span className="p-eyebrowS">CUENTA RÁPIDA</span><h3>¿Te conviene cobrar más tarde?</h3><p className="p-sub">Mercado Pago cobra menos si esperás para recibir la plata.</p><p className="p-sub">En los últimos 30 días su comisión fue de {pct(month.processing/month.collected)}, con IVA.</p></div></div>
    <div className="p-mp-laterFields">
      <label><span>Comisión que te ofrece</span><span className="p-input"><input value={percent} onChange={event=>setPercent(event.target.value)} inputMode="decimal" placeholder="Ej.: 4,5" aria-label="Comisión que te ofrece Mercado Pago (%)"/><span>%</span></span></label>
      <label><span>Días que tenés que esperar</span><span className="p-input"><input value={days} onChange={event=>setDays(event.target.value)} inputMode="numeric" placeholder="Ej.: 18" aria-label="Días que tenés que esperar"/><span>días</span></span></label>
    </div>
    <Switch on={plusIva} set={setPlusIva}>Sumarle el IVA (Mercado Pago la muestra sin IVA)</Switch>
    {percent.trim()&&offered===null&&<p className="p-mp-laterError" role="alert">Escribí un porcentaje, por ejemplo 4,5.</p>}
    {result&&<div className={`p-mp-laterResult ${result.saving>0?'':'p-mp-laterNo'}`} aria-live="polite">
      <b>{result.saving>0?`Ahorrarías unos ${money(result.saving)} por mes`:'Con esa comisión no ahorrás nada'}</b>
      <p>Pagarías {pct(result.offeredRate)} en vez de {pct(result.currentRate)}, con ventas como las de los últimos 30 días.</p>
      {result.saving>0&&wait!==null&&wait>0&&<><p>A cambio, siempre tendrías unos {money(result.waiting)} en espera.</p><button type="button" className="p-linkBtn" onClick={()=>onNavigate?.('cashflow')}>Mirá si tu caja lo aguanta</button></>}
    </div>}
    <p className="p-sub" style={{margin:'10px 0 0'}}>La comisión de cada plazo la ves en tu cuenta de Mercado Pago, donde elegís cuándo recibir la plata.</p>
  </div>;
}

export function MercadoPagoSummaryView({connection,data,period,money,canManage,busy,updating,onRefresh,onCashflow,onDisconnect,onNavigate,message,now}:{connection:MercadoPagoConnection;data:MercadoPagoMoney;period:string;money:(value:number)=>string;canManage:boolean;busy:boolean;updating:boolean;onRefresh:()=>void;onCashflow:(enabled:boolean)=>void;onDisconnect:()=>void;onNavigate?:(section:string)=>void;message?:string;now:number}) {
  const [all,setAll]=useState(false);
  const summary:MpSummary|null=connection.summary;
  const today=new Date(now-3*60*60*1000).toISOString().slice(0,10);
  // Los días que ya pasaron desde la última lectura no se muestran como «por liberar».
  const days=useMemo(()=>(summary?.releases.days||[]).filter(day=>day.date>=today&&Date.parse(`${day.date}T23:59:59-03:00`)>now),[summary,today,now]);
  const releaseTotal=days.reduce((sum,day)=>sum+day.amount,0);
  const releaseCount=days.reduce((sum,day)=>sum+day.payments,0);
  const meliTotal=days.reduce((sum,day)=>sum+day.meliAmount,0);
  const max=Math.max(1,...days.map(day=>day.amount));
  const cooldownLeft=connection.attemptedAt?Math.max(0,5*60_000-(now-Date.parse(connection.attemptedAt))):0;
  const current=data.period,previous=data.previous,discounted=current.feeTotal+current.deductionTotal;
  const instant=current.releaseDays!==null&&current.releaseDays<.5;
  // Lo devuelto de ventas de este período ya está restado arriba: acá va solo si hubo algo más.
  const otherRefunds=current.refunds.count>0&&Math.abs(current.refunds.amount-current.partialRefunds)>.5;
  const quiet=!current.refunds.count&&!current.chargebacks.count,extra=otherRefunds||current.chargebacks.count>0;
  const pending=data.orders.total-data.orders.matched;
  return <>
    <div className="p-mp-bar">
      {connection.status==='connected'?<span className="p-chip p-g">✓ Conectado</span>:<span className="p-chip p-a">Hay que volver a conectar</span>}
      <span className="p-mp-dim" aria-live="polite">{updating?'Actualizando con Mercado Pago…':connection.fetchedAt?<>Actualizado {relativeTime(connection.fetchedAt,now)}</>:'Todavía sin datos'}</span>
      <span className="p-mp-spacer"/>
      <Switch on={connection.useInCashflow} set={onCashflow} disabled={!canManage||busy}>Sumar a la plata por cobrar del Cashflow</Switch>
      {connection.status==='connected'&&<button type="button" className={`p-btn p-small ${busy?'p-spin':''}`} onClick={onRefresh} disabled={busy||updating||!canManage||cooldownLeft>0} title={cooldownLeft>0?'Podés actualizar de nuevo en unos minutos':undefined}><RefreshCw className="p-i" aria-hidden="true"/>{busy?'Actualizando…':'Actualizar ahora'}</button>}
    </div>
    {message&&<div className="p-note" aria-live="polite">{message}</div>}
    {connection.status==='reauthorize'&&<div className="p-notice p-warning" role="status"><div><b>Mercado Pago pidió volver a conectar</b><p>El permiso venció o lo quitaste desde Mercado Pago. Mostramos lo último que leímos.</p></div>{canManage&&<ConnectButton label="Volver a conectar"/>}</div>}
    {connection.error&&connection.status==='connected'&&<div className="p-note p-warn">{refreshError(connection.error)} Mostramos lo último que leímos.</div>}
    {!connection.liveMode&&<div className="p-note">Esta cuenta de Mercado Pago es de prueba: los números no son plata real.</div>}
    {data.mediations.count>0&&<div className="p-notice p-warning" role="status"><div><b>Tenés {money(data.mediations.amount)} retenidos por {plural(data.mediations.count,'reclamo abierto','reclamos abiertos')}</b><p>Mercado Pago libera esa plata cuando se resuelve el reclamo.</p></div></div>}
    {!connection.fetchedAt?<div className="p-empty" role="status">{updating?'Estamos leyendo tu Mercado Pago. Tarda menos de un minuto.':'Todavía no leímos tu Mercado Pago. Tocá «Actualizar ahora» o esperá a la actualización de mañana.'}</div>:<>
      {!connection.historyDone&&(connection.historyFrom===null||data.coveredFrom)&&<div className="p-note" role="status">{updating?'Estamos trayendo tus cobros anteriores: los números se completan solos en un momento.':connection.historyFrom===null?'Todavía faltan traer tus cobros anteriores. Algunos números pueden quedar cortos.':`Por ahora tenemos tus cobros desde el ${fullDate.format(new Date(connection.historyFrom))}. Los anteriores se van sumando solos.`}</div>}
      {connection.historyDone&&data.coveredFrom&&<div className="p-note">Mercado Pago comparte los cobros de los últimos 12 meses: estos números arrancan el {fullDate.format(new Date(data.coveredFrom))}.</div>}
      {summary?.partial&&<div className="p-note">Tenés muchos movimientos y esta vez no entraron todos. Los que faltan se suman en la próxima actualización.</div>}
      <div className="p-grid p-g4 p-mp-kpis" style={{marginBottom:16}}>
        <div className="p-card p-kpi p-hero p-reveal"><small><span className="p-kpiLabel">Cobraste</span></small><b className="p-mono">{money(current.collected)}</b><span className="p-sub">{current.payments?plural(current.payments,'venta','ventas'):'Sin ventas en este período'}</span>{change(current.collected,previous?.collected)&&<span className="p-sub">{change(current.collected,previous?.collected)}</span>}</div>
        <div className="p-card p-kpi p-reveal" style={{'--i':1} as CSSProperties}><small><span className="p-kpiLabel">Te descontaron</span></small><b className={`p-mono ${discounted?'p-neg':''}`}>{money(discounted?-discounted:0)}</b>{current.collected>0&&<span className="p-sub">{pct(discounted/current.collected)} de lo cobrado</span>}{previous&&previous.collected>0&&<span className="p-sub">Antes: {pct((previous.feeTotal+previous.deductionTotal)/previous.collected)}</span>}</div>
        <div className="p-card p-kpi p-reveal" style={{'--i':2} as CSSProperties}><small><span className="p-kpiLabel">Te quedó</span></small><b className="p-mono">{money(current.kept)}</b>{current.collected>0&&<span className="p-sub">De cada $ 100 te quedaron $ {oneDecimal(current.kept/current.collected*100)}</span>}</div>
        <div className="p-card p-kpi p-reveal" style={{'--i':3} as CSSProperties}><small><span className="p-kpiLabel">Por liberar</span></small><b className="p-mono">{money(releaseTotal)}</b><span className="p-sub">{releaseCount?`${plural(releaseCount,'cobro','cobros')} · lo que te queda, ya sin descuentos`:instant?'Cobrás en el momento: no queda nada en espera':'No hay plata en espera'}</span></div>
      </div>
      <div className="p-mp-split">
        <div className="p-card p-reveal">
          <div className="p-cardHead"><div><span className="p-eyebrowS" translate="no" style={{textTransform:'uppercase'}}>{period}</span><h3>A dónde fue la plata que cobraste</h3><span className="p-sub">Tus ventas cobradas con Mercado Pago, sin las de Mercado Libre.</span></div></div>
          {current.payments?<div className="p-mp-kvs">
            <div className="p-kv"><span><b style={{color:'var(--text)'}}>Cobraste</b></span><b className="p-mono">{money(current.collected)}</b></div>
            {current.fees.map(row=><div key={`${row.type}:${row.name}`} className="p-kv"><span>{row.label}{row.type==='other'&&row.name&&<small>Es el nombre que le da Mercado Pago.</small>}{row.type==='platform'&&<small>En Tiendanube es el costo por transacción de tu plan.</small>}</span><b className="p-mono p-neg">{money(-row.amount)}</b></div>)}
            {current.fees.length>1&&current.rate!==null&&<p className="p-mp-subtotal"><span>Total de comisiones: {money(current.feeTotal)}, el {pct(current.rate)} de lo cobrado.</span></p>}
            {current.deductions.map(row=><div key={row.label} className="p-kv"><span>{row.label}<small>No es comisión de Mercado Pago.</small></span><b className="p-mono">{money(-row.amount)}</b></div>)}
            {current.unnamed>0&&<div className="p-kv"><span>Otras retenciones<small>Suelen ser impuestos. Mercado Pago no informa cuáles.</small></span><b className="p-mono">{money(-current.unnamed)}</b></div>}
            {current.partialRefunds>0&&<div className="p-kv"><span>Devolviste de esas ventas</span><b className="p-mono">{money(-current.partialRefunds)}</b></div>}
            <div className="p-kv p-mp-kept"><span><b style={{color:'var(--text)'}}>Te quedó</b></span><b className="p-mono p-pos">{money(current.kept)}</b></div>
          </div>:<p className="p-sub">No cobraste ventas con Mercado Pago en este período.</p>}
          {data.orders.total>0&&data.orders.matched>0&&<div className="p-mp-truth"><b>{pending===0?'Tu ganancia ya usa estas comisiones reales':`Tu ganancia usa la comisión real en ${data.orders.matched.toLocaleString('es-AR')} de ${plural(data.orders.total,'venta','ventas')}`}</b>
            {pending>0&&<p>{pending===1?'La que falta usa una comisión estimada hasta que encontremos su cobro.':'Las que faltan usan una comisión estimada hasta que encontremos su cobro.'}</p>}
            {current.deductionTotal>0&&<p>Las retenciones no se restan de tu ganancia: muchas se descuentan de los impuestos que pagás. Preguntale a tu contador si podés recuperarlas.</p>}
          </div>}
          {quiet?<p className="p-sub" style={{margin:'12px 0 0'}}>Sin devoluciones ni contracargos en este período.</p>:extra&&<div className="p-mp-kvs" style={{marginTop:10}}>
            {otherRefunds&&<div className="p-kv"><span>Devoluciones<small>{plural(current.refunds.count,'devolución hecha','devoluciones hechas')} en este período, de ventas de cualquier fecha</small></span><b className="p-mono">{money(-current.refunds.amount)}</b></div>}
            {current.chargebacks.count>0&&<div className="p-kv"><span>Contracargos<small>{plural(current.chargebacks.count,'cobro','cobros')} que el comprador desconoció con su tarjeta</small></span><b className="p-mono p-neg">{money(-current.chargebacks.amount)}</b></div>}
          </div>}
        </div>
        <div className="p-mp-side">
          {(days.length>0||!instant)&&<div className="p-card p-reveal">
            <div className="p-cardHead"><div><span className="p-eyebrowS">DESDE HOY</span><h3>Qué plata te entra cada día</h3><span className="p-sub">{connection.useInCashflow?'Pasa a «Plata por cobrar» y al calendario de Cashflow.':'No se suma al Cashflow: lo apagaste arriba.'}</span></div></div>
            {days.length?days.slice(0,MAX_DAYS).map(day=><div key={day.date} className="p-mp-release">
              <span>{dayShort.format(asDate(day.date))}</span>
              <div className="p-mp-releaseBar" style={{width:`${day.amount/max*100}%`}} title={`${dayShort.format(asDate(day.date))}: se liberan ${money(day.amount)} de ${plural(day.payments,'cobro','cobros')}`}/>
              <b className="p-mono">{money(day.amount)}</b>
            </div>):<p className="p-sub">No hay plata en espera.</p>}
            {days.length>MAX_DAYS&&<div className="p-mp-release"><span>Y {plural(days.length-MAX_DAYS,'día más','días más')}</span><span/><b className="p-mono">{money(days.slice(MAX_DAYS).reduce((sum,day)=>sum+day.amount,0))}</b></div>}
            {meliTotal>0&&<p className="p-sub" style={{margin:'8px 0 0'}}>Incluye {money(meliTotal)} de ventas de Mercado Libre. En Cashflow esas ventas ya se cuentan por su envío, así que no se suman dos veces.</p>}
            {current.releaseDays!==null&&<p className="p-sub" style={{margin:'10px 0 0'}}>{instant?'Hoy cobrás en el momento.':`En promedio, tu plata tarda unos ${oneDecimal(current.releaseDays)} días en liberarse.`}</p>}
          </div>}
          {data.month.collected>0&&data.month.processing>0&&<LaterPayoutCard month={data.month} money={money} onNavigate={onNavigate}/>}
          {summary?.balance&&<div className="p-note">Disponible para retirar, según Mercado Pago: <b>{money(summary.balance.available)}</b></div>}
        </div>
      </div>
      {data.recent.length>0&&<div className="p-card p-reveal" style={{marginBottom:16}}>
        <div className="p-cardHead"><div><h3>Últimos cobros</h3><span className="p-sub">Tocá el número de la venta para ver su ganancia.</span></div></div>
        <div className="p-mp-kvs">{data.recent.slice(0,all?undefined:FIRST_PAYMENTS).map(item=><div key={item.id} className="p-kv"><span><span translate="no">{dayMonth.format(new Date(item.date))} · {item.description||'Cobro'}</span>
          <small>{item.order?<a className="p-linkBtn" href={`/panel?section=ordenes&order=${encodeURIComponent(item.order.id)}&provider=${encodeURIComponent(item.order.provider)}`}>Venta #{item.order.number||item.order.id}</a>:item.meli?'Venta de Mercado Libre':'No encontramos su venta en tu tienda'}</small></span>
          <b className="p-mono">{money(item.amount)}{item.net!==null&&<small>te quedan {money(item.net)}</small>}</b></div>)}</div>
        {data.recent.length>FIRST_PAYMENTS&&<button type="button" className="p-btn p-small" style={{marginTop:10}} onClick={()=>setAll(value=>!value)}>{all?'Ver menos':data.recent.length-FIRST_PAYMENTS===1?'Ver 1 cobro más':`Ver ${data.recent.length-FIRST_PAYMENTS} cobros más`}</button>}
        {all&&data.recentTotal>data.recent.length&&<p className="p-sub" style={{margin:'8px 0 0'}}>Mostramos los últimos {data.recent.length} de {data.recentTotal.toLocaleString('es-AR')} cobros del período.</p>}
      </div>}
      {current.transfers.count>0&&<div className="p-note">Aparte te entraron {money(current.transfers.amount)} en {plural(current.transfers.count,'transferencia','transferencias')}. No lo contamos como ventas.</div>}
      {current.otherCurrency>0&&<div className="p-note">{plural(current.otherCurrency,'cobro en otra moneda no se suma','cobros en otra moneda no se suman')} a estos números (todo está en pesos).</div>}
      {current.estimated>0&&<div className="p-note">En {plural(current.estimated,'cobro','cobros')} Mercado Pago no informó lo que te queda: lo estimamos con el cobro menos los descuentos que sí informó.</div>}
    </>}
    <details className="p-mp-rules">
      <summary>Cómo calculamos cada número</summary>
      <ul>
        <li><b>Cobraste:</b> las ventas aprobadas en el período que elegiste arriba. No cuenta las de Mercado Libre (sus cargos están en Cargos de Mercado Libre) ni las que devolviste enteras.</li>
        <li><b>Comisiones:</b> lo que te cobra Mercado Pago por esas ventas, con IVA. Es un costo.</li>
        <li><b>Retenciones:</b> lo demás que te descuenta y no es comisión, como los impuestos.</li>
        <li><b>Te quedó:</b> lo que cobraste menos las comisiones, las retenciones y lo que devolviste de esas ventas.</li>
        <li><b>Por liberar:</b> cobros aprobados que Mercado Pago te entrega en los próximos 60 días. Es lo que hay ahora, no cambia con el período.</li>
        <li><b>Tu ganancia:</b> buscamos el cobro de cada venta por su monto exacto y su fecha, y usamos la comisión que te cobró Mercado Pago en vez de una estimada.</li>
        <li><b>Transferencias:</b> la plata que te transfieren o que ingresás vos no es una venta. La mostramos aparte.</li>
        <li><b>En Cashflow:</b> se suma lo que se libera desde mañana, sin las ventas de Mercado Libre (el Cashflow ya las cuenta al entregarse).</li>
        <li><b>Tu saldo:</b> Mercado Pago no lo comparte con Rentia. Lo ves en su app.</li>
        <li>Rentia lee Mercado Pago cuando abrís esta sección, cuando tocás «Actualizar ahora» y una vez por día. Solo mira: no puede mover ni retirar plata.</li>
      </ul>
    </details>
    {canManage&&<button type="button" className="p-linkBtn" onClick={onDisconnect}>Desconectar Mercado Pago</button>}
  </>;
}

export default function MercadoPagoSection({query,period,money,canManage,onNavigate}:{query:string;period:string;money:(value:number)=>string;canManage:boolean;onNavigate?:(section:string)=>void}) {
  const state=useMercadoPago(query,canManage);
  const urlMessage=useUrlMessage();
  const [now,setNow]=useState(()=>Date.now());
  useEffect(()=>{const timer=window.setInterval(()=>setNow(Date.now()),60_000);return ()=>window.clearInterval(timer);},[]);
  useEffect(()=>{queueMicrotask(()=>setNow(Date.now()));},[state.view]);
  const {view,failed}=state,connection=view?.connection||null;
  return <section>
    <div className="p-head"><div><div className="p-eyebrow">FINANZAS · MERCADO PAGO</div><h1>Tu plata en <em>Mercado Pago</em></h1><p>Cuánto cobraste, cuánto te descontaron y cuánto te quedó, sin entrar a la app.</p></div></div>
    {urlMessage&&<div className={`p-note ${urlMessage.ok?'':'p-warn'}`} role="status">{urlMessage.text}</div>}
    {failed&&<RetryNotice title="No pudimos cargar Mercado Pago" text={view?'Mostramos lo último que habíamos cargado.':undefined} onRetry={()=>void state.load()}/>}
    {!view?!failed&&<div className="p-empty" role="status">Cargando…</div>
    :connection&&view.money?<MercadoPagoSummaryView connection={connection} data={view.money} period={period} money={money} canManage={canManage} busy={state.busy} updating={state.updating} message={state.message} now={now} onRefresh={()=>void state.refresh()} onCashflow={enabled=>void state.setCashflow(enabled)} onDisconnect={()=>void state.disconnect()} onNavigate={onNavigate}/>
    :<div className="p-card">
      {state.message&&<div className="p-note" aria-live="polite">{state.message}</div>}
      <div className="p-mp-empty">
        <h3>Conectá Mercado Pago y mirá tu plata sin entrar a la app</h3>
        <p>Cuánto cobraste, cuánto te descontaron y cuánto te quedó. Además, tu ganancia usa la comisión real de cada venta.<br/>Rentia solo mira: no puede mover ni retirar tu plata.</p>
        {view.available?canManage?<ConnectButton/>:<span className="p-sub">Pedile a quien administra la cuenta que lo conecte desde Integraciones.</span>:<span className="p-chip p-n">Próximamente</span>}
      </div>
    </div>}
  </section>;
}
