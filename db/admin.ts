import { database } from './client';
import { getOrCreateSubscription, listEmailLog, type SubscriptionRecord } from './database';
import type { SummaryPayment, SummaryRefund, SummaryStore } from '../lib/admin-summary';

// Datos para la administración de Rentia (solo dueños): resumen del negocio, cobros y ficha de una tienda.

export async function listSummaryStores():Promise<SummaryStore[]> {
  const rows=await database().prepare("SELECT a.user_id,a.email,a.store_name,a.created_at,a.is_test,s.plan_id,s.status,s.billing_cycle,s.provider,s.provider_status,s.trial_ends_at,s.current_period_end,s.cancel_at_period_end,s.canceled_at,s.scheduled_subscription_id,s.test_charge_sandbox FROM accounts a LEFT JOIN subscriptions s ON s.user_id=a.user_id WHERE a.email NOT LIKE '%.invalid' ORDER BY a.created_at DESC").all<SummaryStore>();
  return rows.results;
}

// Cobros de Mercado Pago desde una fecha, con lo que ya se devolvió de cada uno.
export async function listSummaryPayments(sinceIso:string,limit=2000):Promise<SummaryPayment[]> {
  const rows=await database().prepare("SELECT p.provider_payment_id AS id,p.user_id,p.amount,p.currency,p.status,p.paid_at,a.email,a.store_name,a.is_test,(SELECT COALESCE(SUM(r.refund_amount),0) FROM billing_refunds r WHERE r.mp_payment_id=p.mp_payment_id AND r.status IN ('done','manual') AND r.resolved_at IS NOT NULL) AS refunded FROM subscription_payments p JOIN accounts a ON a.user_id=p.user_id WHERE p.paid_at>=? ORDER BY p.paid_at DESC LIMIT ?").bind(sinceIso,limit).all<SummaryPayment>();
  return rows.results.map(row=>({...row,amount:Number(row.amount),refunded:Number(row.refunded||0)}));
}

export async function listSummaryRefunds(sinceIso:string):Promise<SummaryRefund[]> {
  const rows=await database().prepare("SELECT r.refund_amount AS amount,r.currency,r.resolved_at,a.email,a.is_test FROM billing_refunds r LEFT JOIN accounts a ON a.user_id=r.user_id WHERE r.status IN ('done','manual') AND r.resolved_at>=?").bind(sinceIso).all<SummaryRefund>();
  return rows.results.map(row=>({...row,amount:Number(row.amount)}));
}

export type StoreSync={provider:string;status:string;last_completed_at:string|null};
export async function getStoreDetail(userId:string) {
  const [sync,emails,payments,note]=await Promise.all([
    database().prepare("SELECT s.provider,s.status,s.last_completed_at FROM sync_status s WHERE s.user_id=? AND EXISTS (SELECT 1 FROM integrations i WHERE i.user_id=s.user_id AND i.provider=s.provider AND i.status='connected') ORDER BY s.provider").bind(userId).all<StoreSync>(),
    listEmailLog(userId),
    database().prepare("SELECT p.provider_payment_id AS id,p.amount,p.currency,p.status,p.paid_at,(SELECT COALESCE(SUM(r.refund_amount),0) FROM billing_refunds r WHERE r.mp_payment_id=p.mp_payment_id AND r.status IN ('done','manual') AND r.resolved_at IS NOT NULL) AS refunded FROM subscription_payments p WHERE p.user_id=? ORDER BY p.paid_at DESC LIMIT 24").bind(userId).all<{id:string;amount:number|string;currency:string;status:string;paid_at:string;refunded:number|string}>(),
    database().prepare('SELECT note,updated_at FROM account_admin_notes WHERE user_id=?').bind(userId).first<{note:string;updated_at:string}>(),
  ]);
  return {
    sync:sync.results,
    emails:emails.map(({kind,status,created_at,sent_at})=>({kind,status,at:sent_at||created_at})),
    payments:payments.results.map(row=>({...row,amount:Number(row.amount),refunded:Number(row.refunded||0)})),
    note:note?.note||'',noteUpdatedAt:note?.updated_at??null,
  };
}

// Nota interna de la tienda. Vacía, se borra.
export async function saveAdminNote(userId:string,note:string,actor:string) {
  const text=note.trim();
  if(!text){await database().prepare('DELETE FROM account_admin_notes WHERE user_id=?').bind(userId).run();return;}
  await database().prepare('INSERT INTO account_admin_notes (user_id,note,updated_at,updated_by) VALUES (?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET note=excluded.note,updated_at=excluded.updated_at,updated_by=excluded.updated_by').bind(userId,text,new Date().toISOString(),actor).run();
}

// Alargar la prueba gratis: se suma desde el final de la prueba, o desde hoy si ya terminó. Solo para una
// tienda en prueba o en Gratis: con un plan pago o sin cargo no hay prueba que alargar.
export async function extendTrial(userId:string,days:number,now=new Date()):Promise<SubscriptionRecord> {
  const subscription=await getOrCreateSubscription(userId);
  if(!subscription)throw new Error('account_not_found');
  if(!['trialing','free'].includes(subscription.status)||subscription.provider==='complimentary'||['authorized','paused'].includes(subscription.provider_status||'')||subscription.scheduled_subscription_id)throw new Error('trial_not_available');
  const end=Date.parse(subscription.trial_ends_at);
  const from=subscription.status==='trialing'&&end>now.getTime()?end:now.getTime();
  await database().prepare("UPDATE subscriptions SET status='trialing',plan_id='free',trial_ends_at=?,updated_at=? WHERE user_id=? AND status IN ('trialing','free')")
    .bind(new Date(from+days*86400000).toISOString(),now.toISOString(),userId).run();
  return (await getOrCreateSubscription(userId))!;
}
