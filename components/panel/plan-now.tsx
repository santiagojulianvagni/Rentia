'use client';

import { GRACE_TEXT_DAYS, nextCharge } from '../../lib/plan-billing';
import { getPlan } from '../../lib/plans';
import { planUsage, type MonthSales } from '../../lib/plan-usage';
import type { SubscriptionData } from '../../app/panel/shared';
import { PgTip } from './ad-breakeven';
import { amountText, count, longDay, usd } from './plan-shared';

const FREE=getPlan('free');

// Arriba de todo: qué plan tiene, cuánto paga y cuándo es el próximo cobro.
export function PlanNow({data,payer,onChange,onCancel,onUndo,undoing}:{data:SubscriptionData;payer:string;onChange:()=>void;onCancel:()=>void;onUndo:()=>void;undoing:boolean}) {
  const {subscription:sub,currentPlan:plan}=data;
  const trial=sub.status==='trialing',paid=['active','past_due'].includes(sub.status)&&!sub.complimentary&&sub.planId!=='free';
  const charge=nextCharge(sub),next=data.plans.find(item=>item.id===sub.scheduledPlanId),shopify=data.billingProvider==='shopify';
  const price=sub.complimentary?'Sin cargo':trial?'Prueba gratis':plan.monthlyPrice===null?'Precio a medida':plan.monthlyPrice===0?'Sin costo':sub.billingCycle==='annual'?`${usd(plan.monthlyPrice*10)} por año`:`${usd(plan.monthlyPrice)} por mes`;
  const [state,tone]=sub.complimentary?['Regalado','p-g']:trial?['Prueba','p-c']:sub.status==='past_due'?['Pago pendiente','p-r']:paid&&next?['Cambio pedido','p-a']:paid&&sub.cancelAtPeriodEnd?['Baja pedida','p-a']:paid?['Activo','p-g']:['Activo','p-n'];
  const until=sub.currentPeriodEnd?longDay(sub.currentPeriodEnd):null;
  const pending=!paid&&!trial&&!sub.complimentary&&sub.requestedPlanId&&sub.requestedPlanId!=='enterprise'?data.plans.find(item=>item.id===sub.requestedPlanId):null;
  const undo=Boolean(next);
  return <section className="p-card p-pl-now">
    <header><div><h2>Tu plan</h2></div><span className={`p-chip ${tone}`}>{state}</span></header>
    <b className="p-pl-name">{trial?'Prueba completa':plan.name}</b>
    <p className="p-pl-price">{price}</p>
    <dl>
      {sub.complimentary&&<div><dt>Qué incluye</dt><dd>Todas las funciones, sin vencimiento<small>Es un regalo de Rentia: no se te cobra nada.</small></dd></div>}
      {trial&&<div><dt>Tu prueba termina</dt><dd>{longDay(sub.trialEndsAt)}<small>{sub.trialDaysRemaining===1?'Queda 1 día.':`Quedan ${sub.trialDaysRemaining} días.`} <span>{`Si no elegís un plan, pasás a Gratis: hasta ${FREE.orders} ventas por mes y ${FREE.historyMonths} meses de historial. No perdés nada de lo cargado.`}</span></small></dd></div>}
      {charge&&<div><dt>Próximo cobro</dt><dd>{longDay(charge.date)}{charge.amount?<><b className="p-mono">{amountText(charge.amount,shopify?'USD':'ARS')}</b><small>{shopify?'Se suma a tu factura de Shopify. Shopify puede agregarle impuestos.':'Es el precio con el dólar oficial de hoy. Puede cambiar un poco hasta ese día.'}</small></>:null}</dd></div>}
      {paid&&next&&<div><dt>Pasás a</dt><dd>{next.name}<small>{until?<><span>{until}</span>. <span>Hasta ese día seguís con el plan de ahora.</span></>:'Cuando termine lo que ya pagaste. Hasta ese día seguís con el plan de ahora.'}</small></dd></div>}
      {paid&&sub.status==='active'&&sub.cancelAtPeriodEnd&&!next&&<div><dt>Lo tenés hasta</dt><dd>{until??'El final de lo que ya pagaste'}<small>Después pasás a Gratis. No se te va a cobrar más.</small></dd></div>}
      {sub.status==='past_due'&&sub.pastDueSince&&<div><dt>Lo tenés hasta</dt><dd>{longDay(new Date(Date.parse(sub.pastDueSince)+GRACE_TEXT_DAYS*86400000).toISOString())}<small>Si para ese día no se puede cobrar, pasás a Gratis. No perdés nada de lo cargado.</small></dd></div>}
      {paid&&<div><dt>Se paga con</dt><dd>{payer}</dd></div>}
      {!paid&&!trial&&!sub.complimentary&&<div><dt>Qué incluye</dt><dd>Hasta {count(plan.orders??0)} ventas por mes<small>No vence y no pide tarjeta.</small></dd></div>}
      {pending&&<div><dt>Elegiste</dt><dd>{pending.name}<small>{data.checkoutEnabled?'Todavía no vimos el pago. Si ya pagaste, se activa solo en unos minutos: no pagues de nuevo.':'Todavía no se te cobró nada.'}</small></dd></div>}
    </dl>
    {data.canManage&&!sub.complimentary&&<div className="p-actions">
      <button type="button" className={`p-btn ${sub.status==='past_due'?'':'p-primary'}`} onClick={onChange}>{paid?'Cambiar de plan':'Ver los planes'}</button>
      {undo&&<button type="button" className="p-btn" disabled={undoing} onClick={onUndo}>{undoing?'Deshaciendo…':'Deshacer el cambio'}</button>}
      {/* Un anual con el débito ya cancelado (sin baja pedida) todavía puede darse de baja con devolución. */}
      {paid&&(!sub.cancelAtPeriodEnd||Boolean(data.annualRefund))&&<button type="button" className="p-btn p-ghost" onClick={onCancel}>{sub.cancelAtPeriodEnd?'Dar de baja con devolución':'Dar de baja'}</button>}
      {pending&&<button type="button" className="p-btn p-ghost" onClick={onCancel}>Quitar lo que elegí</button>}
    </div>}
    {data.canManage&&paid&&data.withdrawal==='available'&&<p className="p-pl-foot">Si contrataste hace 10 días o menos, podés pedir que te devolvamos todo. <a href="/arrepentimiento" target="_blank" rel="noopener noreferrer">Pedir la devolución</a></p>}
    {data.canManage&&data.withdrawal==='requested'&&<p className="p-pl-foot">Recibimos tu pedido de devolución. Te avisamos por mail cuando esté resuelto.</p>}
  </section>;
}

