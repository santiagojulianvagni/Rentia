import { database } from './client';
import type { SubscriptionRecord } from './database';
import { addMonths } from '../lib/billing-changes';

// --- Bajadas de plan agendadas (Mercado Pago) ---
// La bajada se autoriza en Mercado Pago con primer cobro al final del período pagado. Hasta entonces
// sigue el plan actual (su débito ya se canceló para que no se renueve) y la bajada queda en scheduled_*.
// Una baja anterior queda sin efecto: con la bajada, el plan sigue después del vencimiento.
const selectSubscription=(userId:string)=>database().prepare('SELECT * FROM subscriptions WHERE user_id=?').bind(userId).first<SubscriptionRecord>();

export async function schedulePlanChange(userId:string,input:{subscriptionId:string;amount?:number|null}) {
  const now=new Date().toISOString();
  await database().prepare("UPDATE subscriptions SET scheduled_plan_id=pending_plan_id,scheduled_billing_cycle=COALESCE(pending_billing_cycle,billing_cycle),scheduled_subscription_id=pending_subscription_id,scheduled_amount=COALESCE(?,pending_amount),scheduled_at=?,provider_status=CASE WHEN provider_status IN ('authorized','paused') THEN 'cancelled' ELSE provider_status END,cancel_at_period_end=FALSE,canceled_at=NULL,canceled_by=NULL,pending_plan_id=NULL,pending_billing_cycle=NULL,pending_subscription_id=NULL,pending_amount=NULL,pending_starts_at=NULL,updated_at=? WHERE user_id=? AND pending_subscription_id=?")
    .bind(input.amount??null,now,now,userId,input.subscriptionId).run();
  return selectSubscription(userId);
}

export async function findSubscriptionByScheduled(subscriptionId:string) {
  return database().prepare("SELECT * FROM subscriptions WHERE provider='mercadopago' AND scheduled_subscription_id=?").bind(subscriptionId).first<SubscriptionRecord>();
}

export async function clearScheduledPlanChange(userId:string,subscriptionId?:string|null) {
  const now=new Date().toISOString();
  await database().prepare(`UPDATE subscriptions SET scheduled_plan_id=NULL,scheduled_billing_cycle=NULL,scheduled_subscription_id=NULL,scheduled_amount=NULL,scheduled_at=NULL,updated_at=? WHERE user_id=?${subscriptionId?' AND scheduled_subscription_id=?':''}`)
    .bind(...[now,userId,...(subscriptionId?[subscriptionId]:[])]).run();
}

// Terminó el período pagado: rige la bajada. El primer cobro del plan nuevo es en esa fecha; el
// vencimiento siguiente es un mes o un año después (el aviso del cobro lo corrige si difiere).
export async function applyScheduledPlanChange(userId:string,now=new Date()) {
  const row=await selectSubscription(userId);
  if(!row?.scheduled_subscription_id||!row.current_period_end||Date.parse(row.current_period_end)>now.getTime())return row;
  const cycle=row.scheduled_billing_cycle==='annual'?'annual':'monthly';
  const nextEnd=addMonths(row.current_period_end,cycle==='annual'?12:1).toISOString();
  await database().prepare("UPDATE subscriptions SET status='active',plan_id=scheduled_plan_id,billing_cycle=?,provider_subscription_id=scheduled_subscription_id,provider_amount=COALESCE(scheduled_amount,provider_amount),provider_status='authorized',checkout_plan_id=scheduled_plan_id,checkout_billing_cycle=?,checkout_subscription_id=scheduled_subscription_id,checkout_amount=scheduled_amount,checkout_list_amount=NULL,current_period_start=current_period_end,current_period_end=?,past_due_since=NULL,cancel_at_period_end=FALSE,canceled_at=NULL,canceled_by=NULL,requested_plan_id=NULL,scheduled_plan_id=NULL,scheduled_billing_cycle=NULL,scheduled_subscription_id=NULL,scheduled_amount=NULL,scheduled_at=NULL,updated_at=? WHERE user_id=? AND scheduled_subscription_id=?")
    .bind(cycle,cycle,nextEnd,now.toISOString(),userId,row.scheduled_subscription_id).run();
  return selectSubscription(userId);
}

export async function applyDueScheduledChanges(now=new Date()) {
  const rows=await database().prepare("SELECT user_id FROM subscriptions WHERE scheduled_subscription_id IS NOT NULL AND status IN ('active','past_due') AND current_period_end IS NOT NULL AND current_period_end<=?").bind(now.toISOString()).all<{user_id:string}>();
  for(const row of rows.results) await applyScheduledPlanChange(row.user_id,now);
  return rows.results.map(row=>row.user_id);
}

