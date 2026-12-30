'use client';

import { useState } from 'react';
import { DAILY_QUESTIONS } from '../../lib/assistant-limits';
import { planLosses } from '../../lib/plan-billing';
import { planQuote, type RentiaPlan } from '../../lib/plans';
import { count, pesos, rateDay, usd, type OfficialRate } from './plan-shared';

// Cuánta gente y cuántas ventas por mes hay hoy, para avisar si no entran en el plan que mira. null: no se sabe.
export type PlanUse={people:number|null;usualSales:number|null};
const historyText=(plan:RentiaPlan)=>plan.historyMonths===null?'Todo':`${plan.historyMonths} meses`;
const peopleText=(plan:RentiaPlan)=>plan.users===null?'A medida':count(plan.users);
const salesText=(plan:RentiaPlan)=>plan.orders===null?'Más de 10.000':count(plan.orders);

export type PlanAction={label:string;disabled:boolean;href?:string};
export function PlanCards({plans,annual,onAnnual,rate,shopify,currentId,recommendedId,use,action,onChoose,enterpriseAsked}:{plans:RentiaPlan[];annual:boolean;onAnnual:(annual:boolean)=>void;rate:OfficialRate|null;shopify:boolean;currentId:string|null;recommendedId:string|null;use:PlanUse;action:(plan:RentiaPlan)=>PlanAction;onChoose:(plan:RentiaPlan)=>void;enterpriseAsked:string|null}) {
  const day=rate?rateDay(rate.updatedAt):null;
  // En el celular, primero los que importan: el suyo, el que le conviene y el que sigue. El resto, con un toque.
  const [all,setAll]=useState(false),mineAt=plans.findIndex(plan=>plan.id===currentId);
  const first=new Set([currentId,recommendedId,plans[mineAt+1]?.id]);
  return <section className="p-card p-pl-plans" id="p-pl-plans">
    <header><div><h2>Planes</h2><p><span>Todos tienen todas las secciones y todas las conexiones: Tiendanube, Shopify, Mercado Libre, Mercado Pago, Meta, Google y TikTok.</span></p></div>
      <div className="p-seg" role="group" aria-label="Cada cuánto se paga"><button type="button" className={annual?'':'p-on'} aria-pressed={!annual} onClick={()=>onAnnual(false)}>Por mes</button><button type="button" className={annual?'p-on':''} aria-pressed={annual} onClick={()=>onAnnual(true)}>Por año</button></div></header>
    <p className={annual?'p-pl-gift is-on':'p-pl-gift'}>Si pagás por año, dos meses son gratis.</p>
    <ul className={`p-pl-cards ${plans.length===4?'is-four':''}`}>{plans.map(plan=>{
      const quote=planQuote(plan,annual),mine=plan.id===currentId,best=plan.id===recommendedId&&!mine,losses=planLosses(plan,plan,use),button=action(plan);
      return <li key={plan.id} className={`${mine?'is-mine':''} ${best?'is-best':''} ${all||first.has(plan.id)?'':'is-rest'}`}>
        <div className="p-pl-cardHead"><h3>{plan.name}</h3>{mine?<span className="p-chip p-g">Tu plan</span>:best?<span className="p-chip p-c">Recomendado</span>:null}</div>
        <div className="p-pl-cost">{quote.total===null?<b>A medida</b>:quote.total===0?<b>Sin costo</b>:<><b className="p-mono">{usd(quote.monthlyEquivalent!)}</b><small>por mes</small></>}
          {quote.total?<p>{annual&&<span>{`${usd(quote.total)} por año. Ahorrás ${usd(quote.savings)}.`}</span>}{rate&&<span>{annual?`Hoy son ${pesos(quote.total*rate.sell)} por año`:`Hoy son ${pesos(quote.total*rate.sell)}`}</span>}</p>:<p>{quote.total===0?<span>Para siempre, sin tarjeta</span>:<span>Lo armamos con vos</span>}</p>}</div>
        <dl>
          <div className={losses.sales?'is-short':''}><dt>Ventas por mes</dt><dd>{salesText(plan)}</dd></div>
          <div className={losses.people?'is-short':''}><dt>Personas</dt><dd>{peopleText(plan)}</dd></div>
          <div><dt>Historial</dt><dd>{historyText(plan)}</dd></div>
          <div><dt>Preguntas a Renti</dt><dd>{`${DAILY_QUESTIONS[plan.id]} por día`}</dd></div>
          <div><dt>Soporte</dt><dd>{plan.support}</dd></div>
        </dl>
        {!mine&&losses.sales?<p className="p-pl-short-note">{`Venís vendiendo hasta ${count(losses.sales.usual)} por mes.`}</p>:!mine&&losses.people?<p className="p-pl-short-note">{`Hoy son ${losses.people.now} personas.`}</p>:null}
        {plan.id==='enterprise'&&enterpriseAsked&&!mine?<p className="p-pl-asked">Recibimos tu pedido. Te escribimos por mail.</p>:button.href?<a className="p-btn p-primary" href={button.href}>{button.label}</a>:<button type="button" className={`p-btn ${best?'p-primary':''}`} disabled={button.disabled} onClick={()=>onChoose(plan)}>{button.label}</button>}
      </li>;})}</ul>
    {!all&&<button type="button" className="p-btn p-pl-more" onClick={()=>setAll(true)}>{`Ver los ${plans.length} planes`}</button>}
    <p className="p-pl-foot">{shopify?'Los precios son en dólares y se suman a tu factura de Shopify. Shopify puede agregarles impuestos.':<><span>Los precios son finales, con IVA incluido. Se cobran en pesos con el dólar oficial.</span>{rate&&<> <span>{day?`Hoy está a ${pesos(rate.sell)} (precio del ${day}).`:`Hoy está a ${pesos(rate.sell)}.`}</span></>}</>} <a href="/terminos" target="_blank" rel="noopener noreferrer">Ver las condiciones</a></p>
  </section>;
}

