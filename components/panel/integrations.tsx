'use client';

import { ChevronDown, CircleCheck, Clock, RefreshCw, TriangleAlert } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { sections } from '../../app/panel/shared';
import { CONNECTIONS, broughtLabel, connectionState, connectionsVerdict, missedLabel, whenLabel, type ConnectionFact, type ConnectionGroup, type ConnectionKey, type ConnectionState } from '../../lib/connections';
import type { ConnectionMessage } from '../../lib/connection-messages';
import { sectionVisible, type PanelChannel } from '../../lib/panel-channels';
import type { ConnectionsView } from '../../server/connections-view';
import MetaAccountPicker from '../meta-account-picker';
import { useShopifySync } from '../shopify-integration';
import MetaAccounts from './meta-accounts';
import RetryNotice from './retry-notice';
import { confirmDialog } from './rp-confirm';
import '../../app/panel/area-integraciones.css';

// Integraciones: arriba, si hay algo para revisar; abajo, cada conexión con su estado, lo que trae y sus opciones.
// Las reglas y los textos de estado están en lib/connections.ts.
export type ConnectionControl={running:boolean;message?:string;run:()=>unknown};
type PickAccount={accounts:{external_account_id:string;name:string;currency:string}[];value:string;change:(id:string)=>unknown};
type Props={
  canManage:boolean;message:ConnectionMessage|null;connected:Set<PanelChannel>|null;
  controls:Partial<Record<ConnectionKey,ConnectionControl>>;pickers:Partial<Record<ConnectionKey,PickAccount>>;
  onNavigate:(section:string)=>void;onChanged:()=>unknown;
};
const GROUPS:Array<[ConnectionGroup,string,ConnectionKey[]]>=[['stores','Tus tiendas',['tiendanube','shopify','mercadolibre']],['money','Cobros',['mercadopago']],['ads','Anuncios',['meta','tiktok','google_ads']]];
const HELP='mailto:hola@rentiaapp.com?subject=Ayuda%20con%20una%20conexi%C3%B3n';
const KEEPS='Lo que ya se importó queda en tu cuenta y podés volver a conectarla cuando quieras.';
const LEAVE:Record<Exclude<ConnectionKey,'tiendanube'>,[string,string]>={
  shopify:['shopify',`Rentia deja de leer tu tienda y borra el permiso guardado. ${KEEPS} Para quitar la app del todo, desinstalala también en Shopify.`],
  mercadolibre:['mercadolibre',`Rentia deja de leer tus ventas y publicaciones y borra el permiso guardado. ${KEEPS}`],
  mercadopago:['mercadopago','Rentia borra el permiso y los cobros que leyó, y deja de mostrar tu plata de Mercado Pago. Las ventas que ya tienen la comisión real la conservan.'],
  meta:['meta',`Rentia deja de leer tus campañas y borra el permiso guardado. ${KEEPS}`],
  tiktok:['tiktok',`Rentia deja de leer tus campañas y borra el permiso guardado. ${KEEPS}`],
  google_ads:['google',`Rentia deja de leer tus campañas y borra el permiso guardado. ${KEEPS}`],
};
const MP_ERRORS:Record<string,string>={too_soon:'Ya la actualizamos hace un momento. Probá de nuevo en unos minutos.',reauthorize:'Mercado Pago cortó el permiso. Volvé a conectarla.',forbidden:'Mercado Pago no nos dejó leer tus cobros. Volvé a conectarla y aceptá los permisos.',rate_limit:'Mercado Pago pidió una pausa. Probá de nuevo en unos minutos.'};
const ICONS={g:CircleCheck,b:Clock,a:TriangleAlert,r:TriangleAlert,n:Clock};

function Uses({fact,connected,onNavigate}:{fact:ConnectionFact;connected:Props['connected'];onNavigate:Props['onNavigate']}) {
  const list=CONNECTIONS[fact.key].uses.flatMap(id=>sections.filter(section=>section.id===id&&sectionVisible(section.channels,connected)));
  return <div className="p-in-uses"><span>Se usa en</span>{list.map(section=><button key={section.id} type="button" className="p-chipBtn" onClick={()=>onNavigate(section.id)}>{section.label}</button>)}</div>;
}

