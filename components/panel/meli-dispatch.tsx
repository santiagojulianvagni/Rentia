'use client';

import { useEffect, useState } from 'react';
import { PackageCheck, Medal, AlertTriangle, ArrowRight, Check, ChevronDown } from 'lucide-react';
import { argentinaTime, classifyDispatch, formatShipBy, type DispatchItem, type DispatchRow } from '../../lib/meli-dispatch';
import { formatRate, metricHint, reputationAlert, reputationTips, reputationView, type ColorId, type HurtGroup, type ReputationAlert, type StoredReputation } from '../../lib/meli-reputation';
import { nextReputationDismissal, readReputationDismissal, reputationDismissKey, reputationLine, reputationNoticeState, reputationSnapshot, type ReputationDismissal } from '../../lib/meli-reputation-dismiss';
import '../../app/panel/area-operacion.css';
import '../../app/panel/area-aj-reputacion.css';

// Despachos de Mercado Libre y reputación del vendedor. Los datos vienen de la base (los trae la
// sincronización); el panel los vuelve a pedir cuando cambian los datos del resumen y recalcula
// "atrasada" / "vence hoy" cada minuto con la hora actual.

export type MeliOpsData={connected:boolean;dispatch:DispatchRow[];reputation:{site:string|null;sellerId?:string|null;data:StoredReputation|null;checkedAt:string}|null;hurt?:HurtGroup[];shippingRuleChange?:{threshold:number;previous:number;changedAt:string}|null};

export function useMeliOps(refreshKey:unknown) {
  const [data,setData]=useState<MeliOpsData|null>(null);
  const [now,setNow]=useState<Date|null>(null);
  useEffect(()=>{
    const controller=new AbortController();
    fetch('/api/mercadolibre/shipments',{cache:'no-store',signal:controller.signal}).then(response=>response.ok?response.json() as Promise<MeliOpsData>:null).then(value=>{if(value)setData(value);}).catch(()=>undefined);
    return ()=>controller.abort();
  },[refreshKey]);
  useEffect(()=>{queueMicrotask(()=>setNow(new Date()));const timer=window.setInterval(()=>setNow(new Date()),60000);return ()=>window.clearInterval(timer);},[]);
  const dispatch=data&&now?classifyDispatch(data.dispatch,now):null;
  const firstToday=dispatch?.items.find(item=>item.state==='today');
  return {data,now,dispatch,shippingRuleChange:data?.shippingRuleChange??null,alert:dispatch?{overdue:dispatch.overdue,today:dispatch.today,firstTodayTime:firstToday?.shipBy?argentinaTime(firstToday.shipBy):null}:null};
}

const MAX_ROWS=6;
const plural=(count:number,one:string,many:string)=>count===1?one:many.replace('{n}',String(count));

function DispatchRowView({item,now}:{item:DispatchItem;now:Date}) {
  return <li className={`p-shipRow is-${item.state}`}>
    <span className="p-shipMain"><b className="p-mono">#{item.number||item.orderId}</b><small>{item.title||'Venta de Mercado Libre'}{item.items>1?<> · <span>{item.items} unidades</span></>:null}</small></span>
    <span className="p-shipWhen">
      <small>Despachar antes de</small>
      <b>{item.shipBy?formatShipBy(item.shipBy,now):'Sin plazo informado'}</b>
      {item.state==='overdue'?<span className="p-chip p-r">Atrasada</span>:item.state==='today'?<span className="p-chip p-a">Vence hoy</span>:null}
    </span>
  </li>;
}

