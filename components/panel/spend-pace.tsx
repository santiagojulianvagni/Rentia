'use client';

import { useState } from 'react';
import type { PacingNote } from '../../lib/ad-pacing';

// Ritmo de gasto de una plataforma publicitaria: hoy, ayer, promedio por día contra el presupuesto
// asignado y el mes, un gráfico de gasto por día con la línea del presupuesto y avisos cortos.
// Lo usan Meta Ads y Product Ads. Siempre muestra las últimas semanas, no el período elegido.
export type SpendPaceData={today:number;yesterday:number;average:number;recentDays:number;recentAverage:number;days:number;vsAverage:number|null;activeBudget:number;budgetUse:number|null;monthToDate:number;projection:number|null;todayDate:string;activeCampaigns:number;series:Array<{date:string;spend:number}>};

const W=800,H=170,TOP=18,BOTTOM=22;
const dayLabel=(date:string)=>new Date(`${date}T12:00:00`).toLocaleDateString('es-AR',{day:'numeric',month:'short'});

export default function SpendPace({pace,notes,money,currency,platform,todayAvailable=true}:{pace:SpendPaceData;notes:PacingNote[];money:(value:number,currency?:string)=>string;currency:string;platform:string;todayAvailable?:boolean}) {
  const [hover,setHover]=useState<number|null>(null);
  if (!pace.days&&!pace.today) return null;
  const pct=(value:number)=>`${value>0?'+':''}${Math.round(value*100)}%`;
  const month=new Date(`${pace.todayDate}T12:00:00`).toLocaleDateString('es-AR',{month:'long'});
  const cards:Array<[string,string,string,string?]>=[
    ['Hoy',todayAvailable?money(pace.today,currency):'—',todayAvailable?`En curso: ${platform} lo actualiza durante el día`:`${platform} informa cada día recién al siguiente`],
    ['Ayer',money(pace.yesterday,currency),pace.vsAverage===null?'Sin promedio todavía':`${pct(pace.vsAverage)} contra tu promedio`,pace.vsAverage!==null&&Math.abs(pace.vsAverage)>=0.25?'p-tone-a':''],
    ['Promedio por día',money(pace.average,currency),pace.activeBudget?`Últimos ${pace.recentDays} días, campañas activas: ${pace.budgetUse===null?'—':`${Math.round(pace.budgetUse*100)}%`} de ${money(pace.activeBudget,currency)} / día`:`Últimos ${pace.days} días · sin presupuesto diario activo`],
    [`Gastado en ${month}`,money(pace.monthToDate,currency),pace.projection===null?'Sin datos para proyectar':`Al ritmo de los últimos ${pace.recentDays} días, cerrás el mes en ${money(pace.projection,currency)}`],
  ];
  // Gráfico: una barra por día; la de hoy, más clara porque el día no terminó (o fuera si no hay dato).
  const series=todayAvailable?pace.series:pace.series.filter(point=>point.date<pace.todayDate);
  const max=Math.max(1,pace.activeBudget*1.15,...series.map(point=>point.spend));
  const slot=W/Math.max(1,series.length),bar=Math.max(2,slot-2);
  const y=(value:number)=>TOP+(H-TOP-BOTTOM)*(1-value/max);
  const budgetY=pace.activeBudget?y(pace.activeBudget):null;
  const point=hover===null?null:series[hover];
  const labels=series.length?[0,Math.floor((series.length-1)/2),series.length-1]:[];
  return <div className="p-card p-reveal p-pace" style={{marginBottom:16}}>
    <div className="p-cardHead"><div><span className="p-eyebrowS">RITMO DE GASTO</span><h3 style={{margin:'4px 0 0'}}>Cuánto están gastando tus anuncios</h3><span className="p-sub">Últimos {pace.days} días completos · {pace.activeCampaigns} campaña{pace.activeCampaigns===1?'':'s'} activa{pace.activeCampaigns===1?'':'s'} · no cambia con el período elegido</span></div></div>
    <div className="p-grid p-g4 p-paceCards">{cards.map(([label,value,detail,tone])=><div className={`p-kpi ${tone||''}`} key={label}><small>{label}</small><b className="p-mono">{value}</b><span className="p-sub">{detail}</span></div>)}</div>
    {series.length>1&&<div className="p-paceChart" onMouseLeave={()=>setHover(null)}>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={`Gasto por día de los últimos ${series.length} días${pace.activeBudget?`, con el presupuesto diario de ${money(pace.activeBudget,currency)}`:''}`}>
        {series.map((entry,index)=>{const top=y(entry.spend),height=Math.max(0,H-BOTTOM-top);const isToday=entry.date===pace.todayDate;return <g key={entry.date}>
          {height>0&&<path d={`M${index*slot+1},${H-BOTTOM} V${top+Math.min(4,height)} q0,-${Math.min(4,height)} ${Math.min(4,bar/2)},-${Math.min(4,height)} H${index*slot+1+bar-Math.min(4,bar/2)} q${Math.min(4,bar/2)},0 ${Math.min(4,bar/2)},${Math.min(4,height)} V${H-BOTTOM} Z`} className={`p-paceBar${isToday?' p-today':''}${hover===index?' p-on':''}`}/>}
          <rect x={index*slot} y={0} width={slot} height={H} fill="transparent" onMouseEnter={()=>setHover(index)} onFocus={()=>setHover(index)} tabIndex={-1}/>
        </g>;})}
        <line x1={0} x2={W} y1={H-BOTTOM} y2={H-BOTTOM} className="p-paceAxis"/>
        {budgetY!==null&&<line x1={0} x2={W} y1={budgetY} y2={budgetY} className="p-paceBudget"/>}
      </svg>
      {budgetY!==null&&<span className="p-paceBudgetLabel" style={{top:`${budgetY/H*100}%`}}>Presupuesto {money(pace.activeBudget,currency)} / día</span>}
      <div className="p-paceAxisLabels">{labels.map(index=><span key={index} style={{left:`${(index+0.5)/series.length*100}%`}}>{series[index].date===pace.todayDate?'hoy':dayLabel(series[index].date)}</span>)}</div>
      {point&&hover!==null&&<div className="p-paceTip" style={{left:`${Math.min(88,Math.max(12,(hover+0.5)/series.length*100))}%`}}><small>{point.date===pace.todayDate?'Hoy (en curso)':dayLabel(point.date)}</small><b className="p-mono">{money(point.spend,currency)}</b>{pace.activeBudget>0&&<small>{Math.round(point.spend/pace.activeBudget*100)}% del presupuesto actual</small>}</div>}
    </div>}
    {!!notes.length&&<ul className="p-paceNotes">{notes.map(note=><li key={`${note.campaign||''}${note.text}`} className={`p-${note.tone}`}>{note.campaign?<><b>{note.campaign}</b> {note.text}</>:note.text}</li>)}</ul>}
    {series.length>1&&<details className="p-paceTable"><summary>Ver el gasto día por día</summary><table><thead><tr><th>Día</th><th className="p-r">Gasto</th></tr></thead><tbody>{[...series].reverse().map(entry=><tr key={entry.date}><td>{entry.date===pace.todayDate?'Hoy (en curso)':dayLabel(entry.date)}</td><td className="p-r p-mono">{money(entry.spend,currency)}</td></tr>)}</tbody></table></details>}
  </div>;
}