function Action({state,start,control,canManage}:{state:ConnectionState;start:string;control?:ConnectionControl;canManage:boolean}) {
  if(state.action==='help')return <a className="p-btn p-primary" href={HELP}>Escribinos</a>;
  if(state.action==='reconnect'||state.action==='renew')return canManage?<a className="p-btn p-primary" href={start}>{state.action==='renew'?'Renovar':'Volver a conectar'}</a>:null;
  if(!control||!canManage)return null;
  return <button type="button" className={`p-btn ${control.running?'p-spin':''}`} disabled={control.running} aria-busy={control.running} onClick={()=>void control.run()}><RefreshCw className="p-i" aria-hidden="true"/><span>{control.running?'Actualizando…':'Actualizar'}</span></button>;
}

function ConnectionCard({fact,state,start,control,canManage,connected,onNavigate,onLeave,leaveError,children}:{fact:ConnectionFact;state:ConnectionState;start:string;control?:ConnectionControl;canManage:boolean;connected:Props['connected'];onNavigate:Props['onNavigate'];onLeave:()=>void;leaveError:string;children?:ReactNode}) {
  // Al día: un renglón alcanza. Lo demás (avisos, dónde se usa) está en «Más opciones».
  const info=CONNECTIONS[fact.key],brought=broughtLabel(fact),store=info.group==='stores',calm=state.kind==='ok'||state.kind==='updating';
  const notice=store&&!fact.missed&&(fact.noticeAt?<span>{`Último aviso de ${info.name}: ${whenLabel(fact.noticeAt)}`}</span>:!fact.instant&&<span>Los avisos al instante todavía no están activos. Mientras tanto, Rentia la repasa sola.</span>);
  return <article className="p-card p-in-card" id={`conexion-${fact.key}`}>
    <div className={`p-in-top ${state.action===null||state.action==='update'?'is-update':''}`}>
      <img className="p-logo32 p-lg" src={info.logo} alt=""/>
      <div className="p-in-name"><h3><span>{info.name}</span><span className={`p-chip p-${state.tone}`}>{state.chip}</span></h3>{fact.account&&<small>{fact.account}</small>}</div>
      <div className="p-in-act"><Action state={state} start={start} control={control} canManage={canManage}/></div>
    </div>
    <p className={`p-in-detail ${calm?'is-calm':''}`} aria-live="polite">{calm?[state.detail,...brought].filter(Boolean).map(text=><span key={text}>{text}</span>):state.detail}</p>
    {control?.message&&<p className="p-in-msg" aria-live="polite">{control.message}</p>}
    {!calm&&brought.length>0&&<ul className="p-in-facts"><li>{brought.map(text=><span key={text}>{text}</span>)}</li></ul>}
    {fact.missed&&<div className="p-in-missed"><TriangleAlert className="p-i" aria-hidden="true"/><div><p>{missedLabel(fact.missed)}</p><small>{fact.noticeAt?`Último aviso que llegó: ${whenLabel(fact.noticeAt)}.`:'Todavía no llegó ningún aviso.'}</small></div>{canManage&&state.action!=='reconnect'&&state.action!=='renew'&&<a className="p-btn p-small" href={start}>Volver a conectar</a>}</div>}
    {children}
    <details className="p-in-more"><summary>Más opciones<ChevronDown className="p-i" aria-hidden="true"/></summary>
      <Uses fact={fact} connected={connected} onNavigate={onNavigate}/>
      {notice&&state.kind!=='importing'&&<p>{notice}</p>}
      <p>{fact.canEdit?'Rentia lee tus campañas y solo las cambia cuando vos lo pedís y lo confirmás.':info.safe}</p>
      {canManage?<div>{!fact.missed&&state.action!=='reconnect'&&state.action!=='renew'&&<a className="p-btn p-small" href={start}>Volver a conectar</a>}<button type="button" className="p-btn p-small p-in-leave" onClick={onLeave}>Desconectar</button></div>:<p>Solo quien administra la cuenta puede cambiarla.</p>}
      {leaveError&&<p className="p-in-msg" role="alert">{leaveError}</p>}
    </details>
  </article>;
}

