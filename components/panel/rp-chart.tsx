'use client';

import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { signedScale } from '../../lib/chart-scale';
import { argentinaToday, ONGOING_LABEL, ONGOING_NOTE, ongoingPoint, seriesAverage, seriesTotal } from '../../lib/chart-series';
import '../../app/panel/area-graficos.css';

export type RpChartPoint={label:string;detail?:string;[key:string]:number|string|undefined};

type Props={
  data:RpChartPoint[];
  valueKey:string;
  secondKey?:string|null;
  type?:'area'|'line'|'bar';
  color?:string;
  secondColor?:string;
  height?:number;
  format:(value:number)=>string;
  axisFormat?:(value:number)=>string;
  name?:string;
  secondName?:string;
  // Referencia de colores arriba del gráfico con el total de cada serie (por defecto, la suma de lo dibujado).
  legend?:boolean;
  total?:ReactNode;
  secondTotal?:ReactNode;
  // Los valores negativos (días con pérdida) bajan de la línea de $ 0 con este color.
  lossColor?:string;
  lossLabel?:string;
  // Línea punteada con el promedio de la serie principal y su monto al costado derecho.
  average?:{label:string;format:(value:number)=>string};
  // Dato extra al pie del tooltip.
  tipNote?:(point:RpChartPoint,index:number)=>ReactNode;
};

