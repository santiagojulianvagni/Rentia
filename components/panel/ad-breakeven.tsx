'use client';

import { useState, type ReactNode } from 'react';
import { Info } from 'lucide-react';
import { breakEvenRoas, perOrder, roasForTarget, roasVerdict, type RoasVerdict } from '../../lib/ad-allocation';
import '../../app/panel/area-publicidad.css';

// ROAS mínimo para no perder plata y ganancia por pedido, con la publicidad de todas las plataformas.
export type BreakEvenMetrics={revenue:number;orders:number;profitBeforeAds:number;totalAdSpend?:number;fixedCosts?:number};
export const ratio=(value:number|null)=>value===null?'—':`${value.toFixed(2).replace('.',',')}x`;
const pesos=(value:number)=>`$\u00a0${value.toFixed(2).replace('.',',')}`;
export const verdictChip:Record<RoasVerdict,[string,string]>={rentable:['Rentable','p-g'],limite:['Al límite','p-a'],pierde:['Pierde plata','p-r']};

export function PgTip({label,title,children}:{label:ReactNode;title?:string;children:ReactNode}) {
  return <span className="p-pg-tip" tabIndex={0}>{label}<Info aria-hidden="true"/><span className="p-pg-tipBox" role="tooltip">{title&&<b>{title}</b>}{children}</span></span>;
}

function Gauge({min,value}:{min:number;value:number|null}) {
  const max=Math.max(min*2,(value||0)*1.15),at=(x:number)=>`${Math.min(100,Math.max(0,x/max*100))}%`;
  const red=min*0.95/max*100,amber=min*(1.15-0.95)/max*100;
  return <div className="p-pg-gauge" role="img" aria-label={`Mínimo ${ratio(min)}${value!==null?`, tu ROAS ${ratio(value)}`:''}`}>
    <div className="p-pg-gaugeBar"><i style={{width:`${red}%`,background:'#ff6678'}}/><i style={{width:`${amber}%`,background:'#f5c451'}}/><i style={{flex:1,background:'#32d583'}}/></div>
    <span className="p-pg-mark p-pg-markTop" style={{left:at(min)}}><span>Mínimo {ratio(min)}</span></span>
    {value!==null&&<span className="p-pg-mark p-pg-markBot" style={{left:at(value)}}><span>Vos {ratio(value)}</span></span>}
  </div>;
}

// Para no perder plata: cada $ 1 de publicidad tiene que traer (facturación ÷ ganancia antes de publicidad) en ventas.
export function BreakEvenCard({metrics,complete}:{metrics:BreakEvenMetrics;complete:boolean}) {
  const min=breakEvenRoas(metrics.revenue,metrics.profitBeforeAds),ads=metrics.totalAdSpend||0,roas=ads>0&&metrics.revenue>0?metrics.revenue/ads:null;
  if(min===null)return <div className="p-card p-reveal"><span className="p-eyebrowS">PARA NO PERDER PLATA</span><span className="p-pg-big p-mono">—</span><p className="p-sub" style={{margin:0}}>Para calcularlo necesitamos ventas que dejen ganancia antes de publicidad, con sus costos cargados.</p></div>;
  const [label,tone]=roas===null?['sin publicidad en el período','p-n']:verdictChip[roasVerdict(roas,min)];
  return <div className="p-card p-reveal">
    <span className="p-eyebrowS">PARA NO PERDER PLATA</span>
    <span className="p-pg-big p-mono">{ratio(min)}</span>
    <p style={{margin:0,color:'var(--muted)',fontSize:13.5}}>Cada <b>{'$\u00a01'}</b> que ponés en publicidad tiene que traer <b>{pesos(min)}</b> en ventas, contando todo lo que vende la tienda.{roas!==null?<> Hoy traés <b>{pesos(roas)}</b>: estás </>:' '}<span className={`p-chip ${tone}`}>{label.toLowerCase()}</span></p>
    <Gauge min={min} value={roas}/>
    <div className="p-pg-legend"><span>Pierde plata</span><span>Al límite</span><span>Rentable</span></div>
    <p className="p-pg-sub" style={{margin:'10px 0 0'}}>Sale de tu margen antes de publicidad: de cada $ 100 que vendés te quedan {pesos(100/min)} para pagar publicidad.{complete?'':' Hay ventas sin todos sus costos: este número puede cambiar.'}</p>
  </div>;
}