export function MeliDispatchCard({items,overdue,today,now}:{items:DispatchItem[];overdue:number;today:number;now:Date}) {
  const [expanded,setExpanded]=useState(false);
  const later=items.length-overdue-today;
  const shown=expanded?items:items.slice(0,MAX_ROWS);
  return <section className={`p-card p-reveal p-ship ${overdue?'has-overdue':''}`} aria-label="Para despachar">
    <div className="p-cardHead"><div><span className="p-eyebrowS"><img className="p-mini" src="/brands/mercado-libre-icon.png" alt=""/>MERCADO LIBRE</span><h3><PackageCheck className="p-i" aria-hidden="true"/>Para despachar</h3></div></div>
    {!items.length&&<p className="p-shipEmpty">No tenés ventas para despachar ahora. Cuando entre una, aparece acá con la hora límite.</p>}
    <div className="p-shipSummary">
      {overdue>0&&<span className="p-chip p-r">{plural(overdue,'1 atrasada','{n} atrasadas')}</span>}
      {today>0&&<span className="p-chip p-a">{plural(today,'1 vence hoy','{n} vencen hoy')}</span>}
      {later>0&&<span className="p-chip p-n">{plural(later,'1 para los próximos días','{n} para los próximos días')}</span>}
    </div>
    <ul className="p-shipList">{shown.map(item=><DispatchRowView key={item.orderId} item={item} now={now}/>)}</ul>
    {items.length>MAX_ROWS&&<button type="button" className="p-linkBtn p-shipMore" onClick={()=>setExpanded(value=>!value)}>{expanded?'Ver menos':plural(items.length-MAX_ROWS,'Ver 1 venta más','Ver {n} ventas más')}</button>}
    <p className="p-shipFoot">El plazo de cada venta lo informa Mercado Libre. Si sale después, cuenta como despacho con demora en tu reputación.</p>
  </section>;
}

const SCALE:ColorId[]=['red','orange','yellow','light_green','green'];
const SCALE_LABELS:Record<string,string>={red:'Rojo',orange:'Naranja',yellow:'Amarillo',light_green:'Verde claro',green:'Verde'};
const MEDALS:Record<string,string>={platinum:'MercadoLíder Platinum',gold:'MercadoLíder Gold',silver:'MercadoLíder'};

export function MeliReputationCard({reputation,now}:{reputation:NonNullable<MeliOpsData['reputation']>;now:Date}) {
  if(!reputation.data)return null;
  const view=reputationView(reputation.data,reputation.site);
  const active=view.realColor||view.color;
  const protectedUntil=view.protectedUntil&&Date.parse(view.protectedUntil)>now.getTime()?new Intl.DateTimeFormat('es-AR',{day:'numeric',month:'long',year:'numeric',timeZone:'America/Argentina/Buenos_Aires'}).format(new Date(view.protectedUntil)):null;
  return <section className="p-card p-reveal p-rep" aria-label="Tu reputación en Mercado Libre">
    <div className="p-cardHead"><div><span className="p-eyebrowS"><img className="p-mini" src="/brands/mercado-libre-icon.png" alt=""/>MERCADO LIBRE</span><h3>Tu reputación</h3></div>
      <div className="p-repBadges"><span className={`p-repColor c-${view.color}`}><i/>{view.colorLabel}</span>{view.powerSeller&&MEDALS[view.powerSeller]&&<span className="p-chip p-a"><Medal className="p-i" aria-hidden="true"/>{MEDALS[view.powerSeller]}</span>}</div></div>
    {view.color!=='gray'&&<div className="p-repScale" role="img" aria-label={`Color: ${SCALE_LABELS[active]||view.colorLabel}`}>{SCALE.map(color=><i key={color} className={`c-${color} ${color===active?'is-on':''}`}/>)}</div>}
    <p className="p-repHead">{view.headline}</p>
    {(protectedUntil||view.realColor)&&<p className="p-repNote">{protectedUntil?<>Tenés la reputación protegida hasta el <b>{protectedUntil}</b>. </>:null}{view.realColor?<>Tu color real es <b>{SCALE_LABELS[view.realColor]}</b>: estos son tus números reales.</>:null}</p>}
    <ul className="p-repMetrics">{view.metrics.map(metric=>{
      const fill=metric.limit&&metric.rate!==null?Math.min(100,metric.rate/metric.limit*100):0;
      const hint=metricHint(metric,view.mode);
      return <li key={metric.key} className={`is-${metric.state}`}>
        <div className="p-repRow"><span>{metric.label}</span><b className="p-mono">{metric.value===null?'—':metric.value} <small>({formatRate(metric.rate)})</small></b></div>
        {metric.limit!==null&&metric.state!=='not_counted'&&<div className="p-repBar" aria-hidden="true"><i style={{width:`${fill}%`}}/></div>}
        <div className="p-repRow p-repHint"><small>{hint}</small>{metric.limit!==null&&metric.state!=='not_counted'&&<small>Límite <span className="p-mono">{formatRate(metric.limit)}</span></small>}</div>
      </li>;
    })}</ul>
    <p className="p-shipFoot">Datos de Mercado Libre, actualizados <span>{formatShipBy(reputation.checkedAt,now)}</span>. Los porcentajes se calculan sobre tus ventas recientes: cuantas más ventas tenés, más lejos quedás del límite.</p>
  </section>;
}

