import { database } from './client';
import { getOrCreateSubscription, listEmailLog, recordError, type SubscriptionRecord } from './database';
import type { ConnectionRow } from '../lib/admin-health';
import type { SummaryPayment, SummaryRefund, SummaryStore } from '../lib/admin-summary';

// Datos para la administración de Rentia (solo dueños): resumen del negocio, cobros y ficha de una tienda.

export async function listSummaryStores():Promise<SummaryStore[]> {
  const rows=await database().prepare("SELECT a.user_id,a.email,a.store_name,a.created_at,a.is_test,s.plan_id,s.status,s.billing_cycle,s.provider,s.provider_status,s.trial_ends_at,s.current_period_end,s.cancel_at_period_end,s.canceled_at,s.scheduled_subscription_id,s.test_charge_sandbox FROM accounts a LEFT JOIN subscriptions s ON s.user_id=a.user_id WHERE a.email NOT LIKE '%.invalid' ORDER BY a.created_at DESC").all<SummaryStore>();
  return rows.results;
}

// Cobros de Mercado Pago desde una fecha, con lo que ya se devolvió de cada uno.
export async function listSummaryPayments(sinceIso:string,limit=2000):Promise<SummaryPayment[]> {
  const rows=await database().prepare("SELECT p.provider_payment_id AS id,p.user_id,p.amount,p.currency,p.status,p.paid_at,a.email,a.store_name,a.is_test,(SELECT COALESCE(SUM(r.refund_amount),0) FROM billing_refunds r WHERE r.mp_payment_id=p.mp_payment_id AND r.status IN ('done','manual') AND r.resolved_at IS NOT NULL) AS refunded,(SELECT string_agg(i.kind,',' ORDER BY i.kind) FROM billing_invoices i WHERE i.user_id=p.user_id AND i.payment_id=p.provider_payment_id) AS invoices,b.name AS bill_name,b.cuit AS bill_cuit,b.condition AS bill_condition,b.address AS bill_address FROM subscription_payments p JOIN accounts a ON a.user_id=p.user_id LEFT JOIN billing_profiles b ON b.user_id=p.user_id WHERE p.paid_at>=? ORDER BY p.paid_at DESC LIMIT ?").bind(sinceIso,limit).all<SummaryPayment>();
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

// --- Estado ---
// Una fila por tienda y canal conectado, con cómo le fue a su última lectura.
export async function listConnections():Promise<ConnectionRow[]> {
  const rows=await database().prepare(`SELECT DISTINCT ON (user_id,provider) * FROM (
    SELECT i.user_id,i.provider,i.status AS connection,s.status AS sync,s.last_error,s.webhook_error,s.last_completed_at,i.connected_at,i.updated_at,a.store_name,a.email,a.is_test
      FROM integrations i JOIN accounts a ON a.user_id=i.user_id LEFT JOIN sync_status s ON s.user_id=i.user_id AND s.provider=i.provider
      WHERE i.status<>'disconnected' AND a.email NOT LIKE '%.invalid'
    UNION ALL
    SELECT m.user_id,'mercadopago',m.status,CASE WHEN m.last_error IS NOT NULL THEN 'error' ELSE 'success' END,m.last_error,NULL,m.fetched_at,m.connected_at,m.updated_at,a.store_name,a.email,a.is_test
      FROM mercadopago_accounts m JOIN accounts a ON a.user_id=m.user_id WHERE a.email NOT LIKE '%.invalid'
  ) connections ORDER BY user_id,provider,updated_at DESC`).all<ConnectionRow>();
  return rows.results;
}

export type AdminError={source:string;path:string;message:string;count:number;first_seen_at:string;last_seen_at:string;store_name:string|null};
export async function listErrorsSince(sinceIso:string,limit=50):Promise<AdminError[]> {
  const rows=await database().prepare('SELECT e.source,e.path,e.message,e.count,e.first_seen_at,e.last_seen_at,a.store_name FROM error_reports e LEFT JOIN accounts a ON a.user_id=e.user_id WHERE e.last_seen_at>=? ORDER BY e.last_seen_at DESC LIMIT ?').bind(sinceIso,limit).all<AdminError>();
  return rows.results.map(row=>({...row,count:Number(row.count)}));
}

// Gasto de Renti en el mes (AAAA-MM), en dólares. Cuentan todas las tiendas, también las de prueba: se paga igual.
export async function assistantMonth(month:string) {
  const rows=await database().prepare('SELECT u.user_id,a.store_name,SUM(u.questions) AS questions,SUM(u.cost_micros) AS cost FROM ai_usage u LEFT JOIN accounts a ON a.user_id=u.user_id WHERE u.day LIKE ? GROUP BY u.user_id,a.store_name ORDER BY SUM(u.cost_micros) DESC').bind(`${month}%`).all<{user_id:string;store_name:string|null;questions:number|string;cost:number|string}>();
  const stores=rows.results.map(row=>({user_id:row.user_id,store_name:row.store_name,questions:Number(row.questions),spent:Number(row.cost)/1_000_000}));
  return {spent:stores.reduce((sum,row)=>sum+row.spent,0),questions:stores.reduce((sum,row)=>sum+row.questions,0),stores:stores.slice(0,5)};
}

// --- Registro de cambios ---
// Nunca frena ni deshace lo que ya se hizo: si no se puede anotar, queda como error.
export async function logAdminAction(actor:string,action:string,userId:string|null,detail:string) {
  try{await database().prepare('INSERT INTO admin_log (at,actor,user_id,action,detail) VALUES (?,?,?,?,?)').bind(new Date().toISOString(),actor,userId,action,detail.slice(0,500)).run();}
  catch(error){await recordError({source:'server',path:'admin log',message:`No se pudo anotar ${action}: ${error instanceof Error?error.message:String(error)}`}).catch(()=>undefined);}
}

export async function listAdminLog(limit=200) {
  const rows=await database().prepare('SELECT l.id,l.at,l.actor,l.user_id,l.action,l.detail,a.store_name,a.email FROM admin_log l LEFT JOIN accounts a ON a.user_id=l.user_id ORDER BY l.at DESC,l.id DESC LIMIT ?').bind(limit).all<{id:number|string;at:string;actor:string;user_id:string|null;action:string;detail:string;store_name:string|null;email:string|null}>();
  return rows.results.map(row=>({...row,id:Number(row.id)}));
}