function sliderStep(value:number) {const raw=Math.max(1,value/20),power=10**Math.floor(Math.log10(raw));return Math.ceil(raw/power)*power;}

// Cuenta por pedido promedio y cuánto podés gastar en publicidad por venta para ganar lo que querés.
export function ProfitPerOrderCard({metrics,money,period}:{metrics:BreakEvenMetrics;money:(value:number)=>string;period:string}) {
  const [target,setTarget]=useState(0);
  const numbers=perOrder({revenue:metrics.revenue,orders:metrics.orders,profitBeforeAds:metrics.profitBeforeAds,adSpend:metrics.totalAdSpend||0});
  if(!numbers)return <div className="p-card p-reveal"><span className="p-eyebrowS">POR CADA PEDIDO</span><p className="p-sub">Aparece cuando hay ventas cobradas en el período.</p></div>;
  const step=sliderStep(Math.max(0,numbers.beforeAds)),max=Math.max(step,Math.floor(Math.max(0,numbers.beforeAds)/step)*step);
  const goal=Math.min(target,max),{allowed,roas}=roasForTarget(numbers.ticket,numbers.beforeAds,goal);
  return <div className="p-card p-reveal" style={{'--i':1} as React.CSSProperties}>
    <span className="p-eyebrowS">POR CADA PEDIDO · {period.toUpperCase()}</span>
    <div className="p-pg-perOrder" style={{marginTop:8}}>
      <div className="p-kv"><span>Venta promedio</span><b className="p-mono">{money(numbers.ticket)}</b></div>
      <div className="p-kv"><span>Te deja antes de publicidad</span><b className={`p-mono ${numbers.beforeAds<0?'p-neg':''}`}>{money(numbers.beforeAds)}</b></div>
      <div className="p-kv"><span>Publicidad por pedido</span><b className="p-mono p-neg">− {money(numbers.ads)}</b></div>
      <div className="p-kv"><span><b style={{color:'var(--text)'}}>Ganancia por pedido</b>{metrics.fixedCosts?<small>antes de gastos fijos</small>:null}</span><b className={`p-mono ${numbers.profit<0?'p-neg':'p-pos'}`} style={{fontSize:20}}>{money(numbers.profit)}</b></div>
    </div>
    {numbers.beforeAds>0&&<div className="p-subcard" style={{marginBottom:0}}>
      <b>¿Cuánto querés ganar por pedido?</b>
      <input className="p-pg-range" type="range" min={0} max={max} step={step} value={goal} onChange={event=>setTarget(Number(event.target.value))} style={{'--fill':`${max>0?goal/max*100:0}%`} as React.CSSProperties} aria-label="Ganancia buscada por pedido"/>
      <p style={{margin:'6px 0 0'}}>{roas===null?<>Con tu margen actual no alcanza para ganar <b>{money(goal)}</b> por pedido.</>:<>Para ganar <b>{money(goal)}</b> por pedido, podés gastar hasta <b>{money(allowed)}</b> de publicidad por venta, o sea un ROAS de <b>{ratio(roas)}</b> o más.</>}</p>
    </div>}
  </div>;
}

// Versión corta para el Dashboard.
export function BreakEvenStrip({metrics,money,onOpen}:{metrics:BreakEvenMetrics;money:(value:number)=>string;onOpen:()=>void}) {
  const min=breakEvenRoas(metrics.revenue,metrics.profitBeforeAds),ads=metrics.totalAdSpend||0;
  const numbers=perOrder({revenue:metrics.revenue,orders:metrics.orders,profitBeforeAds:metrics.profitBeforeAds,adSpend:ads});
  if(min===null||!numbers||!(ads>0))return null;
  const roas=metrics.revenue/ads,[label,tone]=verdictChip[roasVerdict(roas,min)];
  return <div className="p-card p-pg-strip p-reveal">
    <div><small>Para no perder plata</small><b className="p-mono">{ratio(min)}</b><small>ROAS mínimo</small></div>
    <div><small>Tu ROAS</small><b className="p-mono">{ratio(roas)}</b><span className={`p-chip ${tone}`}>{label}</span></div>
    <div><small>Ganancia por pedido</small><b className={`p-mono ${numbers.profit<0?'p-neg':'p-pos'}`}>{money(numbers.profit)}</b><small>después de publicidad</small></div>
    <button type="button" className="p-btn p-small" style={{marginLeft:'auto'}} onClick={onOpen}>Ver detalle</button>
  </div>;
}
