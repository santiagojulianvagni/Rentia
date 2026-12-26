'use client';

import { useEffect, useId, useMemo, useRef, useState, type PointerEvent } from 'react';
import { averageRetention, CURVE_SECONDS, hasCurve, readRetention, secondLabel, type RetentionContext, type VideoRetention } from '../../lib/video-retention';
import '../../app/panel/area-retencion.css';

const percent=(value:number|undefined)=>value===undefined?'—':`${Math.round(value)} %`;
const seconds=(value:number|null)=>value===null?'—':`${value.toLocaleString('es-AR',{maximumFractionDigits:1})} s`;

// La curva chica de cada video, con una frase de dónde se va la gente.
export function RetentionBox({retention,others,context,onOpen}:{retention:VideoRetention;others:VideoRetention[];context:RetentionContext;onOpen:()=>void}) {
  const average=useMemo(()=>averageRetention(others),[others]);
  if(!hasCurve(retention))return <div className="p-vrBox p-vrFew"><span><small>Retención</small></span><p>Todavía tiene pocas reproducciones para armar la curva.</p></div>;
  const last=CURVE_SECONDS[retention.curve.length-1];
  const line=retention.curve.map((point,index)=>`${index?'L':'M'}${(CURVE_SECONDS[index]/last*200).toFixed(1)} ${(1+(1-point/100)*36).toFixed(1)}`).join('');
  return <button type="button" className="p-vrBox" onClick={onOpen}>
    <span><small>Retención</small><b>Ver detalle</b></span>
    <svg viewBox="0 0 200 38" preserveAspectRatio="none" aria-hidden="true"><path className="p-vrArea" d={`${line}L200 37L0 37Z`}/><path className="p-vrLine" d={line} vectorEffect="non-scaling-stroke"/></svg>
    <p>{readRetention(retention.curve,average?.curve??null,context).summary}</p>
  </button>;
}

