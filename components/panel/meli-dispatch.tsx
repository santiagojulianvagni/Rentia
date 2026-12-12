'use client';

import { useEffect, useState } from 'react';
import { PackageCheck, Medal, AlertTriangle, ArrowRight } from 'lucide-react';
import { argentinaTime, classifyDispatch, formatShipBy, type DispatchItem, type DispatchRow } from '../../lib/meli-dispatch';
import { formatRate, metricHint, reputationAtRisk, reputationView, type ColorId, type StoredReputation } from '../../lib/meli-reputation';

// Despachos de Mercado Libre y reputación del vendedor. Los datos vienen de la base (los trae la
// sincronización); el panel los vuelve a pedir cuando cambian los datos del resumen y recalcula
// "atrasada" / "vence hoy" cada minuto con la hora actual.

export type MeliOpsData={connected:boolean;dispatch:DispatchRow[];reputation:{site:string|null;data:StoredReputation|null;checkedAt:string}|null;shippingRuleChange?:{threshold:number;previous:number;changedAt:string}|null};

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

// Aviso de una línea en el Dashboard: solo si hay algo urgente. Lleva a la sección Despachos.
export function MeliDispatchBanner({ops,onNavigate}:{ops:ReturnType<typeof useMeliOps>;onNavigate:(section:string)=>void}) {
  const {data,dispatch}=ops;
  if(!data?.connected||!dispatch)return null;
  const risk=reputationAtRisk(data.reputation?.data??null,data.reputation?.site??null);
  if(!dispatch.overdue&&!dispatch.today&&!risk)return null;
  const tone=dispatch.overdue?'is-overdue':dispatch.today?'is-today':'is-risk';
  return <button type="button" className={`p-shipBanner p-reveal ${tone}`} onClick={()=>onNavigate('despachos')}>
    <span className="p-shipBannerIcon" aria-hidden="true">{dispatch.overdue?<AlertTriangle className="p-i"/>:<PackageCheck className="p-i"/>}</span>
    <span className="p-shipBannerText">
      <b>
        <span>Mercado Libre:</span>{' '}
        {dispatch.overdue>0&&<span>{plural(dispatch.overdue,'1 venta atrasada','{n} ventas atrasadas')}</span>}
        {dispatch.overdue>0&&dispatch.today>0&&<span> y </span>}
        {dispatch.today>0&&<span>{plural(dispatch.today,'1 vence hoy','{n} vencen hoy')}</span>}
        {!dispatch.overdue&&!dispatch.today&&<span>cuidá tu reputación</span>}
      </b>
      {risk&&<small>{risk}</small>}
    </span>
    <span className="p-shipBannerGo">Ver despachos <ArrowRight className="p-i" aria-hidden="true"/></span>
  </button>;
}

// Sección "Despachos" (menú Operación): lista completa y reputación.
export function MeliDispatchSection({ops,onNavigate}:{ops:ReturnType<typeof useMeliOps>;onNavigate:(section:string)=>void}) {
  const {data,now,dispatch}=ops;
  return <>
    <div className="p-head"><div><div className="p-eyebrow">MERCADO LIBRE</div><h1>Despachos</h1><p>Las ventas de Mercado Libre que tenés que despachar, con la hora límite que da Mercado Libre para cada una, y cómo viene tu reputación.</p></div></div>
    {!data||!now?<div className="p-card p-empty">Cargando…</div>
    :!data.connected?<div className="p-card p-empty p-shipConnect"><p>Conectá Mercado Libre para ver tus despachos y tu reputación.</p><button type="button" className="p-btn p-primary" onClick={()=>onNavigate('integraciones')}>Conectar Mercado Libre</button></div>
    :<div className={`p-meliOps ${data.reputation?.data?'is-two':''}`}>
      {dispatch&&<MeliDispatchCard items={dispatch.items} overdue={dispatch.overdue} today={dispatch.today} now={now}/>}
      {data.reputation?.data?<MeliReputationCard reputation={data.reputation} now={now}/>:null}
    </div>}
  </>;
}