// Cantidad para el número del menú: atrasadas más las que vencen hoy.
export const dispatchBadge=(ops:ReturnType<typeof useMeliOps>)=>ops.dispatch?ops.dispatch.overdue+ops.dispatch.today:0;

// Aviso de una línea en el Dashboard: despachos urgentes (lleva a Despachos) y, aparte, el aviso de
// reputación (Rojo y Naranja siempre; los demás colores, solo si están por bajar), que se puede cerrar.
export function MeliDispatchBanner({ops,onNavigate}:{ops:ReturnType<typeof useMeliOps>;onNavigate:(section:string)=>void}) {
  const {data,dispatch}=ops;
  if(!data?.connected||!dispatch)return null;
  const urgent=dispatch.overdue>0||dispatch.today>0;
  return <>
    {urgent&&<button type="button" className={`p-shipBanner p-reveal ${dispatch.overdue?'is-overdue':'is-today'}`} onClick={()=>onNavigate('despachos')}>
      <span className="p-shipBannerIcon" aria-hidden="true">{dispatch.overdue?<AlertTriangle className="p-i"/>:<PackageCheck className="p-i"/>}</span>
      <span className="p-shipBannerText">
        <b>
          <span>Mercado Libre:</span>{' '}
          {dispatch.overdue>0&&<span>{plural(dispatch.overdue,'1 venta atrasada','{n} ventas atrasadas')}</span>}
          {dispatch.overdue>0&&dispatch.today>0&&<span> y </span>}
          {dispatch.today>0&&<span>{plural(dispatch.today,'1 vence hoy','{n} vencen hoy')}</span>}
        </b>
      </span>
      <span className="p-shipBannerGo">Ver despachos <ArrowRight className="p-i" aria-hidden="true"/></span>
    </button>}
    <MeliReputationLine ops={ops} onNavigate={onNavigate}/>
  </>;
}

// Link a la venta en Mercado Libre (Argentina).
const saleUrl=(orderId:string)=>`https://www.mercadolibre.com.ar/ventas/${encodeURIComponent(orderId)}/detalle`;
const shortDate=(value:string)=>new Intl.DateTimeFormat('es-AR',{day:'numeric',month:'short',timeZone:'America/Argentina/Buenos_Aires'}).format(new Date(value));
const pesos=(value:number)=>`$ ${Math.round(value).toLocaleString('es-AR')}`;
const KIND:Record<HurtGroup['kind'],[string,string]>={claim:['Reclamo','p-r'],cancelled:['Cancelada','p-a'],refund:['Reembolso','p-a']};

// Aviso de reputación: al tocarlo muestra cuánto falta para subir de color, qué ventas te bajaron
// y qué hacer. En Despachos arranca abierto.
export function MeliReputationAlert({ops,defaultOpen=false}:{ops:ReturnType<typeof useMeliOps>;defaultOpen?:boolean}) {
  const [open,setOpen]=useState(defaultOpen);
  const reputation=ops.data?.reputation;
  const alert=reputation?.data?reputationAlert(reputation.data,reputation.site):null;
  if(!alert)return null;
  const tone=alert.tone==='orange'?'is-orange':alert.tone==='risk'?'is-risk':'';
  return <div className="p-op-repWrap p-reveal">
    <button type="button" className={`p-op-banner ${tone}`} onClick={()=>setOpen(value=>!value)} aria-expanded={open}>
      <span className="p-op-bannerIcon" aria-hidden="true">{alert.tone==='risk'?<PackageCheck/>:<AlertTriangle/>}</span>
      <span className="p-op-bannerText"><b>{alert.title}</b><small>{alert.sub}</small></span>
      <span className={`p-op-bannerGo ${open?'is-open':''}`}>{open?'Ocultar':'Qué hago'} <ChevronDown aria-hidden="true"/></span>
    </button>
    {open&&<ReputationSteps alert={alert} hurt={ops.data?.hurt||[]}/>}
  </div>;
}