// Bajadas agendadas, para ajustar su monto en pesos con el precio del plan agendado (no el actual).
export async function scheduledToReprice() {
  const rows=await database().prepare("SELECT user_id,scheduled_plan_id,scheduled_billing_cycle,scheduled_subscription_id,scheduled_amount FROM subscriptions WHERE provider='mercadopago' AND scheduled_subscription_id IS NOT NULL").all<{user_id:string;scheduled_plan_id:string;scheduled_billing_cycle:string|null;scheduled_subscription_id:string;scheduled_amount:number|null}>();
  return rows.results;
}

export async function saveScheduledAmount(userId:string,amount:number) {
  await database().prepare('UPDATE subscriptions SET scheduled_amount=?,updated_at=? WHERE user_id=?').bind(amount,new Date().toISOString(),userId).run();
}

// Arrepentimiento resuelto: el plan termina ya y la cuenta pasa a Gratis (los datos se conservan).
export async function endSubscriptionNow(userId:string,actorId:string) {
  const now=new Date().toISOString();
  await database().prepare("UPDATE subscriptions SET plan_id='free',status='free',provider_status=CASE WHEN provider IN ('mercadopago','shopify') THEN 'cancelled' ELSE provider_status END,cancel_at_period_end=FALSE,canceled_at=?,canceled_by=?,current_period_end=?,past_due_since=NULL,requested_plan_id=NULL,pending_plan_id=NULL,pending_billing_cycle=NULL,pending_subscription_id=NULL,pending_amount=NULL,pending_starts_at=NULL,scheduled_plan_id=NULL,scheduled_billing_cycle=NULL,scheduled_subscription_id=NULL,scheduled_amount=NULL,scheduled_at=NULL,updated_at=? WHERE user_id=? AND (provider IS NULL OR provider<>'complimentary')")
    .bind(now,actorId,now,now,userId).run();
  return selectSubscription(userId);
}

// Cobros aprobados de los débitos indicados (el vigente, el agendado o el pendiente), del más nuevo al más viejo.
export type ApprovedPayment={id:string;preapprovalId:string;amount:number;currency:string;mpPaymentId:string|null;paidAt:string};
export async function approvedPaymentsOn(userId:string,preapprovalIds:string[]):Promise<ApprovedPayment[]> {
  if(!preapprovalIds.length)return [];
  const rows=await database().prepare(`SELECT provider_payment_id,preapproval_id,amount,currency,mp_payment_id,paid_at FROM subscription_payments WHERE user_id=? AND status='approved' AND preapproval_id IN (${preapprovalIds.map(()=>'?').join(',')}) ORDER BY paid_at DESC LIMIT 24`).bind(userId,...preapprovalIds).all<{provider_payment_id:string;preapproval_id:string;amount:number|string;currency:string;mp_payment_id:string|null;paid_at:string}>();
  return rows.results.map(row=>({id:row.provider_payment_id,preapprovalId:row.preapproval_id,amount:Number(row.amount),currency:row.currency||'ARS',mpPaymentId:row.mp_payment_id??null,paidAt:row.paid_at}));
}

// Cantidad de cobros aprobados de un débito (el primero de una subida lleva descuento).
export async function approvedPaymentCount(userId:string,preapprovalId:string) {
  const row=await database().prepare("SELECT COUNT(*) AS total FROM subscription_payments WHERE user_id=? AND preapproval_id=? AND status='approved'").bind(userId,preapprovalId).first<{total:number|string}>();
  return Number(row?.total||0);
}

// --- Devoluciones (con aprobación de un dueño de Rentia) ---
export type BillingRefund={id:number;user_id:string|null;provider:string;reason:string;subscription_id:string|null;mp_payment_id:string|null;withdrawal_id:number|null;paid_amount:number;refund_amount:number;currency:string;months_used:number|null;status:string;error:string|null;created_at:string;resolved_at:string|null;resolved_by:string|null};
const refundRow=(row:BillingRefund|null)=>row?{...row,id:Number(row.id),withdrawal_id:row.withdrawal_id===null?null:Number(row.withdrawal_id),paid_amount:Number(row.paid_amount),refund_amount:Number(row.refund_amount),months_used:row.months_used===null?null:Number(row.months_used)}:null;