// Antes de confirmar un cambio (o una baja): qué tiene hoy y qué va a tener, y lo que no entra. Sin from (en la prueba),
// solo lo que va a tener.
export function PlanDiff({from,to,use}:{from:RentiaPlan|null;to:RentiaPlan;use:PlanUse}) {
  const losses=planLosses(from??to,to,use);
  const daily=(plan:RentiaPlan)=>plan.id==='free'?'No':'Sí';
  const lines:Array<[string,(plan:RentiaPlan)=>string]>=[['Ventas por mes',salesText],['Personas',peopleText],['Historial',historyText],['Preguntas a Renti',plan=>`${DAILY_QUESTIONS[plan.id]} por día`],['Aviso diario de Renti',daily],['Soporte',plan=>plan.support]];
  const rows=lines.map(([name,text])=>({name,before:from?text(from):null,after:text(to)})).filter(row=>row.before!==row.after);
  const notes=[
    losses.people&&(losses.people.fit===1?`Hoy son ${losses.people.now} personas y en este plan entra 1. No se saca a nadie, pero no vas a poder sumar gente.`:`Hoy son ${losses.people.now} personas y en este plan entran ${losses.people.fit}. No se saca a nadie, pero no vas a poder sumar gente.`),
    losses.sales&&`Venís vendiendo hasta ${count(losses.sales.usual)} por mes y en este plan entran ${count(losses.sales.fit)}. Las que se pasen quedan guardadas aparte hasta que subas de plan.`,
    losses.history!==null&&`Vas a ver los últimos ${losses.history} meses. Lo anterior no se borra: vuelve si subís de plan.`,
  ].filter((note):note is string=>Boolean(note));
  if(!rows.length)return null;
  return <div className="p-pl-diff"><b>{from?'Qué cambia':'Qué vas a tener'}</b>
    <table><thead><tr><th scope="col"><span className="p-pl-hide">Qué</span></th>{from&&<th scope="col">{from.name}</th>}<th scope="col">{to.name}</th></tr></thead><tbody>{rows.map(({name,before,after})=><tr key={name}><th scope="row">{name}</th>{from&&<td>{before}</td>}<td><b>{after}</b></td></tr>)}</tbody></table>
    {notes.length>0&&<ul>{notes.map(note=><li key={note}>{note}</li>)}</ul>}
  </div>;
}