// Evento para que el aviso del Dashboard y el puntito rojo de "Mercado Libre" se enteren juntos.
const REP_EVENT='rentia-meli-rep-hidden';
const REP_ANCHOR='p-ajrep-notice';

// Si el aviso de reputación del Dashboard está cerrado. Se guarda en este navegador, por tienda,
// con cómo estaba la reputación al cerrarlo: vuelve solo si empeora.
export function useReputationNotice(ops:ReturnType<typeof useMeliOps>) {
  const reputation=ops.data?.reputation;
  const key=reputationDismissKey(reputation?.sellerId);
  // Lo guardado, junto con la clave con la que se leyó: la clave cambia cuando llegan los datos de
  // Mercado Libre (trae la cuenta) y lo leído con la clave anterior no sirve.
  const [stored,setStored]=useState<{key:string;value:ReputationDismissal|null}|undefined>(undefined);
  useEffect(()=>{
    const read=()=>{let value:ReputationDismissal|null=null;try{value=readReputationDismissal(window.localStorage.getItem(key));}catch{/* sin almacenamiento */}setStored({key,value});};
    queueMicrotask(read);
    window.addEventListener(REP_EVENT,read);window.addEventListener('storage',read);
    return ()=>{window.removeEventListener(REP_EVENT,read);window.removeEventListener('storage',read);};
  },[key]);
  // undefined = todavía no se leyó lo guardado para esta tienda (no se muestra nada para no parpadear).
  const dismissal=stored&&stored.key===key?stored.value:undefined;
  const alert=reputation?.data?reputationAlert(reputation.data,reputation.site):null;
  const snapshot=alert&&reputation?.data?reputationSnapshot(reputation.data,reputation.site):null;
  const state=snapshot&&dismissal!==undefined?reputationNoticeState(dismissal,snapshot):null;
  const write=(value:ReputationDismissal|null)=>{
    try{if(value)window.localStorage.setItem(key,JSON.stringify(value));else window.localStorage.removeItem(key);}catch{/* sin almacenamiento: queda así hasta recargar */}
  };
  const save=(value:ReputationDismissal|null)=>{write(value);setStored({key,value});window.dispatchEvent(new Event(REP_EVENT));};
  // Con los datos de hoy ya cargados: si la reputación se recuperó se borra lo guardado, y si mejoró
  // con el aviso cerrado se guarda lo de hoy (ver nextReputationDismissal).
  const next=reputation?.data&&dismissal!==undefined?nextReputationDismissal(dismissal,snapshot):undefined;
  const nextJson=next===undefined?undefined:JSON.stringify(next);
  useEffect(()=>{
    if(nextJson===undefined)return;
    try{if(nextJson==='null')window.localStorage.removeItem(key);else window.localStorage.setItem(key,nextJson);}catch{/* sin almacenamiento */}
    window.dispatchEvent(new Event(REP_EVENT));
  },[key,nextJson]);
  return {
    alert:state?alert:null,hidden:Boolean(state?.hidden),worse:Boolean(state?.worse),
    dismiss:()=>{if(snapshot)save({...snapshot,at:new Date().toISOString()});},
    reopen:()=>{save(null);window.setTimeout(()=>document.getElementById(REP_ANCHOR)?.scrollIntoView({behavior:'smooth',block:'center'}),60);},
  };
}