// dedupeKey: una sola devolución por cobro y motivo. Si ya existe (dos pedidos al mismo tiempo), devuelve null.
export async function createBillingRefund(input:{userId:string|null;provider:'mercadopago'|'shopify';reason:'annual_cancel'|'withdrawal';subscriptionId:string|null;mpPaymentId:string|null;withdrawalId?:number|null;paidAmount:number;refundAmount:number;currency:string;monthsUsed?:number|null;status:'pending'|'manual';dedupeKey?:string|null}) {
  const row=await database().prepare('INSERT INTO billing_refunds (user_id,provider,reason,subscription_id,mp_payment_id,withdrawal_id,paid_amount,refund_amount,currency,months_used,status,created_at,dedupe_key) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT (dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING RETURNING *')
    .bind(input.userId,input.provider,input.reason,input.subscriptionId,input.mpPaymentId,input.withdrawalId??null,input.paidAmount,input.refundAmount,input.currency,input.monthsUsed??null,input.status,new Date().toISOString(),input.dedupeKey??null).first<BillingRefund>();
  return refundRow(row);
}

// ¿Ya hay una devolución (de cualquier motivo y estado) para este cobro o con esta clave?
export async function refundExists(input:{mpPaymentId?:string|null;dedupeKey?:string|null}) {
  const where=[...(input.mpPaymentId?['mp_payment_id=?']:[]),...(input.dedupeKey?['dedupe_key=?']:[])];
  if(!where.length)return false;
  return Boolean(await database().prepare(`SELECT 1 AS found FROM billing_refunds WHERE ${where.join(' OR ')} LIMIT 1`).bind(...[input.mpPaymentId,input.dedupeKey].filter(Boolean)).first());
}

// Lo ya devuelto de un cobro de Mercado Pago, o de una suscripción de Shopify (por Mercado Pago o a
// mano), para no devolver más de lo cobrado.
export async function refundedAmount(input:{mpPaymentId?:string|null;shopifySubscriptionId?:string|null}) {
  const [where,value]=input.mpPaymentId?['mp_payment_id=?',input.mpPaymentId]:input.shopifySubscriptionId?["provider='shopify' AND subscription_id=?",input.shopifySubscriptionId]:[null,null];
  if(!where)return 0;
  const row=await database().prepare(`SELECT COALESCE(SUM(refund_amount),0) AS total FROM billing_refunds WHERE ${where} AND status IN ('done','manual') AND resolved_at IS NOT NULL`).bind(value).first<{total:number|string}>();
  return Number(row?.total||0);
}

// El arrepentimiento devuelve el total: las devoluciones por baja anual del mismo cobro (Mercado Pago)
// o de la misma suscripción (Shopify) que siguen abiertas quedan anuladas, para no devolver dos veces.
export async function voidOpenAnnualRefunds(input:{userId:string;mpPaymentId:string|null;subscriptionId:string|null;actor:string}) {
  const now=new Date().toISOString();
  await database().prepare("UPDATE billing_refunds SET status='cancelled',error='Reemplazada por la devolución total del arrepentimiento.',resolved_at=?,resolved_by=? WHERE resolved_at IS NULL AND reason='annual_cancel' AND user_id=? AND ((mp_payment_id IS NOT NULL AND mp_payment_id=?) OR (provider='shopify' AND subscription_id=?))")
    .bind(now,input.actor,input.userId,input.mpPaymentId,input.subscriptionId).run();
}

export async function getBillingRefund(id:number) {
  return refundRow(await database().prepare('SELECT * FROM billing_refunds WHERE id=?').bind(id).first<BillingRefund>());
}

export async function listOpenBillingRefunds() {
  const rows=await database().prepare("SELECT r.*,a.email,a.store_name FROM billing_refunds r LEFT JOIN accounts a ON a.user_id=r.user_id WHERE r.resolved_at IS NULL ORDER BY r.created_at LIMIT 200").all<BillingRefund&{email:string|null;store_name:string|null}>();
  return rows.results.map(row=>({...refundRow(row)!,email:row.email??null,store_name:row.store_name??null}));
}