// La curva completa, segundo por segundo, contra el promedio de los otros videos del período.
export function RetentionDetail({retention,others,context}:{retention:VideoRetention&{curve:number[]};others:VideoRetention[];context:RetentionContext}) {
  const average=useMemo(()=>averageRetention(others),[others]);
  const box=useRef<HTMLDivElement>(null);
  const [width,setWidth]=useState(620);
  const [active,setActive]=useState<number|null>(null);
  const titleId=useId();
  useEffect(()=>{
    const node=box.current;if(!node)return;
    const observer=new ResizeObserver(([entry])=>setWidth(Math.max(260,Math.round(entry.contentRect.width))));
    observer.observe(node);
    return ()=>observer.disconnect();
  },[]);

  const {curve}=retention,usual=average?.curve??null;
  const reading=readRetention(curve,usual,context);
  const several=Boolean(context.severalVideos);
  const last=CURVE_SECONDS[curve.length-1];
  const compare=usual?usual.slice(0,curve.length):null;
  const height=width<480?220:250,left=40,right=16,top=14,bottom=28;
  const x=(second:number)=>left+second/last*(width-left-right),y=(value:number)=>top+(1-value/100)*(height-top-bottom);
  const path=(points:number[])=>points.map((point,index)=>`${index?'L':'M'}${x(CURVE_SECONDS[index]).toFixed(1)} ${y(point).toFixed(1)}`).join('');
  // Sin encimar las marcas: cada una deja lugar para la anterior.
  const ticks:number[]=[];
  for(const second of [0,3,5,10,15,20,30,40,50,60])if(second<=last&&(!ticks.length||x(second)-x(ticks[ticks.length-1])>=30))ticks.push(second);
  const move=(event:PointerEvent<HTMLDivElement>)=>{
    const second=(event.clientX-event.currentTarget.getBoundingClientRect().left-left)/(width-left-right)*last;
    let near=0;
    for(let index=1;index<curve.length;index++)if(Math.abs(CURVE_SECONDS[index]-second)<Math.abs(CURVE_SECONDS[near]-second))near=index;
    setActive(near);
  };
  const index=active!==null&&active<curve.length?active:null;
  const tiles:Array<[string,string,string|null]>=[
    ['Siguen a los 3 segundos',percent(curve[3]),usual&&usual.length>3?percent(usual[3]):null],
    ...(curve.length>15?[['Siguen a los 15 segundos',percent(curve[15]),usual&&usual.length>15?percent(usual[15]):null] as [string,string,string|null]]:[]),
    ['Tiempo promedio',seconds(retention.averageSeconds),average&&average.averageSeconds!==null?seconds(average.averageSeconds):null],
  ];

  return <section className="p-vrDetail" aria-labelledby={titleId}>
    {several&&<p className="p-vrMix">Este anuncio tiene varios videos cargados. Meta los suma, así que esta curva es la de todos juntos y no la de un solo video.</p>}
    <div className="p-vrTiles">{tiles.map(([label,value,other])=><div key={label}><small>{label}</small><b className="p-mono">{value}</b>{other&&<span>{`Tus otros videos: ${other}`}</span>}</div>)}</div>
    <div className="p-vrHead"><h4 id={titleId}>De cada 100 que lo empezaron, cuántos seguían mirando</h4>{compare&&<div className="p-vrLegend"><span><i/>{several?'Este anuncio':'Este video'}</span><span><i className="p-vrUsual"/>Promedio de tus otros videos</span></div>}</div>
    <div className="p-vrChart" ref={box} onPointerMove={move} onPointerDown={move} onPointerLeave={()=>setActive(null)}>
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={reading.summary}>
        {[0,25,50,75,100].map(value=><g key={value}><line className="p-vrGrid" x1={left} x2={width-right} y1={y(value)} y2={y(value)}/><text x={left-8} y={y(value)+4} textAnchor="end">{value} %</text></g>)}
        {reading.drops.map((drop,order)=><g key={drop.kind}><rect className="p-vrBand" x={x(drop.from)} y={top} width={x(drop.to)-x(drop.from)} height={height-top-bottom}/><text className="p-vrMark" x={(x(drop.from)+x(drop.to))/2} y={top+14} textAnchor="middle">{order+1}</text></g>)}
        {ticks.map(second=><text key={second} x={x(second)} y={height-8} textAnchor="middle">{second} s</text>)}
        <path className="p-vrArea" d={`${path(curve)}L${x(last)} ${y(0)}L${x(0)} ${y(0)}Z`}/>
        {compare&&<path className="p-vrUsualLine" d={path(compare)}/>}
        <path className="p-vrLine" d={path(curve)}/>
        {index!==null&&<><line className="p-vrCursor" x1={x(CURVE_SECONDS[index])} x2={x(CURVE_SECONDS[index])} y1={top} y2={height-bottom}/>{compare&&compare.length>index&&<circle className="p-vrDot p-vrUsualDot" cx={x(CURVE_SECONDS[index])} cy={y(compare[index])} r="4.5"/>}<circle className="p-vrDot" cx={x(CURVE_SECONDS[index])} cy={y(curve[index])} r="5"/></>}
      </svg>
      {index!==null&&<div className="p-vrTip" style={{left:Math.min(width-84,Math.max(84,x(CURVE_SECONDS[index]))),top:y(Math.max(curve[index],compare?.[index]??0))}}><b>{secondLabel(index)}</b><span>{`${several?'Este anuncio':'Este video'}: ${percent(curve[index])}`}</span>{compare&&compare.length>index&&<span>{`Tus otros videos: ${percent(compare[index])}`}</span>}</div>}
    </div>
    {reading.drops.length>0?<ol className="p-vrNotes">{reading.drops.map((drop,order)=><li key={drop.kind}><i aria-hidden="true">{order+1}</i><div><b>{drop.title}</b><span>{drop.detail}</span></div></li>)}</ol>
      :<p className="p-vrOk">{several?'Como la curva junta varios videos, no marcamos en qué segundo se va la gente.':usual?'No vemos caídas fuera de lo común en este video.':'Cuando tengas más videos con reproducciones, vas a ver acá la comparación con ellos.'}</p>}
    <p className="p-sub p-vrFoot">Datos de Meta: segundo por segundo hasta los 15 y después por tramos. El hook rate de la tarjeta se mide distinto: cuenta a todos los que se cruzaron con el anuncio, no solo a los que lo empezaron.</p>
  </section>;
}
