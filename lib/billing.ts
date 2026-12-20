import { getPlan } from './plans';
import { argentinaMonth } from './local-date';

export type BillingSubscription={plan_id:string;status:string;trial_ends_at:string};

// El límite de órdenes solo se aplica cuando el cobro está conectado. Mientras nadie
// pueda pagar, ninguna tienda queda limitada.
export function billingEnforced(env:Record<string,string|undefined>=process.env) {
  return env.RENTIA_BILLING_ENFORCED==='1';
}

// Órdenes por mes calendario que se importan. null = sin límite.
export function monthlyOrderLimit(subscription:BillingSubscription|null,now=Date.now()):number|null {
  if(!subscription)return getPlan('free').orders;
  if(subscription.status==='trialing'&&new Date(subscription.trial_ends_at).getTime()>now)return null;
  const plan=getPlan(['active','past_due'].includes(subscription.status)?subscription.plan_id:'free');
  return plan.orders;
}

// Qué órdenes cuentan para el tope del mes: las del mes calendario (hora argentina), sin las ventas
// directas cargadas a mano, sin canceladas ni anuladas y sin las reembolsadas. Es la misma regla para
// la barra de "Plan" y para el tope que frena la importación. alias: prefijo de la tabla ("o." o "").
export const QUOTA_ORDER_SQL=(alias='')=>`left(${alias}provider,8)<>'directa_' AND lower(${alias}status) NOT IN ('cancelled','canceled','voided') AND lower(${alias}payment_status) NOT IN ('refunded','voided')`;

export function monthKey(value:string|null|undefined) {
  // Mes en hora argentina, igual que el conteo de órdenes del mes en la base.
  return typeof value==='string'&&/^\d{4}-\d{2}/.test(value)?argentinaMonth(value):argentinaMonth(new Date().toISOString());
}