// Gráfico del panel: área, línea o barras con tooltip al pasar el mouse. Las pérdidas se dibujan
// debajo de $ 0 en rojo, nunca pegadas al eje. Si el último punto es hoy (o la semana o el mes de hoy),
// va "en curso": punteado y sin rojo, porque ya carga los gastos fijos de todo el día y las ventas siguen entrando.
const ONGOING_COLOR='#8ea3b6';
export default function RpChart({data,valueKey,secondKey=null,type='area',color='#21d4c2',secondColor='#21d4c2',height=280,format,axisFormat,name,secondName,legend=false,total,secondTotal,lossColor='#ff6678',lossLabel='Día con pérdida',average,tipNote}:Props) {
  const box=useRef<HTMLDivElement>(null);
  const [width,setWidth]=useState(0);
  const [hover,setHover]=useState<number|null>(null);
  // Ancho real del detalle, para que nunca se salga del gráfico (los nombres largos lo ensanchan).
  const tip=useRef<HTMLDivElement>(null);
  const [tipWidth,setTipWidth]=useState(220);
  useLayoutEffect(()=>{const measured=tip.current?.offsetWidth;if(measured&&measured!==tipWidth)setTipWidth(measured);},[hover,tipWidth]);
  const id=useId().replace(/:/g,'');
  useEffect(()=>{
    const element=box.current;if(!element)return;
    const observer=new ResizeObserver(entries=>setWidth(Math.round(entries[0].contentRect.width)));
    observer.observe(element);setWidth(element.clientWidth);
    return()=>observer.disconnect();
  },[]);
  // Hoy se conoce recién en el navegador (así el HTML del servidor no cambia).
  const [today,setToday]=useState('');
  useEffect(()=>{queueMicrotask(()=>setToday(argentinaToday()));},[]);
  const vals=data.map(point=>Number(point[valueKey]||0));
  const sec=secondKey?data.map(point=>Number(point[secondKey]||0)):null;
  // Solo importa cuando hoy da negativo (la pérdida falsa); con hoy en positivo el gráfico queda igual.
  const found=today?ongoingPoint(data,today):null;
  const ongoing=found&&(vals[found.index]<0||(sec?.[found.index]??0)<0)?found:null,live=ongoing?ongoing.index:-1;
  const all=[...vals,...(sec||[])];
  const hasNeg=all.some(value=>value<0);
  // Pérdidas "de verdad" (días cerrados): el punto en curso no cuenta para el rojo ni para la referencia.
  const closedNeg=vals.some((value,index)=>value<0&&index!==live)||Boolean(sec?.some((value,index)=>value<0&&index!==live));
  // Eje con números redondos y sin valores repetidos (con datos enteros, tramos enteros); con pérdidas baja de $ 0.
  const scale=signedScale(Math.min(0,...all),Math.max(0,...all),{integer:all.every(value=>Number.isInteger(value))});
  const avgValue=average?seriesAverage(vals):0;
  const W=Math.max(260,width),H=height;
  // En el celular el monto del promedio no va al costado (le quitaba un tercio al gráfico): queda en la referencia de arriba.
  const sideAverage=Boolean(average)&&W>=420;
  const P={l:hasNeg?70:62,r:sideAverage?86:8,t:12,b:26};
  const inner=W-P.l-P.r;
  const slot=inner/Math.max(1,data.length);
  // Las barras van en el centro de su espacio (no sobre el borde) para no salirse con pocos datos.
  const x=(index:number)=>type==='bar'?P.l+slot*(index+.5):P.l+inner*(data.length<=1?.5:index/(data.length-1));
  const y=(value:number)=>P.t+(H-P.t-P.b)*(scale.top-value)/Math.max(1e-9,scale.top-scale.bottom);
  const zero=y(0);
  const path=(values:number[])=>values.map((value,index)=>`${index?'L':'M'}${x(index).toFixed(1)} ${y(value).toFixed(1)}`).join(' ');
  const area=(values:number[])=>`${path(values)} L${x(values.length-1).toFixed(1)} ${zero.toFixed(1)} L${x(0).toFixed(1)} ${zero.toFixed(1)}Z`;
  const axis=axisFormat||format;
  const step=Math.max(1,Math.ceil(data.length/Math.max(3,Math.floor(W/90))));
  const bars=sec?2:1,gap=sec?3:0;
  const group=Math.min(slot*.72,bars*34);
  const barWidth=Math.max(3,group/bars-gap);
  const series=[{key:'a',name:name||'',color,values:vals,total,gradient:`${id}a`},...(sec?[{key:'b',name:secondName||'Ganancia',color:secondColor,values:sec,total:secondTotal,gradient:`${id}b`}]:[])];
  const move=(event:React.MouseEvent<SVGSVGElement>)=>{
    if(!data.length)return;
    const rect=event.currentTarget.getBoundingClientRect();
    const index=type==='bar'?Math.floor((event.clientX-rect.left-P.l)/slot):Math.round((event.clientX-rect.left-P.l)/inner*(data.length-1));
    setHover(Math.max(0,Math.min(data.length-1,index)));
  };
  const active=hover===null?null:data[hover];
  const note=active&&hover!==null?hover===live?ONGOING_NOTE:tipNote?tipNote(active,hover):null:null;
  const chart=<div className="p-chart" style={{height}} ref={box} onMouseLeave={()=>setHover(null)}>
    {width>0&&<svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} onMouseMove={move} role="img" aria-label={name||'Gráfico'}>
      <defs>
        <linearGradient id={`${id}a`} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor={color} stopOpacity=".32"/><stop offset="1" stopColor={color} stopOpacity="0"/></linearGradient>
        <linearGradient id={`${id}b`} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor={secondColor} stopOpacity=".3"/><stop offset="1" stopColor={secondColor} stopOpacity="0"/></linearGradient>
        {hasNeg&&<>
          <linearGradient id={`${id}n`} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor={lossColor} stopOpacity=".05"/><stop offset="1" stopColor={lossColor} stopOpacity=".38"/></linearGradient>
          <clipPath id={`${id}up`}><rect x={0} y={-P.t} width={W} height={Math.max(0,zero+P.t)}/></clipPath>
          <clipPath id={`${id}down`}><rect x={0} y={zero} width={W} height={Math.max(0,H-zero)}/></clipPath>
        </>}
      </defs>
      <g className="p-axis">
        {scale.values.map(tick=><g key={tick}>{!(hasNeg&&tick===0)&&<line className="p-gridl" x1={P.l} x2={W-P.r} y1={y(tick)} y2={y(tick)}/>}<text x={P.l-10} y={y(tick)+4} textAnchor="end" className={hasNeg&&tick===0?'p-gc-zeroLabel':undefined}>{axis(tick)}</text></g>)}
        {data.map((point,index)=>index%step===0?<text key={index} x={x(index)} y={H-6} textAnchor="middle">{point.label}</text>:null)}
      </g>
      {type==='bar'?data.map((point,index)=><g key={index}>{series.map((serie,order)=>{
        const value=serie.values[index];
        if(!value)return null;
        const negative=value<0,current=index===live;
        return <rect key={serie.key} className={`p-barr ${negative&&!current?'p-gc-barNeg':''} ${current?'p-gc-barLive':''}`} x={x(index)-group/2+order*(barWidth+gap)+gap/2} y={negative?zero:y(value)} width={barWidth} height={Math.max(1,Math.abs(y(value)-zero))} rx={3} fill={current&&negative?ONGOING_COLOR:negative?lossColor:serie.color} opacity={hover===null||hover===index?1:.55} style={{animationDelay:`${index*10}ms`}}/>;
      })}</g>):series.map(serie=>{
        // El tramo hasta el punto en curso va aparte, punteado y sin rojo.
        const closed=live>0?serie.values.slice(0,live):serie.values;
        const negative=closed.some(value=>value<0);
        const liveValue=live>0?serie.values[live]:0;
        return <g key={serie.key}>
          {type==='area'&&<path className="p-areaFill" d={area(closed)} fill={`url(#${serie.gradient})`} clipPath={negative?`url(#${id}up)`:undefined}/>}
          {type==='area'&&negative&&<path className="p-areaFill" d={area(closed)} fill={`url(#${id}n)`} clipPath={`url(#${id}down)`}/>}
          <path className="p-line" pathLength={1} d={path(closed)} stroke={serie.color} clipPath={negative?`url(#${id}up)`:undefined}/>
          {negative&&<path className="p-line" pathLength={1} d={path(closed)} stroke={lossColor} clipPath={`url(#${id}down)`}/>}
          {live>0&&<><line className="p-gc-liveLine" x1={x(live-1)} y1={y(serie.values[live-1])} x2={x(live)} y2={y(liveValue)} stroke={liveValue<0?ONGOING_COLOR:serie.color}/><circle className="p-gc-liveDot" r={3.5} cx={x(live)} cy={y(liveValue)} stroke={liveValue<0?ONGOING_COLOR:serie.color}/></>}
          {data.length<=2&&serie.values.map((value,index)=>index===live&&live>0?null:<circle key={index} r={4} cx={x(index)} cy={y(value)} fill={value<0&&index!==live?lossColor:index===live&&value<0?ONGOING_COLOR:serie.color}/>)}
        </g>;
      })}
      {hasNeg&&<line className="p-gc-zero" x1={P.l} x2={W-P.r} y1={zero} y2={zero}/>}
      {average&&data.length>0&&<g>
        <line className="p-gc-avg" x1={P.l} x2={W-P.r} y1={y(avgValue)} y2={y(avgValue)}/>
        {sideAverage&&<><text className="p-gc-avgText" x={W-P.r+8} y={y(avgValue)-2}>{average.format(avgValue)}</text>
        <text className="p-gc-avgSub" x={W-P.r+8} y={y(avgValue)+11}>promedio</text></>}
      </g>}
      {hover!==null&&<><line className="p-hover" x1={x(hover)} x2={x(hover)} y1={P.t} y2={H-P.b} stroke="#36607f" strokeDasharray="3 4"/>{type!=='bar'&&series.map(serie=><circle key={serie.key} r={5} cx={x(hover)} cy={y(serie.values[hover])} fill={serie.values[hover]<0?hover===live?ONGOING_COLOR:lossColor:serie.color} stroke="#07111f" strokeWidth={2}/>)}</>}
    </svg>}
    {active&&hover!==null&&<div ref={tip} className="p-tip p-gc-tip" style={{opacity:1,left:Math.max(0,Math.min(W-tipWidth,x(hover)-tipWidth/2)),top:0}}>
      <b>{active.detail||active.label}{hover===live&&ongoing?<span className="p-gc-liveTag">{ONGOING_LABEL[ongoing.unit]}</span>:null}</b>
      {series.map(serie=>{const value=serie.values[hover],red=value<0&&hover!==live;return <div className="p-gc-tipRow" key={serie.key}><span><i style={{background:red?lossColor:value<0?ONGOING_COLOR:serie.color}}/>{serie.name}</span><b className={`p-mono ${red?'p-gc-neg':''}`}>{format(value)}</b></div>;})}
      {note?<div className="p-gc-tipNote">{note}</div>:null}
    </div>}
  </div>;
  if(!legend)return chart;
  return <div>
    <div className="p-gc-legend">
      {series.map(serie=>{const sum=seriesTotal(serie.values);return <span key={serie.key}><i className={type==='bar'?undefined:'p-gc-swLine'} style={{background:serie.color}}/>{serie.name}<b className={sum<0?'p-gc-neg':undefined}>{serie.total!==undefined?serie.total:format(sum)}</b></span>;})}
      {closedNeg&&<span><i style={{background:lossColor}}/>{lossLabel}</span>}
      {ongoing&&<span><i className="p-gc-swLive"/>{ONGOING_LABEL[ongoing.unit]}</span>}
      {average&&<span><i className="p-gc-swLine p-gc-swAvg"/>{average.label}<b>{average.format(avgValue)}</b></span>}
    </div>
    {chart}
  </div>;
}
