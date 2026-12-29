'use client';

import { useState } from 'react';
import { ARRIVAL_INFO, ARRIVAL_KEYS, arrivalBuckets, type ArrivalDay } from '../../lib/sale-origin';

// Día por día (o semana o mes, según el período): lo que dejó cada lado al lado de lo gastado en anuncios, o cuántas ventas trajo.
type Money=(value:number)=>string;
type Bucket=ArrivalDay&{until:string};
const count=(value:number)=>value.toLocaleString('es-AR');
const at=(day:string,options:Intl.DateTimeFormatOptions)=>new Intl.DateTimeFormat('es-AR',{...options,timeZone:'UTC'}).format(new Date(`${day}T12:00:00Z`));

export default function ArrivalChart({days,since,until,money}:{days:ArrivalDay[];since:string;until:string;money:Money}) {
  const [view,setView]=useState<'money'|'sales'>('money'),[picked,setPicked]=useState<number|null>(null);
  const length=Math.round((Date.parse(until)-Date.parse(since))/86_400_000)+1,step=length<=31?1:length<=190?7:'month';
  const buckets=arrivalBuckets(days,since,until,step),spent=buckets.some(bucket=>bucket.spend>0),shown=ARRIVAL_KEYS.filter(key=>buckets.some(bucket=>bucket.orders[key]));
  if(length<2||!shown.length)return null;
  const value=(bucket:Bucket,key:typeof ARRIVAL_KEYS[number])=>Math.max(0,(view==='money'?bucket.profit:bucket.orders)[key]||0);
  const total=(bucket:Bucket)=>shown.reduce((sum,key)=>sum+value(bucket,key),0);
  const max=Math.max(1,...buckets.map(bucket=>Math.max(total(bucket),view==='money'?bucket.spend:0)));
  const name=(bucket:Bucket)=>step==='month'?at(bucket.date,{month:'long',year:'numeric'}):bucket.date===bucket.until?at(bucket.date,{weekday:'long',day:'numeric',month:'long'}):`${at(bucket.date,{day:'numeric',month:'short'})} – ${at(bucket.until,{day:'numeric',month:'short'})}`;
  const every=Math.max(1,Math.ceil(buckets.length/8)),current=picked===null?null:buckets[picked];
  return <div className="p-card p-reveal p-lle-gap">
    <div className="p-cardHead p-lle-head"><div><h3>{step===1?'Día por día':step===7?'Semana por semana':'Mes por mes'}</h3><span className="p-sub">{view==='money'?spent?'Lo que te dejaron las ventas de cada lado y, al lado, lo que gastaste en anuncios.':'Lo que te dejaron las ventas de cada lado.':'Cuántas ventas llegaron por cada lado.'}</span></div>
      <div className="p-tabs"><button type="button" className={view==='money'?'p-on':undefined} onClick={()=>setView('money')}>Ganancia</button><button type="button" className={view==='sales'?'p-on':undefined} onClick={()=>setView('sales')}>Ventas</button></div></div>
    <div className="p-lle-chart" onMouseLeave={()=>setPicked(null)}>{buckets.map((bucket,index)=><button type="button" key={bucket.date} className={picked===index?'is-on':undefined} aria-label={name(bucket)} onMouseEnter={()=>setPicked(index)} onFocus={()=>setPicked(index)} onClick={()=>setPicked(index)}>
      <span><i className="is-stack" style={{height:`${total(bucket)/max*100}%`}}>{shown.filter(key=>value(bucket,key)>0).map(key=><i key={key} style={{flexGrow:value(bucket,key),background:ARRIVAL_INFO[key].color}}/>)}</i>{view==='money'&&spent&&<i className="is-cost" style={{height:`${bucket.spend/max*100}%`}}/>}</span>
      <small>{index%every===0?step==='month'?at(bucket.date,{month:'short'}):at(bucket.date,{day:'numeric',month:'numeric'}):'\u00a0'}</small></button>)}</div>
    <p className="p-lle-pick" aria-live="polite">{current?<><b>{name(current)}</b>{shown.filter(key=>current.orders[key]).map(key=><span key={key}><i className="p-lle-dot" style={{background:ARRIVAL_INFO[key].color}}/><span>{ARRIVAL_INFO[key].label}</span> <b className="p-mono">{count(current.orders[key]!)}</b>{view==='money'&&<b className="p-mono">{money(current.profit[key]||0)}</b>}</span>)}{!shown.some(key=>current.orders[key])&&<span>Sin ventas</span>}{current.spend>0&&<span><i className="p-lle-dot is-cost"/><span>Gastaste</span> <b className="p-mono">{money(current.spend)}</b></span>}</>
      :<>{shown.map(key=><span key={key}><i className="p-lle-dot" style={{background:ARRIVAL_INFO[key].color}}/><span>{ARRIVAL_INFO[key].label}</span></span>)}{view==='money'&&spent&&<span><i className="p-lle-dot is-cost"/><span>Gastaste en anuncios</span></span>}</>}</p>
  </div>;
}
