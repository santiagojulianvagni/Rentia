'use client';

import { useState } from 'react';
import { ArrowUpRight, Check, Medal } from 'lucide-react';
import { formatShipBy } from '../../lib/meli-dispatch';
import { formatRate, hurtLists, metricHint, reputationAlert, reputationPeriodDays, reputationTips, reputationView, type ColorId, type HurtListed, type MetricKey, type ReputationAlert, type ReputationTip } from '../../lib/meli-reputation';
import { reputationLabel } from '../../lib/meli-reputation-notice';
import { saleLink } from '../../lib/store-dispatch';
import type { DispatchData, DispatchOps } from './dispatch-data';
import '../../app/panel/area-operacion.css';
import '../../app/panel/area-aj-reputacion.css';

// Reputación de Mercado Libre: una sola tarjeta con el color, los números, qué los bajó y qué hacer.
const SCALE:ColorId[]=['red','orange','yellow','light_green','green'];
const SCALE_LABELS:Record<string,string>={red:'Rojo',orange:'Naranja',yellow:'Amarillo',light_green:'Verde claro',green:'Verde'};
const MEDALS:Record<string,string>={platinum:'MercadoLíder Platinum',gold:'MercadoLíder Gold',silver:'MercadoLíder'};
const ZONE='America/Argentina/Buenos_Aires';
const longDate=(value:string)=>new Intl.DateTimeFormat('es-AR',{day:'numeric',month:'long',year:'numeric',timeZone:ZONE}).format(new Date(value));
const pesos=(value:number)=>`$ ${Math.round(value).toLocaleString('es-AR')}`;
const MISSING:Record<MetricKey,(sales:number)=>string>={
  claims:sales=>sales===1?'Te falta 1 venta sin reclamo':`Te faltan unas ${sales} ventas sin reclamo`,
  cancellations:sales=>sales===1?'Te falta 1 venta sin cancelar':`Te faltan unas ${sales} ventas sin cancelar`,
  delayed:sales=>sales===1?'Te falta 1 venta sin demora':`Te faltan unas ${sales} ventas sin demora`,
};

export function MeliReputation({data,now,canManage,onTips}:{data:DispatchData;now:Date;canManage:boolean;onTips:(tips:string[])=>void}) {
  const reputation=data.reputation;
  if(!reputation?.data)return null;
  const stored=reputation.data,view=reputationView(stored,reputation.site),alert=reputationAlert(stored,reputation.site);
  const active=view.realColor||view.color,period=reputationPeriodDays(stored),lists=hurtLists(data.hurt,period);
  const protectedUntil=view.protectedUntil&&Date.parse(view.protectedUntil)>now.getTime()?longDate(view.protectedUntil):null;
  const tips=alert?reputationTips(alert,data.hurt):[];
  return <section className="p-card p-reveal p-rep" aria-label="Tu reputación en Mercado Libre">
    <div className="p-cardHead"><div className="p-dp-name"><img src="/brands/mercado-libre-icon.png" alt=""/><div><h3>Tu reputación en Mercado Libre</h3><small>Mercado Libre mira tus ventas de los últimos <span>{`${period} días`}</span></small></div></div>
      <div className="p-repBadges"><span className={`p-repColor c-${view.color}`}><i/>{view.colorLabel}</span>{view.powerSeller&&MEDALS[view.powerSeller]&&<span className="p-chip p-a"><Medal className="p-i" aria-hidden="true"/>{MEDALS[view.powerSeller]}</span>}</div></div>
    {view.color!=='gray'&&<div className="p-repScale" role="img" aria-label={`Color: ${SCALE_LABELS[active]||view.colorLabel}`}>{SCALE.map(color=><i key={color} className={`c-${color} ${color===active?'is-on':''}`}/>)}</div>}
    <p className="p-repHead">{alert?alert.sub:view.headline}</p>
    {protectedUntil&&<p className="p-repNote">{`Tenés la reputación protegida hasta el ${protectedUntil}.`}</p>}
    {view.realColor&&<p className="p-repNote">{`Tu color real es ${SCALE_LABELS[view.realColor]}: estos son tus números reales.`}</p>}
    <Metrics view={view} alert={alert}/>
    {(lists.claims.length>0||lists.cancelled.length>0||tips.length>0)&&<div className="p-dp-repGrid">
      <div>
        <HurtList title="Reclamos" counted={stored.metrics.claims.value} empty="No tenés reclamos en ese período." rows={lists.claims}/>
        {lists.firstLeaves&&lists.lastLeaves&&<p className="p-dp-leaves">{lists.firstLeaves.slice(0,10)===lists.lastLeaves.slice(0,10)?`Deja de contar solo cerca del ${longDate(lists.firstLeaves)}.`:`Dejan de contar solos: el primero cerca del ${longDate(lists.firstLeaves)} y el último cerca del ${longDate(lists.lastLeaves)}.`}</p>}
        <HurtList title="Canceladas" counted={stored.metrics.cancellations.value} empty="No tenés ventas canceladas en ese período." rows={lists.cancelled}/>
      </div>
      {tips.length>0&&<div><h4>Qué hacer ahora</h4><Tips tips={tips} done={data.settings.tips} canManage={canManage} onChange={onTips}/></div>}
    </div>}
    <p className="p-shipFoot">Datos de Mercado Libre, actualizados <span>{formatShipBy(reputation.checkedAt,now)}</span>.</p>
  </section>;
}