// Aviso de reputación del Dashboard: una línea con lo importante, "Qué hago" abre el detalle y la X
// lo oculta (queda el puntito rojo al lado de Mercado Libre).
export function MeliReputationLine({ops,onNavigate}:{ops:ReturnType<typeof useMeliOps>;onNavigate?:(section:string)=>void}) {
  const [open,setOpen]=useState(false);
  const notice=useReputationNotice(ops);
  const {alert}=notice;
  if(!alert||notice.hidden)return null;
  const line=reputationLine(alert);
  const tone=alert.tone==='orange'?'is-orange':alert.tone==='risk'?'is-risk':'';
  return <div className="p-ajrep-wrap p-reveal" id={REP_ANCHOR}>
    <div className={`p-ajrep ${tone}`}>
      <div className="p-ajrep-line">
        <span className="p-ajrep-icon" aria-hidden="true"><AlertTriangle/></span>
        <span className="p-ajrep-text">
          <b>{line.label}</b>
          {notice.worse?<span className="p-chip p-r">Empeoró</span>:null}
          <span className="p-ajrep-detail">{line.parts.length?line.parts.map(part=><span key={part.key}> · {part.noun} <b>{part.rate}</b><span className="p-ajrep-max"> (máx {part.max})</span></span>):<> · {line.text}</>}</span>
        </span>
        <button type="button" className="p-ajrep-link" onClick={()=>setOpen(value=>!value)} aria-expanded={open}>Qué hago {open?'▴':'▾'}</button>
        <button type="button" className="p-ajrep-x" aria-label="Ocultar el aviso" title="Ocultar el aviso" onClick={()=>{setOpen(false);notice.dismiss();}}>×</button>
      </div>
      {open&&(alert.next||onNavigate)?<div className="p-ajrep-more">
        {alert.next?<span>{alert.next}</span>:null}
        {onNavigate?<button type="button" className="p-ajrep-link" onClick={()=>onNavigate('despachos')}>Ver las ventas con reclamo en Despachos ›</button>:null}
      </div>:null}
    </div>
    {open&&<ReputationSteps alert={alert} hurt={ops.data?.hurt||[]}/>}
  </div>;
}

// Puntito rojo al lado de "Mercado Libre" cuando el aviso está cerrado: al tocarlo vuelve a aparecer.
export function MeliReputationDot({ops}:{ops:ReturnType<typeof useMeliOps>}) {
  const notice=useReputationNotice(ops);
  if(!notice.alert||!notice.hidden)return null;
  const label=reputationLine(notice.alert).label;
  const tone=notice.alert.tone==='orange'?'is-orange':notice.alert.tone==='risk'?'is-risk':'';
  return <button type="button" className={`p-ajrep-dotBtn ${tone}`} onClick={notice.reopen} aria-label={`Mercado Libre: ${label.charAt(0).toLowerCase()}${label.slice(1)}. Tocá para ver el aviso`}>
    <i className="p-ajrep-dot" aria-hidden="true"/>
    <span className="p-ajrep-tip" aria-hidden="true">{label} · tocá para ver</span>
  </button>;
}

