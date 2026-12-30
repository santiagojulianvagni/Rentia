import type { CSSProperties } from 'react';
import { installmentsLabel } from '../../lib/payment-costs';
import { FEW_ORDERS, type FeeCause, type FeeStory, type InstallmentCost, type InstallmentPlan, type ProcessorComparison, type ProcessorRow } from '../../lib/payment-story';

// Medios de pago: los cuadros que cuentan el resultado en palabras. Las cuentas están en lib/payment-story.ts.
// Cada frase va entera en su propio párrafo: así se traduce bien.
type Money=(value:number)=>string;
const pf=new Intl.NumberFormat('es-AR',{minimumFractionDigits:1,maximumFractionDigits:1});
const pct=(value:number)=>`${pf.format(value*100)} %`;
const sales=(value:number)=>`${value.toLocaleString('es-AR')} ${value===1?'venta':'ventas'}`;

function causeText(cause:FeeCause) {
  if(cause.by==='rate')return cause.rateNow>cause.rateBefore
    ?`Lo que más influyó: ${cause.name} te cobró más caro, ${pct(cause.rateNow)} contra ${pct(cause.rateBefore)}.`
    :`Lo que más influyó: ${cause.name} te cobró más barato, ${pct(cause.rateNow)} contra ${pct(cause.rateBefore)}.`;
  return cause.shareNow>cause.shareBefore
    ?`Lo que más influyó: ${cause.name} pasó del ${pct(cause.shareBefore)} al ${pct(cause.shareNow)} de tus ventas, y te cuesta ${pct(cause.rateNow)}.`
    :`Lo que más influyó: ${cause.name} bajó del ${pct(cause.shareBefore)} al ${pct(cause.shareNow)} de tus ventas, y te cuesta ${pct(cause.rateNow)}.`;
}

export function FeeStoryCard({story,money}:{story:FeeStory;money:Money}) {
  const change=story.before===null?0:story.rate-story.before,same=Math.abs(change)<0.003;
  return <div className={`p-card p-mdp-story ${story.before===null||same||story.few?'':change>0?'p-mdp-storyUp':'p-mdp-storyDown'}`}>
    <span className="p-eyebrowS">LO QUE SE VA EN COMISIONES</span>
    <h3>{`De cada $ 100 que vendiste, $ ${pf.format(story.rate*100)} se fueron en comisiones`}</h3>
    <p className="p-mdp-storyKey">{story.orders===1?`Son ${money(story.fee)} en 1 venta.`:`Son ${money(story.fee)} en ${sales(story.orders)}.`}</p>
    {story.before!==null&&(story.few?<p>Todavía son pocas ventas para compararlas con el período anterior.</p>
      :<p>{same?`Es casi lo mismo que en el período anterior ($ ${pf.format(story.before*100)}).`:change>0?`En el período anterior eran $ ${pf.format(story.before*100)}: ahora te cuesta más cobrar.`:`En el período anterior eran $ ${pf.format(story.before*100)}: ahora te cuesta menos cobrar.`}</p>)}
    {story.cause&&<p>{causeText(story.cause)}</p>}
    {story.estimatedOrders>0&&<p className="p-mdp-storyNote">{story.estimatedOrders===1?`${money(story.estimatedFee)} es una estimación: falta que informen el cargo de 1 venta. Rentia lo vuelve a pedir solo.`:`${money(story.estimatedFee)} es una estimación: falta que informen el cargo de ${sales(story.estimatedOrders)}. Rentia lo vuelve a pedir solo.`}</p>}
  </div>;
}

function PlanRow({plan,most,money}:{plan:InstallmentPlan;most:number;money:Money}) {
  const processor=plan.channel==='mercadolibre'?'Mercado Libre':plan.processor;
  return <li className="p-mdp-plan">
    <div className="p-mdp-planTop"><b>{installmentsLabel(plan.installments)}{processor&&<span className="p-mdp-dim"> · {`por ${processor}`}</span>}</b>
      <b className="p-mdp-red">{`${money(plan.extra)} de más`}</b></div>
    <div className="p-mdp-planBar" aria-hidden="true"><i style={{width:`${most?Math.max(2,plan.extra/most*100):0}%`} as CSSProperties}/></div>
    <p>{`Te cobran ${pct(plan.rate)}; en 1 pago, ${pct(plan.baseRate)}.`}</p>
    {plan.priceUp!==null&&<p>{`Para que te quede lo mismo que en 1 pago, ese precio tendría que ser ${pct(plan.priceUp)} más alto.`}</p>}
    {plan.orders<FEW_ORDERS&&<p className="p-mdp-few">{plan.orders===1?'Es una sola venta: tomalo como una pista.':`Son solo ${sales(plan.orders)}: tomalo como una pista.`}</p>}
  </li>;
}