function EmptyCard({id,start,available,canManage}:{id:ConnectionKey;start:string;available:boolean;canManage:boolean}) {
  const info=CONNECTIONS[id];
  return <article className="p-card p-in-card p-in-off">
    <div className="p-in-top"><img className="p-logo32 p-lg" src={info.logo} alt=""/>
      <div className="p-in-name"><h3>{info.name}</h3><p>{info.brings}</p>{available&&<small>{info.safe}</small>}</div>
      <div className="p-in-act">{!available?<span className="p-chip p-n">Próximamente</span>:canManage?<a className="p-btn p-primary" href={start}>Conectar</a>:<small>Solo quien administra la cuenta puede conectarla.</small>}</div>
    </div>
  </article>;
}

export default function Integrations({canManage,message,connected,controls,pickers,onNavigate,onChanged}:Props) {
  const [view,setView]=useState<ConnectionsView|null>(null),[failed,setFailed]=useState(false),[closed,setClosed]=useState(false);
  const [leaveError,setLeaveError]=useState<{key:ConnectionKey;text:string}|null>(null);
  const [mp,setMp]=useState({running:false,message:''});
  const load=useCallback(()=>fetch('/api/integrations/overview',{cache:'no-store'}).then(response=>{if(!response.ok)throw new Error();return response.json() as Promise<ConnectionsView>;}).then(value=>{setView(value);setFailed(false);}).catch(()=>setFailed(true)),[]);
  // Se vuelve a leer cuando termina una actualización y cada medio minuto mientras se está mirando.
  const shopify=useShopifySync(canManage,onChanged);
  const running=[...Object.values(controls),shopify].filter(control=>control?.running).length;
  useEffect(()=>{void load();},[load,running]);
  useEffect(()=>{const timer=window.setInterval(()=>{if(document.visibilityState==='visible')void load();},30_000);return ()=>window.clearInterval(timer);},[load]);
  const scrolled=useRef(false);
  useEffect(()=>{const id=window.location.hash;if(view&&!scrolled.current&&id.startsWith('#conexion-')){scrolled.current=true;document.getElementById(id.slice(1))?.scrollIntoView({block:'center'});}},[view]);

  async function refreshMercadoPago() {
    setMp({running:true,message:''});let text='No pudimos leer Mercado Pago. Probá de nuevo en unos minutos.';
    try {
      const response=await fetch('/api/integrations/mercadopago/refresh',{method:'POST'}),result=await response.json().catch(()=>({})) as {error?:string|null};
      text=response.ok&&!result.error?'':MP_ERRORS[result.error||'']||text;
    } catch { /* queda el mensaje general */ }
    setMp({running:false,message:text});await load();
    if(!text)await onChanged();
  }
  async function leave(key:ConnectionKey) {
    const {name}=CONNECTIONS[key];setLeaveError(null);
    if(key==='tiendanube') {
      if(!await confirmDialog({title:'¿Desconectar Tiendanube?',message:'Tiendanube se desconecta desinstalando Rentia desde tu tienda, en Aplicaciones. Te abrimos esa pantalla en otra pestaña: cuando la desinstales, se corta sola. Las ventas ya importadas quedan guardadas.',confirmLabel:'Ir a Tiendanube'}))return;
      const tab=window.open('about:blank','_blank');
      const data=await fetch('/api/integrations/tiendanube/admin-url').then(response=>response.ok?response.json() as Promise<{url?:string}>:null).catch(()=>null);
      const url=data?.url||'https://www.tiendanube.com/login';
      if(tab){tab.opener=null;tab.location.href=url;}else window.location.assign(url);
      return;
    }
    const [path,text]=LEAVE[key];
    if(!await confirmDialog({title:`¿Desconectar ${name}?`,message:text,confirmLabel:'Desconectar',danger:true}))return;
    const response=await fetch(`/api/integrations/${path}/disconnect`,{method:'POST'}).catch(()=>null);
    if(response?.ok)window.location.assign(`/panel?section=integraciones&disconnected=${key}`);
    else setLeaveError({key,text:response?.status===403?'Solo quien administra la cuenta puede desconectarla.':`No pudimos desconectar ${name}. Probá de nuevo en unos minutos.`});
  }

  const head=<div className="p-head"><div><div className="p-eyebrow">CONEXIONES</div><h1>Integraciones</h1><p>De dónde saca Rentia tus números. Nunca te pide ni guarda la contraseña de tus cuentas.</p></div></div>;
  const banner=message&&!closed&&<div className={`p-in-banner ${message.ok?'is-ok':'is-bad'}`} role={message.ok?'status':'alert'}><p>{message.text}</p>{message.action&&<a className="p-btn p-small" href={message.action.href}>{message.action.label}</a>}<button type="button" className="p-btn p-small p-ghost" onClick={()=>setClosed(true)}>Cerrar</button></div>;
  if(!view)return <section className="p-in">{head}{banner}{failed?<RetryNotice title="No pudimos cargar tus conexiones" text="Tus datos están guardados. Probá de nuevo." onRetry={()=>void load()}/>:<p className="p-empty" aria-live="polite">Revisando tus conexiones…</p>}</section>;

  const all:Props['controls']={...controls,shopify,mercadopago:{...mp,run:refreshMercadoPago}};
  const states=view.facts.map(fact=>({key:fact.key,fact,state:connectionState(fact,Boolean(all[fact.key]?.running))}));
  const verdict=connectionsVerdict(states),Icon=ICONS[verdict.tone];
  const start=(key:ConnectionKey)=>key==='shopify'&&view.shopifyUrl||CONNECTIONS[key].start;
  return <section className="p-in">{head}{banner}
    <div className={`p-card p-in-say is-${verdict.tone}`}><Icon aria-hidden="true"/><div><h2>{verdict.title}</h2>{verdict.detail&&<p>{verdict.detail}</p>}
      {verdict.urgent.length>0&&<ul>{verdict.urgent.map(({key,state})=><li key={key}><img src={CONNECTIONS[key].logo} alt=""/><div><b>{CONNECTIONS[key].name}</b><p>{state.detail}</p></div>{state.kind==='account'&&state.action===null?<a className="p-btn p-small" href={`#conexion-${key}`}>Ver</a>:<Action state={state} start={start(key)} control={all[key]} canManage={canManage}/>}</li>)}</ul>}
    </div></div>
    {GROUPS.filter(([group])=>group!=='money'||sectionVisible(['tiendanube','mercadolibre'],connected)||states.some(item=>item.key==='mercadopago')).map(([group,title,keys])=>{
      const on=keys.flatMap(key=>states.filter(item=>item.key===key)),off=keys.filter(key=>!on.some(item=>item.key===key)).sort((a,b)=>Number(view.available[b])-Number(view.available[a]));
      return <div className="p-in-group" key={group}><h2>{title}</h2><div className="p-in-cards">
        {on.map(({key,fact,state})=>{const pick=pickers[key];return <ConnectionCard key={key} fact={fact} state={state} start={start(key)} control={all[key]} canManage={canManage} connected={connected} onNavigate={onNavigate} onLeave={()=>void leave(key)} leaveError={leaveError?.key===key?leaveError.text:''}>
          {key==='meta'&&<MetaAccounts canManage={canManage} onChanged={()=>{void load();void onChanged();}}/>}
          {pick&&pick.accounts.length>1&&<div className="p-in-pick">{!fact.needsAccount&&<p>Cuenta con la que pagás tus anuncios:</p>}<MetaAccountPicker logo={CONNECTIONS[key].logo} accounts={pick.accounts} value={pick.value} onChange={id=>void pick.change(id)} disabled={!canManage||Boolean(all[key]?.running)}/></div>}
        </ConnectionCard>;})}
        {off.map(key=><EmptyCard key={key} id={key} start={start(key)} available={view.available[key]} canManage={canManage}/>)}
      </div></div>;
    })}
  </section>;
}