// La misma cuenta que usa el tope del plan: ventas del mes, sin canceladas ni devueltas.
export function PlanMeter({data,months}:{data:SubscriptionData;months:MonthSales[]}) {
  const usage=planUsage(data.quota?.used??0,data.quota?data.quota.limit:data.usage.limit,undefined,months),{limit}=usage;
  const waiting=data.quota?.skippedTotal??0,trial=data.subscription.status==='trialing',over=usage.state==='over';
  return <section className="p-card p-pl-meter">
    <header><div><h2>Ventas de {usage.monthName}</h2></div><PgTip label={null} title="Qué ventas cuentan">Las que entraron este mes por tus canales. No cuentan las canceladas, las devueltas ni las que cargás a mano. El 1 de cada mes se empieza de cero.</PgTip></header>
    <p className="p-pl-used"><b className="p-mono">{count(usage.used)}</b>{limit!==null&&<span>de {count(limit)}</span>}</p>
    {limit===null?<p className="p-pl-say">{trial?'Durante la prueba no hay tope.':'Tu plan no tiene tope de ventas.'}</p>:<>
      <div className={`p-cd-meter p-cd-${usage.state}`} role="progressbar" aria-valuemin={0} aria-valuemax={limit} aria-valuenow={Math.min(usage.used,limit)} aria-label="Ventas del mes"><i style={{width:`${usage.percent}%`}}/></div>
      <div className="p-pl-between"><span>{usage.remaining===0?'No queda lugar este mes':usage.remaining===1?'Te queda 1 venta':`Te quedan ${count(usage.remaining!)} ventas`}</span><span>{usage.daysToReset===1?'Mañana empieza de cero':`Empieza de cero en ${usage.daysToReset} días`}</span></div>
      <p className={over||usage.state==='near'||usage.state==='projected_over'?'p-pl-say is-warn':'p-pl-say'}>{over?'Llegaste al tope. Las ventas nuevas quedan guardadas aparte y entran solas si pasás a un plan más grande.':usage.state==='projected_over'?`A este ritmo cerrás el mes con unas ${count(usage.projected)} ventas y te pasás del tope.`:usage.state==='near'?'Te queda poco lugar este mes.':usage.known?`A este ritmo cerrás el mes con unas ${count(usage.projected)} ventas. Te alcanza.`:'Recién empieza el mes: en unos días te decimos cómo venís.'}</p>
    </>}
    {waiting>0&&!over&&<p className="p-pl-say is-warn">{waiting===1?'Tenés 1 venta guardada aparte por el tope. Entra sola si pasás a un plan más grande.':`Tenés ${count(waiting)} ventas guardadas aparte por el tope. Entran solas si pasás a un plan más grande.`}</p>}
  </section>;
}
