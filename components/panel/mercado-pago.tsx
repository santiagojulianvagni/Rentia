'use client';

// Mercado Pago de la tienda en el panel: tarjeta de Integraciones y la sección «Mercado Pago»
// (al lado de Cashflow). Rentia solo lee: no puede mover ni retirar plata.
import { HandCoins, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { confirmDialog } from './rp-confirm';
import { FEE_LABELS, type MpSummary } from '../../lib/mercadopago-money';
import '../../app/panel/area-operacion.css';
import '../../app/panel/area-mercado-pago.css';

export type MercadoPagoConnection={status:'connected'|'reauthorize';mpUserId:string;connectedAt:string;useInCashflow:boolean;fetchedAt:string|null;attemptedAt:string|null;error:string|null;expiresAt:string;liveMode:boolean;summary:MpSummary|null};
export type MercadoPagoView={available:boolean;cooldownSeconds:number;connection:MercadoPagoConnection|null};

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
const monthName=(month:string)=>new Intl.DateTimeFormat('es-AR',{month:'long',timeZone:'UTC'}).format(new Date(`${month}-01T12:00:00Z`));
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

// Estado compartido: lo que guarda Rentia de Mercado Pago, el botón de actualizar y la opción del Cashflow.
export function useMercadoPago() {
  const [view,setView]=useState<MercadoPagoView|null>(null);
  const [failed,setFailed]=useState(false);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const load=useCallback(async()=>{
    try {
      const response=await fetch('/api/mercadopago',{cache:'no-store'});
      if(!response.ok)throw new Error(String(response.status));
      setView(await response.json() as MercadoPagoView);setFailed(false);
    } catch { setFailed(true); }
  },[]);
  useEffect(()=>{queueMicrotask(()=>void load());},[load]);
  const post=useCallback(async(body:Record<string,unknown>)=>{
    setBusy(true);setMessage('');
    try {
      const response=await fetch('/api/mercadopago',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
      const result=await response.json().catch(()=>({})) as Partial<MercadoPagoView>&{error?:string|null;ok?:boolean};
      if(result.connection!==undefined)setView(current=>({available:result.available??current?.available??false,cooldownSeconds:result.cooldownSeconds??current?.cooldownSeconds??300,connection:result.connection??null}));
      if(!response.ok||result.error)setMessage(response.status===403?'No tenés permiso para cambiar esto.':refreshError(result.error||'unavailable'));
      else if(body.action==='refresh')setMessage('Listo: actualizamos tu Mercado Pago.');
    } catch { setMessage(refreshError('unavailable')); }
    finally { setBusy(false); }
  },[]);
  const refresh=useCallback(()=>post({action:'refresh'}),[post]);
  const setCashflow=useCallback((enabled:boolean)=>post({action:'cashflow',enabled}),[post]);
  const disconnect=useCallback(async()=>{
    const result=await disconnectMercadoPago();
    if(result.ok)setView(current=>current?{...current,connection:null}:current);
    if(result.message)setMessage(result.message);
  },[]);
  return {view,failed,busy,message,load,refresh,setCashflow,disconnect};
}

async function disconnectMercadoPago():Promise<{ok:boolean;message:string}> {
  if(!await confirmDialog({title:'¿Desconectar Mercado Pago?',message:'Rentia borra el permiso guardado y deja de mostrar tu plata de Mercado Pago. Podés volver a conectarlo cuando quieras.',confirmLabel:'Desconectar',danger:true}))return {ok:false,message:''};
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

export function MercadoPagoSummaryView({summary,connection,money,canManage,busy,onRefresh,onCashflow,onDisconnect,onNavigate,message,now}:{summary:MpSummary|null;connection:MercadoPagoConnection;money:(value:number)=>string;canManage:boolean;busy:boolean;onRefresh:()=>void;onCashflow:(enabled:boolean)=>void;onDisconnect:()=>void;onNavigate?:(section:string)=>void;message?:string;now:number}) {
  const today=new Date(now-3*60*60*1000).toISOString().slice(0,10);
  // Los días que ya pasaron desde la última lectura no se muestran como «por liberar».
  const days=useMemo(()=>(summary?.releases.days||[]).filter(day=>day.date>=today&&Date.parse(`${day.date}T23:59:59-03:00`)>now),[summary,today,now]);
  const releaseTotal=days.reduce((sum,day)=>sum+day.amount,0);
  const releaseCount=days.reduce((sum,day)=>sum+day.payments,0);
  const meliTotal=days.reduce((sum,day)=>sum+day.meliAmount,0);
  const max=Math.max(1,...days.map(day=>day.amount));
  const month=monthName(summary?.month||today.slice(0,7));
  const cooldownLeft=connection.attemptedAt?Math.max(0,5*60_000-(now-Date.parse(connection.attemptedAt))):0;
  const fees=summary?.fees;
  return <>
    <div className="p-mp-bar">
      {connection.status==='connected'?<span className="p-chip p-g">✓ Conectado</span>:<span className="p-chip p-a">Hay que volver a conectar</span>}
      <span className="p-mp-dim">Actualizado {relativeTime(connection.fetchedAt,now)}</span>
      <span className="p-mp-spacer"/>
      <Switch on={connection.useInCashflow} set={onCashflow} disabled={!canManage||busy}>Sumar a la plata por cobrar del Cashflow</Switch>
      {connection.status==='connected'&&<button type="button" className={`p-btn p-small ${busy?'p-spin':''}`} onClick={onRefresh} disabled={busy||!canManage||cooldownLeft>0} title={cooldownLeft>0?'Podés actualizar de nuevo en unos minutos':undefined}><RefreshCw className="p-i" aria-hidden="true"/>{busy?'Actualizando…':'Actualizar ahora'}</button>}
    </div>
    {message&&<div className="p-note" aria-live="polite">{message}</div>}
    {connection.status==='reauthorize'&&<div className="p-notice p-warning" role="status"><div><b>Mercado Pago pidió volver a conectar</b><p>El permiso venció o lo quitaste desde Mercado Pago. Mostramos lo último que leímos.</p></div>{canManage&&<ConnectButton label="Volver a conectar"/>}</div>}
    {connection.error&&connection.status==='connected'&&<div className="p-note p-warn">{refreshError(connection.error)} Mostramos lo último que leímos.</div>}
    {!connection.liveMode&&<div className="p-note">Esta cuenta de Mercado Pago es de prueba: los números no son plata real.</div>}
    {!summary?<div className="p-empty" role="status">Todavía no leímos tu Mercado Pago. Tocá «Actualizar ahora» o esperá a la actualización de mañana.</div>:<>
      {summary.partial&&<div className="p-note">Tenés muchos movimientos: esta vez leímos los primeros {summary.scanned.toLocaleString('es-AR')}. Algunos números pueden quedar cortos.</div>}
      <div className="p-grid p-g4 p-mp-kpis" style={{marginBottom:16}}>
        <div className={`p-card p-kpi p-reveal ${summary.balance?'p-hero':''}`}><small><span className="p-kpiLabel">Disponible para retirar</span></small><b className="p-mono">{summary.balance?money(summary.balance.available):'—'}</b><span className="p-sub">{summary.balance?`Según Mercado Pago · ${relativeTime(connection.fetchedAt,now)}`:'Falta el dato: Mercado Pago no comparte tu saldo con Rentia. Lo ves en tu app.'}</span></div>
        <div className={`p-card p-kpi p-reveal ${summary.balance?'':'p-hero'}`} style={{'--i':1} as CSSProperties}><small><span className="p-kpiLabel">A liberar en los próximos 30 días</span></small><b className="p-mono">{money(releaseTotal)}</b><span className="p-sub">{releaseCount?`${plural(releaseCount,'cobro','cobros')} · lo que te queda, sin comisiones`:'No hay plata por liberar'}</span></div>
        <div className="p-card p-kpi p-reveal" style={{'--i':2} as CSSProperties}><small><span className="p-kpiLabel">Liberado en {month}</span></small><b className="p-mono">{money(summary.released.amount)}</b><span className="p-sub">{plural(summary.released.payments,'cobro','cobros')} desde el 1 de {month}</span></div>
        <div className={`p-card p-kpi p-reveal ${summary.mediations.amount>0?'p-tone-a':''}`} style={{'--i':3} as CSSProperties}><small><span className="p-kpiLabel">Retenido por reclamos</span></small><b className={`p-mono ${summary.mediations.amount>0?'p-mp-amber':''}`}>{money(summary.mediations.amount)}</b><span className="p-sub">{summary.mediations.count?`${plural(summary.mediations.count,'reclamo abierto','reclamos abiertos')} · se libera cuando se resuelve`:'Sin reclamos abiertos'}</span></div>
      </div>
      <div className="p-mp-split">
        <div className="p-card p-reveal">
          <div className="p-cardHead"><div><span className="p-eyebrowS">PRÓXIMOS 30 DÍAS</span><h3>Qué plata te entra cada día</h3><span className="p-sub">{connection.useInCashflow?'Pasa a «Plata por cobrar» y al calendario de Cashflow.':'No se suma al Cashflow: lo apagaste arriba.'}</span></div></div>
          {days.length?days.slice(0,MAX_DAYS).map(day=><div key={day.date} className="p-mp-release">
            <span>{dayShort.format(asDate(day.date))}</span>
            <div className="p-mp-releaseBar" style={{width:`${day.amount/max*100}%`}} title={`${dayShort.format(asDate(day.date))}: se liberan ${money(day.amount)} de ${plural(day.payments,'cobro','cobros')}`}/>
            <b className="p-mono">{money(day.amount)}</b>
          </div>):<p className="p-sub">No hay plata por liberar en los próximos 30 días.</p>}
          {days.length>MAX_DAYS&&<div className="p-mp-release"><span>Y {plural(days.length-MAX_DAYS,'día más','días más')}</span><span/><b className="p-mono">{money(days.slice(MAX_DAYS).reduce((sum,day)=>sum+day.amount,0))}</b></div>}
          {meliTotal>0&&<p className="p-sub" style={{margin:'8px 0 0'}}>Incluye {money(meliTotal)} de ventas de Mercado Libre. En Cashflow esas ventas ya se cuentan por su envío, así que no se suman dos veces.</p>}
          {summary.recent.length>0&&<>
            <div className="p-mp-sectionLabel">Últimos cobros</div>
            <div className="p-mp-kvs">{summary.recent.map(item=><div key={item.id} className="p-kv"><span>{dayMonth.format(new Date(item.date))} · {item.description||'Cobro'}{item.meli&&!/mercado libre/i.test(item.description)?' · Mercado Libre':''}{item.net!==null&&<small>Te quedan {money(item.net)}</small>}</span><b className="p-mono p-pos">+ {money(item.amount)}</b></div>)}</div>
          </>}
        </div>
        <div className="p-card p-reveal">
          <div className="p-cardHead"><div><span className="p-eyebrowS">COMISIONES</span><h3>Lo que te cobró Mercado Pago en {month}</h3><span className="p-sub">{fees&&fees.payments?`Sobre ${money(fees.collected)} cobrados en ${plural(fees.payments,'venta','ventas')} fuera de Mercado Libre.`:`Todavía no cobraste nada con Mercado Pago en ${month}.`}</span></div></div>
          <div className="p-mp-kvs">
            {fees?.byType.map(row=><div key={row.type} className="p-kv"><span>{FEE_LABELS[row.type]}</span><b className="p-mono p-neg">{money(-row.amount)}</b></div>)}
            {fees&&fees.payments>0&&<div className="p-kv"><span><b style={{color:'var(--text)'}}>Gasto real</b><small>Esto sí es un costo{fees.rate!==null?` · ${pct(fees.rate)} de lo cobrado`:''}</small></span><b className="p-mono p-neg">{money(-fees.total)}</b></div>}
            {fees&&fees.otherDeductions>0&&<div className="p-kv"><span>Otros descuentos<small>Suelen ser retenciones de impuestos (Ingresos Brutos, IVA, Ganancias), que después descontás de lo que pagás. Falta el dato del detalle: Mercado Pago no lo informa por tipo.</small></span><b className="p-mono">{money(-fees.otherDeductions)}</b></div>}
            <div className="p-kv"><span>Devoluciones de {month}<small>{summary.refunds.count?plural(summary.refunds.count,'devolución','devoluciones'):'Ninguna'}</small></span><b className="p-mono">{summary.refunds.amount?money(-summary.refunds.amount):money(0)}</b></div>
            <div className="p-kv" style={{borderBottom:0}}><span>Contracargos de {month}<small>{summary.chargebacks.count?`${plural(summary.chargebacks.count,'cobro','cobros')} que el comprador desconoció con su tarjeta`:'Ninguno'}</small></span><b className={`p-mono ${summary.chargebacks.amount?'p-neg':''}`}>{summary.chargebacks.amount?money(-summary.chargebacks.amount):money(0)}</b></div>
          </div>
          {fees&&fees.releaseDays!==null&&fees.releaseDays<=2&&fees.rate!==null?<div className="p-mp-alert"><div><b>Cobrás rápido y eso tiene un costo</b><p>{fees.releaseDays<.5?'Tu plata se libera en el momento':`Tu plata tarda unos ${oneDecimal(fees.releaseDays)} días en liberarse`} y la comisión fue de {pct(fees.rate)}. Mercado Pago cobra menos si elegís recibir la plata más tarde. Revisá los plazos en tu cuenta de Mercado Pago y fijate en <button type="button" className="p-linkBtn" onClick={()=>onNavigate?.('cashflow')}>Cashflow</button> si tu caja lo aguanta.</p></div></div>
          :fees&&fees.releaseDays!==null?<p className="p-sub" style={{margin:'10px 0 0'}}>En promedio, tu plata tarda unos {oneDecimal(fees.releaseDays)} días en liberarse.</p>:null}
        </div>
      </div>
      {summary.transfers&&summary.transfers.count>0&&<div className="p-note">Aparte te entraron {money(summary.transfers.amount)} en {plural(summary.transfers.count,'transferencia','transferencias')} de {month}. No son ventas: no las sumamos a estos números.</div>}
      {summary.otherCurrency>0&&<div className="p-note">{plural(summary.otherCurrency,'cobro en otra moneda no se suma','cobros en otra moneda no se suman')} a estos números (todo está en pesos).</div>}
      {summary.releases.estimated>0&&<div className="p-note">En {plural(summary.releases.estimated,'cobro','cobros')} Mercado Pago no informó lo que te queda: lo estimamos con el cobro menos las comisiones.</div>}
    </>}
    <details className="p-mp-rules">
      <summary>Cómo calculamos cada número</summary>
      <ul>
        <li><b>Disponible para retirar:</b> el saldo disponible que informa Mercado Pago. Si no lo comparte, queda sin dato.</li>
        <li><b>A liberar:</b> cobros aprobados que Mercado Pago libera en los próximos 30 días, por día. Es lo que te queda de cada cobro (ya sin comisiones) menos lo que devolviste.</li>
        <li><b>Liberado en el mes:</b> lo mismo, para los cobros que se liberaron desde el 1 del mes hasta hoy.</li>
        <li><b>Comisiones:</b> cargos que pagás vos en los cobros aprobados este mes, por tipo. No cuenta las ventas de Mercado Libre (sus cargos están en Cargos de Mercado Libre) ni los cobros devueltos.</li>
        <li><b>Otros descuentos:</b> lo cobrado menos lo que te queda menos las comisiones.</li>
        <li><b>Devoluciones y contracargos:</b> los que pasaron este mes. <b>Reclamos:</b> cobros en mediación; esa plata queda retenida.</li>
        <li><b>Transferencias:</b> la plata que te transfieren o que ingresás vos no es una venta. La mostramos aparte y no entra en los cobros ni en las comisiones.</li>
        <li><b>En Cashflow:</b> se suma lo que se libera desde mañana, sin las ventas de Mercado Libre (el Cashflow ya las cuenta al entregarse).</li>
        <li>Rentia lee Mercado Pago cuando tocás «Actualizar ahora» (como mucho cada 5 minutos) y una vez por día. Solo mira: no puede mover ni retirar plata.</li>
      </ul>
    </details>
    {canManage&&<button type="button" className="p-linkBtn" onClick={onDisconnect}>Desconectar Mercado Pago</button>}
  </>;
}

export default function MercadoPagoSection({money,canManage,onNavigate}:{money:(value:number)=>string;canManage:boolean;onNavigate?:(section:string)=>void}) {
  const state=useMercadoPago();
  const urlMessage=useUrlMessage();
  const [now,setNow]=useState(()=>Date.now());
  useEffect(()=>{const timer=window.setInterval(()=>setNow(Date.now()),60_000);return ()=>window.clearInterval(timer);},[]);
  useEffect(()=>{queueMicrotask(()=>setNow(Date.now()));},[state.view]);
  const {view,failed}=state,connection=view?.connection||null;
  return <section>
    <div className="p-head"><div><div className="p-eyebrow">FINANZAS · MERCADO PAGO</div><h1>Tu plata en <em>Mercado Pago</em></h1><p>Cuánto tenés para retirar, qué se libera cada día y cuánto te cobra Mercado Pago de verdad, sin entrar a la app.</p></div></div>
    {urlMessage&&<div className={`p-note ${urlMessage.ok?'':'p-warn'}`} role="status">{urlMessage.text}</div>}
    {failed&&!view?<div className="p-empty" role="alert">No pudimos cargar Mercado Pago. Probá de nuevo en unos minutos.</div>
    :!view?<div className="p-empty" role="status">Cargando…</div>
    :connection?<MercadoPagoSummaryView summary={connection.summary} connection={connection} money={money} canManage={canManage} busy={state.busy} message={state.message} now={now} onRefresh={()=>void state.refresh()} onCashflow={enabled=>void state.setCashflow(enabled)} onDisconnect={()=>void state.disconnect()} onNavigate={onNavigate}/>
    :<div className="p-card">
      {state.message&&<div className="p-note" aria-live="polite">{state.message}</div>}
      <div className="p-mp-empty">
        <h3>Conectá Mercado Pago y mirá tu plata sin entrar a la app</h3>
        <p>Cuánto tenés para retirar, qué se libera cada día y cuánto te cobran de verdad.<br/>Rentia solo mira: no puede mover ni retirar tu plata.</p>
        {view.available?canManage?<ConnectButton/>:<span className="p-sub">Pedile a quien administra la cuenta que lo conecte desde Integraciones.</span>:<span className="p-chip p-n">Próximamente</span>}
      </div>
    </div>}
  </section>;
}