function Metrics({view,alert}:{view:ReturnType<typeof reputationView>;alert:ReputationAlert|null}) {
  return <ul className="p-repMetrics p-dp-metrics">{view.metrics.map(metric=>{
    // Si hay algo para mejorar, se mide contra el color al que se quiere subir; si no, contra el actual.
    const goal=alert?.goals.find(item=>item.key===metric.key),limit=goal?goal.limit:metric.limit;
    const counted=metric.state!=='not_counted'&&limit!==null&&metric.rate!==null,over=counted&&metric.rate!>limit!+1e-9;
    const state=!counted?metric.state:over?'over':goal?'ok':metric.state;
    return <li key={metric.key} className={`is-${state}`}>
      <div className="p-repRow"><span>{metric.label}</span><b className="p-mono">{metric.value===null?'—':metric.value} <small>({formatRate(metric.rate)})</small></b></div>
      {counted&&<div className="p-repBar" aria-hidden="true"><i style={{width:`${Math.min(100,metric.rate!/limit!*100)}%`}}/></div>}
      <div className="p-repRow p-repHint"><small>{over&&goal&&goal.missing>0?MISSING[metric.key](goal.missing):counted&&goal?over?'Pasaste el límite':'Vas bien':metricHint(metric,view.mode)}</small>{counted&&<small>{`Máximo ${formatRate(limit)}`}</small>}</div>
    </li>;
  })}</ul>;
}

const MAX_HURT=4;
function HurtList({title,counted,empty,rows}:{title:string;counted:number|null;empty:string;rows:HurtListed[]}) {
  const [all,setAll]=useState(false);
  return <div className="p-dp-hurt">
    <h4>{title}</h4>
    {!rows.length?<p className="p-op-small">{empty}</p>:<ul>{(all?rows:rows.slice(0,MAX_HURT)).map(sale=><li key={sale.orderId}>
      <a href={saleLink('mercadolibre',sale.orderId,null)!} target="_blank" rel="noopener noreferrer"><span translate="no">{sale.title||`#${sale.orderId}`}</span><ArrowUpRight className="p-i" aria-hidden="true"/></a>
      {sale.open&&<span className="p-chip p-r">Abierto: respondelo</span>}
      <small><span>{longDate(sale.date)}</span> · <span className="p-mono">{pesos(sale.total)}</span>{sale.reason?<> · <span>{sale.reason}</span></>:null}</small>
    </li>)}</ul>}
    {rows.length>MAX_HURT&&<button type="button" className="p-linkBtn" onClick={()=>setAll(value=>!value)}>{all?'Ver menos':'Ver todas'}</button>}
    {counted!==null&&rows.length>counted&&<p className="p-op-small">{counted===1?`Para tu reputación, Mercado Libre cuenta 1 de estas ${rows.length}.`:`Para tu reputación, Mercado Libre cuenta ${counted} de estas ${rows.length}.`}</p>}
  </div>;
}

function Tips({tips,done,canManage,onChange}:{tips:ReputationTip[];done:string[];canManage:boolean;onChange:(tips:string[])=>void}) {
  // Al guardar se olvidan los tildes de consejos que ya no están.
  const keys=new Set(tips.map(tip=>tip.key)),current=done.filter(key=>keys.has(key));
  return <ul className="p-op-todo">{tips.map(tip=>{
    const checked=current.includes(tip.key);
    return <li key={tip.key} className={checked?'is-done':''}>
      <button type="button" disabled={!canManage} aria-pressed={checked} aria-label={checked?'Marcar como pendiente':'Marcar como hecho'} onClick={()=>onChange(checked?current.filter(key=>key!==tip.key):[...current,tip.key])}>{checked?<Check/>:null}</button>
      <span><span>{tip.title}</span><small>{tip.detail}</small>{tip.orderId&&<a className="p-linkBtn" href={saleLink('mercadolibre',tip.orderId,null)!} target="_blank" rel="noopener noreferrer">Abrir la venta</a>}</span>
    </li>;
  })}</ul>;
}

// Puntito al lado de "Mercado Libre" en el Dashboard cuando la reputación necesita atención: lleva a Despachos.
export function MeliReputationDot({ops,onOpen}:{ops:DispatchOps;onOpen:()=>void}) {
  const reputation=ops.data?.reputation,alert=reputation?.data?reputationAlert(reputation.data,reputation.site):null;
  if(!alert)return null;
  const label=reputationLabel(alert);
  const tone=alert.tone==='orange'?'is-orange':alert.tone==='risk'?'is-risk':'';
  return <button type="button" className={`p-ajrep-dotBtn ${tone}`} onClick={onOpen} aria-label={`Mercado Libre: ${label.charAt(0).toLowerCase()}${label.slice(1)}. Tocá para ver el aviso`}>
    <i className="p-ajrep-dot" aria-hidden="true"/>
    <span className="p-ajrep-tip" aria-hidden="true">{label} · tocá para ver</span>
  </button>;
}
