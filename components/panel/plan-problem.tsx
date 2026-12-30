'use client';

import { GRACE_TEXT_DAYS } from '../../lib/plan-billing';
import { longDay } from './plan-shared';

// No se pudo cobrar: qué hacer, paso a paso, y hasta cuándo hay tiempo.
export function PlanProblem({shopify,since,canManage,checking,onCheck}:{shopify:boolean;since:string|null;canManage:boolean;checking:boolean;onCheck:()=>void}) {
  const until=since?longDay(new Date(Date.parse(since)+GRACE_TEXT_DAYS*86400000).toISOString()):null;
  const steps=shopify?['Entrá a tu tienda de Shopify, en Configuración, Facturación.','Cambiá la tarjeta o pagá la factura pendiente.','Volvé acá y tocá «Ya lo arreglé».']:['Entrá a Mercado Pago con la cuenta con la que pagás Rentia.','En Suscripciones, abrí Rentia y cambiá la tarjeta, o fijate que tenga saldo.','Volvé acá y tocá «Ya lo arreglé».'];
  return <section className="p-card p-pl-problem" role="alert">
    <header><div><h2>No pudimos cobrar tu plan</h2><p>{until?<><span>Tenés tiempo hasta el</span> <b>{until}</b>. <span>Si para ese día no se puede cobrar, pasás a Gratis. No perdés nada de lo cargado.</span></>:'Seguís con todo unos días más. Si no se puede cobrar, pasás a Gratis, sin perder nada.'}</p></div></header>
    <ol>{steps.map((step,index)=><li key={step}><i>{index+1}</i><span>{step}</span></li>)}</ol>
    <div className="p-actions">{!shopify&&<a className="p-btn p-primary" href="https://www.mercadopago.com.ar/subscriptions" target="_blank" rel="noopener noreferrer">Abrir Mercado Pago</a>}{canManage&&<button type="button" className="p-btn" disabled={checking} onClick={onCheck}>{checking?'Revisando…':'Ya lo arreglé'}</button>}</div>
  </section>;
}