export function InstallmentCard({cost,money}:{cost:InstallmentCost;money:Money}) {
  const costly=cost.plans.filter(plan=>!plan.paidByBuyer),most=Math.max(0,...costly.map(plan=>plan.extra));
  const name=(plan:InstallmentPlan)=>plan.channel==='mercadolibre'?'Mercado Libre':plan.processor||'Los demás medios';
  const free=[...new Set(cost.plans.filter(plan=>plan.paidByBuyer).map(name))].filter(item=>!costly.some(plan=>name(plan)===item));
  return <div className="p-card p-reveal" style={{'--i':1} as CSSProperties}>
    <span className="p-eyebrowS">LO QUE TE CUESTAN LAS CUOTAS</span>
    {cost.plans.length>0&&(cost.extra>0?<><h3 className="p-mdp-cardTitle">{`Ofrecer cuotas te costó ${money(cost.extra)} más que cobrar en 1 pago`}</h3>
      <p className="p-sub">{cost.orders===1?`Es lo que te cobraron de más en 1 venta en cuotas por ${money(cost.sales)}.`:`Es lo que te cobraron de más en ${sales(cost.orders)} en cuotas por ${money(cost.sales)}.`}</p></>
      :<><h3 className="p-mdp-cardTitle">Las cuotas no te cuestan más que 1 pago</h3></>)}
    {costly.length>0&&<ul className="p-mdp-plans">{costly.map(plan=><PlanRow key={`${plan.channel}-${plan.processor}-${plan.installments}`} plan={plan} most={most} money={money}/>)}</ul>}
    {free.map(item=><p className="p-mdp-free" key={item}>{`En ${item} las cuotas te cuestan casi lo mismo que 1 pago: el interés no lo pagás vos.`}</p>)}
    {cost.extra>0&&<p className="p-mdp-tip">Antes de sacarlas, pensá cuántas de esas ventas igual se hubieran hecho en 1 pago. También podés pedir una compra mínima para ofrecerlas.</p>}
    {cost.withoutBase.map(name=><p className="p-sub" key={name}>{`En ${name} no hubo ventas con tarjeta en 1 pago para comparar: elegí un período más largo.`}</p>)}
  </div>;
}

function releaseText(processor:string,days:number|null) {
  if(days===null)return processor==='Pago Nube'?'Cargá en Envíos, impuestos y gastos en cuántos días te paga.':'No sabemos en cuántos días te da la plata.';
  return days<0.5?'Te da la plata en el momento.':Math.round(days)===1?'Te da la plata al día siguiente.':`Te da la plata en ${Math.round(days)} días.`;
}

// En cuotas, una diferencia así de grande es el costo de financiarlas.
const dear=(row:ProcessorRow)=>row.options[row.options.length-1].rate-row.options[0].rate>=0.03?row.options[row.options.length-1].processor:null;
export function ProcessorCard({comparison,payoutDays,money}:{comparison:ProcessorComparison;payoutDays:number|null;money:Money}) {
  const {best,rows}=comparison;
  return <div className="p-card p-reveal" style={{'--i':2} as CSSProperties}>
    <span className="p-eyebrowS">QUIÉN TE COBRA MENOS</span>
    <h3 className="p-mdp-cardTitle">{best?`${best} te cobra menos en 1 pago`:'La misma forma de pago, según quién la cobra'}</h3>
    {best&&comparison.saving>0&&<p className="p-sub">{`Con esas ventas cobradas por ${best}, habrías pagado ${money(comparison.saving)} menos de comisión.`}</p>}
    {rows.length>0&&<ul className="p-mdp-duels">{rows.map(row=><li key={row.key}>
      <span className="p-mdp-duelName">{row.label}</span>
      <div className="p-mdp-duel">{row.options.map(option=><div key={option.processor} className={option.processor===row.cheapest?'p-mdp-win':''}><small>{option.processor}</small><b>{pct(option.rate)}</b><span>{sales(option.orders)}</span></div>)}</div>
      {row.installments>1&&dear(row)&&<p>{`Con ${dear(row)} el interés de las cuotas lo pagás vos; con ${row.options[0].processor}, no.`}</p>}
      {row.few&&<p className="p-mdp-few">Hay pocas ventas para comparar: tomalo como una pista.</p>}
    </li>)}</ul>}
    {!rows.length&&<p className="p-sub">En este período no cobraste la misma forma de pago con los dos. Elegí un período más largo.</p>}
    <div className="p-mdp-release">{comparison.processors.map(item=><div key={item.processor}><b>{item.processor}</b><p>{releaseText(item.processor,item.processor==='Pago Nube'?payoutDays:item.releaseDays)}</p></div>)}</div>
    <p className="p-mdp-tip">Compará las dos cosas juntas: cobrar más rápido suele costar más comisión.</p>
  </div>;
}

