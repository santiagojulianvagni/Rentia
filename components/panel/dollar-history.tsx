'use client';

import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { MARKET_TYPES, rateLabels, type MarketType, type QuotePoint, type RateType } from '../../lib/exchange-rates';
import RpSelect from './rp-select';
import { dayText, daysBefore, pesos, rateNames, wholePesos } from './dollar-shared';

const PERIODS=[{days:7,label:'7 días'},{days:30,label:'30 días'},{days:365,label:'1 año'}],TOP=16,BOTTOM=220,HEIGHT=250;

// Cómo se movió el dólar, con otro al lado para comparar si se quiere.
export default function DollarHistory({type,manual,points,late,now,today}:{type:MarketType|RateType;manual:boolean;points:QuotePoint[]|null;late:boolean;now:number|null;today:string}) {
  const [days,setDays]=useState(30),[other,setOther]=useState<MarketType|''>(''),[second,setSecond]=useState<{type:string;points:QuotePoint[]}|null>(null),[active,setActive]=useState<number|null>(null),[width,setWidth]=useState(900),box=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    if(!other)return;
    let gone=false;
    fetch(`/api/finance/exchange-history?type=${other}`).then(response=>response.ok?response.json():null).then((result:{history:QuotePoint[]}|null)=>{if(!gone)setSecond({type:other,points:result?.history||[]});}).catch(()=>{if(!gone)setSecond({type:other,points:[]});});
    return()=>{gone=true;};
  },[other]);
  const ready=Boolean(points?.length);
  useEffect(()=>{const node=box.current;if(!node)return;const measure=()=>setWidth(Math.max(260,node.clientWidth));measure();const observer=new ResizeObserver(measure);observer.observe(node);return()=>observer.disconnect();},[ready]);
  const {main,extra}=useMemo(()=>{
    const from=daysBefore(today,days-1),inside=(list:QuotePoint[])=>list.filter(point=>point.date>=from&&point.date<=today);
    const base=inside(points||[]);
    // El precio de hoy todavía no está en el historial: se suma al final.
    return {main:now&&base.length&&base[base.length-1].date<today?[...base,{date:today,sell:now}]:base,extra:other&&second?.type===other?inside(second.points):[]};
  },[points,second,other,days,today,now]);
  const all=[...main,...extra],values=all.map(point=>point.sell),least=Math.min(...values),most=Math.max(...values),pad=Math.max((most-least)*.15,most*.008,1),low=least-pad,high=most+pad;
  const first=main.length?Date.parse(main[0].date):0,last=main.length?Date.parse(main[main.length-1].date):0,left=58,right=12;
  const x=(date:string)=>left+Math.max(0,Math.min(1,(Date.parse(date)-first)/Math.max(1,last-first)))*(width-left-right),y=(value:number)=>BOTTOM-(value-low)/(high-low)*(BOTTOM-TOP);
  const path=(list:QuotePoint[])=>list.map((point,index)=>`${index?'L':'M'}${x(point.date).toFixed(1)},${y(point.sell).toFixed(1)}`).join(' ');
  const shown=main[active===null?main.length-1:Math.min(active,main.length-1)],beside=shown&&[...extra].reverse().find(point=>point.date<=shown.date);
  const point=(event:PointerEvent<SVGSVGElement>)=>{const rect=event.currentTarget.getBoundingClientRect(),at=(event.clientX-rect.left)*width/rect.width;let best=0;main.forEach((item,index)=>{if(Math.abs(x(item.date)-at)<Math.abs(x(main[best].date)-at))best=index;});setActive(best);};
  const key=(event:KeyboardEvent)=>{const move=({ArrowLeft:-1,ArrowRight:1} as Record<string,number>)[event.key];if(!move||!main.length)return;event.preventDefault();setActive(current=>Math.max(0,Math.min(main.length-1,(current??main.length-1)+move)));};
  return <section className="p-card p-du-history"><header><div><h2>Cómo se movió</h2><p>{manual?'Como el tuyo es manual, te mostramos el oficial de referencia.':'Precio de venta de cada día, sin tu porcentaje.'}</p></div>
    <div className="p-seg" role="group" aria-label="Período del gráfico">{PERIODS.map(item=><button type="button" key={item.days} className={days===item.days?'p-on':''} aria-pressed={days===item.days} onClick={()=>{setDays(item.days);setActive(null);}}>{item.label}</button>)}</div></header>
    <div className="p-du-legend">{shown&&<span className="is-main"><small>{rateNames[type]}</small><b className="p-mono">{pesos(shown.sell)}</b></span>}{beside&&other&&<span className="is-other"><small>{rateNames[other]}</small><b className="p-mono">{pesos(beside.sell)}</b></span>}{shown&&<span><small>Día</small><b>{dayText(shown.date,true)}</b></span>}
      <label><small>Comparar con</small><span className="p-input"><RpSelect value={other} aria-label="Comparar con otro dólar" onChange={event=>setOther(event.target.value as MarketType|'')}><option value="">Ninguno</option>{MARKET_TYPES.filter(item=>item!==type).map(item=><option key={item} value={item}>{rateLabels[item]}</option>)}</RpSelect></span></label></div>
    {points===null?<div className="p-empty" role="status">Buscando los precios…</div>:!main.length?<div className="p-empty">No pudimos traer los precios anteriores. Probá más tarde.</div>:<div ref={box} className="p-du-chart" role="slider" tabIndex={0} aria-label="Ver el precio de cada día" aria-valuemin={0} aria-valuemax={main.length-1} aria-valuenow={active??main.length-1} aria-valuetext={shown?`${dayText(shown.date,true)}: ${pesos(shown.sell)}`:undefined} onKeyDown={key}>
      <svg viewBox={`0 0 ${width} ${HEIGHT}`} aria-hidden="true" onPointerMove={point} onPointerDown={point} onPointerLeave={()=>setActive(null)}>
        {[0,1,2,3].map(index=>{const value=low+(high-low)*index/3;return <g key={index}><line x1={left} x2={width-right} y1={y(value)} y2={y(value)} className="p-du-grid"/><text x={left-10} y={y(value)+4} textAnchor="end">{wholePesos(value)}</text></g>;})}
        <path d={`${path(main)} L${x(main[main.length-1].date)},${BOTTOM} L${left},${BOTTOM} Z`} className="p-du-area"/>
        {extra.length>1&&<path d={path(extra)} className="p-du-line is-other"/>}<path d={path(main)} className="p-du-line"/>
        <text x={left} y={HEIGHT-8}>{dayText(main[0].date,days>90)}</text><text x={width-right} y={HEIGHT-8} textAnchor="end">{dayText(main[main.length-1].date,days>90)}</text>
        {shown&&active!==null&&<><line x1={x(shown.date)} x2={x(shown.date)} y1={TOP} y2={BOTTOM} className="p-du-cross"/><circle cx={x(shown.date)} cy={y(shown.sell)} r={5} className="p-du-dot"/>{beside&&<circle cx={x(shown.date)} cy={y(beside.sell)} r={5} className="p-du-dot is-other"/>}</>}
      </svg></div>}
    <p className="p-du-source"><span>Fuente:</span> <a href="https://argentinadatos.com" target="_blank" rel="noreferrer" translate="no">ArgentinaDatos</a> <span>y</span> <a href="https://dolarapi.com" target="_blank" rel="noreferrer" translate="no">DolarApi</a>{late&&<span> · No hay precios más nuevos por ahora.</span>}</p></section>;
}