// Detalle del aviso: cuánto falta para subir de color, qué ventas la bajaron y qué hacer.
function ReputationSteps({alert,hurt}:{alert:ReputationAlert;hurt:HurtGroup[]}) {
  const [done,setDone]=useState<Record<string,boolean>>({});
  const tips=reputationTips(alert,hurt);
  const goals=alert.goals.filter(goal=>goal.state==='over'||goal.state==='ok');
  return <div className="p-op-steps">
      <div className="p-card">
        <h4>{alert.tone==='red'?'Cuánto te falta para salir de Rojo':alert.tone==='orange'?'Cuánto te falta para subir a Amarillo':'Cómo vienen tus números'}</h4>
        {goals.length?goals.map(goal=>{
          const over=goal.state==='over';
          const color=over?(goal.key==='claims'?'var(--coral)':'var(--amber)'):'var(--green)';
          return <div className="p-op-goal" key={goal.key}>
            <div className="p-op-goalRow"><span>{goal.label}</span>{over?<b className="p-neg">{goal.value??0} de {goal.base??'—'} ventas</b>:<b style={{color:'var(--green)'}}>Bien</b>}</div>
            <div className="p-op-track"><i style={{width:`${Math.round(goal.progress*100)}%`,background:color}}/></div>
            <small className="p-op-small">{over
              ?goal.missing>0?<>Te faltan <b style={{color:'var(--text)'}}>unas {goal.missing} {goal.missing===1?'venta':'ventas'} sin {goal.key==='claims'?'reclamo':goal.key==='cancellations'?'cancelar':'demora'}</b> para bajar a {formatRate(goal.limit)}.</>:<>Máximo {formatRate(goal.limit)}.</>
              :<>{formatRate(goal.rate)} de un máximo de {formatRate(goal.limit)}.</>}</small>
          </div>;
        }):<p className="p-op-small">Mercado Libre todavía no informó tus números.</p>}
      </div>
      <div className="p-card">
        <h4>Qué ventas te bajaron</h4>
        {hurt.length?hurt.map(group=><div className="p-op-cause" key={group.title}>
          <span className={`p-chip ${KIND[group.kind][1]}`}>{KIND[group.kind][0]}</span>
          <a href={saleUrl(group.lastOrderId)} target="_blank" rel="noopener noreferrer">{group.title}</a>
          <small>{group.sales===1?`Venta del ${shortDate(group.lastDate)}`:`${group.sales} ventas`}{group.refunded?` · ${group.refunded===group.sales&&group.sales>1?`las ${group.sales} reembolsadas`:group.refunded===1&&group.sales===1?'reembolsada':`${group.refunded} reembolsadas`}`:''} · {pesos(group.amount)}{group.kind==='claim'&&group.reason?<> · «{group.reason}»</>:null}</small>
        </div>):<p className="p-op-small">No encontramos ventas con reclamo o canceladas en el período que mide Mercado Libre.</p>}
        <p className="p-op-why">Tocás cada una y te lleva a la venta en Mercado Libre. Son las ventas con reclamo, cancelación o reembolso del período que mide Mercado Libre.</p>
      </div>
      <div className="p-card">
        <h4>Qué hacer ahora</h4>
        <ul className="p-op-todo">{tips.map(tip=><li key={tip.title} className={done[tip.title]?'is-done':''}>
          <button type="button" aria-label={done[tip.title]?'Marcar como pendiente':'Marcar como hecho'} onClick={()=>setDone(value=>({...value,[tip.title]:!value[tip.title]}))}>{done[tip.title]?<Check/>:null}</button>
          <span>{tip.title}<small>{tip.detail}</small></span>
        </li>)}</ul>
      </div>
    </div>;
}

// Sección "Despachos" (menú Operación): lista completa y reputación.
export function MeliDispatchSection({ops,onNavigate}:{ops:ReturnType<typeof useMeliOps>;onNavigate:(section:string)=>void}) {
  const {data,now,dispatch}=ops;
  return <>
    <div className="p-head"><div><div className="p-eyebrow">MERCADO LIBRE</div><h1>Despachos</h1><p>Las ventas de Mercado Libre que tenés que despachar, con la hora límite que da Mercado Libre para cada una, y cómo viene tu reputación.</p></div></div>
    {!data||!now?<div className="p-card p-empty">Cargando…</div>
    :!data.connected?<div className="p-card p-empty p-shipConnect"><p>Conectá Mercado Libre para ver tus despachos y tu reputación.</p><button type="button" className="p-btn p-primary" onClick={()=>onNavigate('integraciones')}>Conectar Mercado Libre</button></div>
    :<><MeliReputationAlert ops={ops} defaultOpen/>
    <div className={`p-meliOps ${data.reputation?.data?'is-two':''}`}>
      {dispatch&&<MeliDispatchCard items={dispatch.items} overdue={dispatch.overdue} today={dispatch.today} now={now}/>}
      {data.reputation?.data?<MeliReputationCard reputation={data.reputation} now={now}/>:null}
    </div></>}
  </>;
}