// Historial de la administración: devoluciones cerradas y pedidos de arrepentimiento que terminaron sin
// devolución (no había cobro para devolver, o se cerraron sin cambios), del más nuevo al más viejo.
export type RefundHistoryRow={key:string;reason:'annual_cancel'|'withdrawal';status:'done'|'manual'|'cancelled'|'no_refund'|'closed';code:string|null;store_name:string|null;email:string|null;provider:string|null;amount:number|null;currency:string|null;resolved_at:string;resolved_by:string|null};
export async function listRefundHistory(limit=100):Promise<RefundHistoryRow[]> {
  const [refunds,withdrawals]=await Promise.all([
    database().prepare('SELECT r.id,r.reason,r.status,r.provider,r.refund_amount,r.currency,r.resolved_at,r.resolved_by,a.email,a.store_name,w.code,w.email AS request_email,w.store AS request_store FROM billing_refunds r LEFT JOIN accounts a ON a.user_id=r.user_id LEFT JOIN withdrawal_requests w ON w.id=r.withdrawal_id WHERE r.resolved_at IS NOT NULL ORDER BY r.resolved_at DESC LIMIT ?').bind(limit).all<{id:number;reason:string;status:string;provider:string;refund_amount:number|string;currency:string;resolved_at:string;resolved_by:string|null;email:string|null;store_name:string|null;code:string|null;request_email:string|null;request_store:string|null}>(),
    database().prepare('SELECT w.id,w.code,w.name,w.email,w.store,w.status,w.resolved_at,a.store_name FROM withdrawal_requests w LEFT JOIN accounts a ON a.user_id=w.user_id WHERE w.resolved_at IS NOT NULL AND NOT EXISTS (SELECT 1 FROM billing_refunds r WHERE r.withdrawal_id=w.id) ORDER BY w.resolved_at DESC LIMIT ?').bind(limit).all<{id:number;code:string;name:string;email:string;store:string|null;status:string;resolved_at:string;store_name:string|null}>(),
  ]);
  return [
    ...refunds.results.map(row=>({key:`r${row.id}`,reason:row.reason as RefundHistoryRow['reason'],status:row.status as RefundHistoryRow['status'],code:row.code??null,store_name:row.store_name??row.request_store??null,email:row.email??row.request_email??null,provider:row.provider,amount:Number(row.refund_amount),currency:row.currency,resolved_at:row.resolved_at,resolved_by:row.resolved_by??null})),
    ...withdrawals.results.map(row=>({key:`w${row.id}`,reason:'withdrawal' as const,status:row.status==='closed'?'closed' as const:'no_refund' as const,code:row.code,store_name:row.store_name??row.store??null,email:row.email,provider:null,amount:null,currency:null,resolved_at:row.resolved_at,resolved_by:null})),
  ].sort((a,b)=>b.resolved_at.localeCompare(a.resolved_at)).slice(0,limit);
}

// Cierra una devolución: hecha por Mercado Pago (done), a mano (manual) o anota el error (failed, sigue abierta).
export async function resolveBillingRefund(id:number,input:{status:'done'|'manual'|'failed';error?:string|null;actor?:string|null}) {
  const now=new Date().toISOString();
  const closed=input.status!=='failed';
  await database().prepare('UPDATE billing_refunds SET status=?,error=?,resolved_at=?,resolved_by=? WHERE id=?')
    .bind(input.status,input.error??null,closed?now:null,closed?input.actor??null:null,id).run();
  return getBillingRefund(id);
}

// --- Pedidos del botón de arrepentimiento sin resolver ---
export type WithdrawalRow={id:number;code:string;name:string;email:string;store:string|null;reason:string|null;user_id:string|null;status:string;created_at:string;resolved_at:string|null};
export async function listOpenWithdrawals() {
  const rows=await database().prepare("SELECT w.id,w.code,w.name,w.email,w.store,w.reason,w.user_id,w.status,w.created_at,w.resolved_at,s.plan_id,s.status AS subscription_status,s.provider,s.billing_cycle FROM withdrawal_requests w LEFT JOIN subscriptions s ON s.user_id=w.user_id WHERE w.resolved_at IS NULL ORDER BY w.created_at LIMIT 200").all<WithdrawalRow&{plan_id:string|null;subscription_status:string|null;provider:string|null;billing_cycle:string|null}>();
  return rows.results.map(row=>({...row,id:Number(row.id)}));
}

// ¿Esta cuenta ya mandó un pedido de arrepentimiento que sigue sin resolver?
export async function hasOpenWithdrawal(userId:string) {
  return Boolean(await database().prepare('SELECT id FROM withdrawal_requests WHERE user_id=? AND resolved_at IS NULL LIMIT 1').bind(userId).first<{id:number}>());
}

export async function getWithdrawal(id:number) {
  const row=await database().prepare('SELECT id,code,name,email,store,reason,user_id,status,created_at,resolved_at FROM withdrawal_requests WHERE id=?').bind(id).first<WithdrawalRow>();
  return row?{...row,id:Number(row.id)}:null;
}

// resolved: se canceló el plan (y se devolvió lo que correspondía). closed: se cerró sin cambios.
export async function resolveWithdrawal(id:number,status:'resolved'|'closed'='resolved') {
  const now=new Date().toISOString();
  await database().prepare('UPDATE withdrawal_requests SET status=?,resolved_at=? WHERE id=? AND resolved_at IS NULL').bind(status,now,id).run();
  return getWithdrawal(id);
}
