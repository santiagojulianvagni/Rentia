'use client';

import type { CSSProperties } from 'react';
import type { RentiaPlan } from '../../lib/plans';
import { monthLabel, planMonths, type MonthSales, type recommendedForUsage } from '../../lib/plan-usage';
import { count } from './plan-shared';

type Advice=ReturnType<typeof recommendedForUsage<RentiaPlan>>;

// Ventas de los últimos doce meses contra el tope del plan, y qué plan conviene mirando esos meses.
export function PlanMonths({months,limit,projected,advice,current,onSee}:{months:MonthSales[];limit:number|null;projected:number|null;advice:Advice|null;current:RentiaPlan;onSee?:()=>void}) {
  const rows=planMonths(months),totals=rows.map(row=>row.sales+row.skipped),last=rows.length-1;
  const most=Math.max(...totals,projected??0,1);
  // El tope se dibuja solo si entra en el gráfico: con 28 ventas y un tope de 1.000 las barras no se verían.
  const line=limit!==null&&limit<=most*2.5,top=line?Math.max(most,limit*1.05):most;
  if(totals.every(value=>value===0))return null;
  return <section className="p-card p-pl-months">
    <header><div><h2>Ventas por mes</h2><p>Las que cuentan para el plan.</p></div>{limit!==null&&<span className={line?'p-pl-cap is-line':'p-pl-cap'}>Tu tope: {count(limit)}</span>}</header>
    <div className="p-pl-chart" style={{'--n':rows.length} as CSSProperties}>
      {line&&<i className="p-pl-line" style={{'--at':limit!/top} as CSSProperties} aria-hidden="true"/>}
      <ol>{rows.map((row,index)=>{const total=totals[index],ahead=index===last&&projected!==null&&projected>total?projected:0;return <li key={row.month} className={`${limit!==null&&total>limit?'is-over':''} ${index===last?'is-now':''}`}>
        <span className="p-pl-bars">{ahead>0&&<i className="is-ahead" style={{'--h':ahead/top} as CSSProperties} aria-hidden="true"/>}<i style={{'--h':total/top} as CSSProperties} aria-hidden="true"/><b className="p-mono" style={{'--h':Math.max(total,ahead)/top} as CSSProperties}>{count(total)}</b></span>
        <small><span className="p-pl-full">{monthLabel(row.month)}</span><span className="p-pl-short" aria-hidden="true">{monthLabel(row.month).slice(0,3)}</span></small>
      </li>;})}</ol>
    </div>
    {projected!==null&&projected>totals[last]&&<p className="p-pl-key"><i aria-hidden="true"/>Cómo cerraría este mes a este ritmo</p>}
    {advice&&<PlanAdvice advice={advice} current={current} onSee={onSee}/>}
  </section>;
}

function PlanAdvice({advice,current,onSee}:{advice:Advice;current:RentiaPlan;onSee?:()=>void}) {
  const {plan,low,high,finished,peak}=advice,fits=plan.orders===null||advice.need<=plan.orders;
  if(!advice.need||!finished&&!advice.known)return <p className="p-pl-advice">Todavía hay pocas ventas para recomendarte un plan. Volvé en unos días.</p>;
  const same=plan.id===current.id,bigger=(plan.orders??Infinity)>(current.orders??Infinity);
  return <div className="p-pl-advice"><p>
    <span>{finished>1&&low!==high?`En los últimos ${finished} meses vendiste entre ${count(low!)} y ${count(high!)} por mes.`:finished?`El mes pasado vendiste ${count(high!)}.`:`Este mes cerrarías con unas ${count(advice.projected)}.`}</span>{' '}
    {same?<span>{fits?'Tu plan te alcanza.':'Ya tenés el plan más grande.'}</span>:<><span>{bigger?'Te conviene':'También te alcanzaría'}</span> <b>{plan.name}</b>{plan.orders!==null&&<span>{`: entran hasta ${count(plan.orders)} por mes.`}</span>}</>}
    {peak&&<> <span>Tu mejor mes fue</span> <b>{monthLabel(peak.month)}</b><span>{`, con ${count(peak.sales)}: ese mes no hubieran entrado todas.`}</span></>}
  </p>{!same&&onSee&&<button type="button" className="p-btn p-small" onClick={onSee}>Ver los planes</button>}</div>;
}
