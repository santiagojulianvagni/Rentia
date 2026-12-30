import { database } from './client';
import { QUOTA_ORDER_SQL } from '../lib/billing';
import { ARGENTINA_MONTH_SQL } from '../lib/local-date';
import type { MonthSales } from '../lib/plan-usage';
import type { BillingProfile, InvoiceKind, PlanPayment } from '../lib/plan-billing';

// Lo que muestra «Plan y facturación» además de la suscripción: ventas por mes, cobros, facturas y pedidos de Enterprise.

// Ventas de cada mes con la misma cuenta que el tope del plan. skipped: las que quedaron guardadas aparte por el tope.
export async function monthlyPlanSales(userId:string,sinceMonth:string):Promise<MonthSales[]> {
  const from=new Date(`${sinceMonth}-01T03:00:00Z`).toISOString();
  const [orders,skipped]=await Promise.all([
    database().prepare(`SELECT ${ARGENTINA_MONTH_SQL('source_created_at')} AS month,COUNT(*) AS total FROM orders WHERE user_id=? AND source_created_at>=? AND ${QUOTA_ORDER_SQL()} GROUP BY 1`).bind(userId,from).all<{month:string;total:number|string}>(),
    database().prepare(`SELECT ${ARGENTINA_MONTH_SQL('source_created_at')} AS month,COUNT(*) AS total FROM skipped_orders WHERE user_id=? AND source_created_at>=? GROUP BY 1`).bind(userId,from).all<{month:string;total:number|string}>(),
  ]);
  const months=new Map<string,MonthSales>();
  const at=(month:string)=>{const row=months.get(month)??{month,sales:0,skipped:0};months.set(month,row);return row;};
  for(const row of orders.results)if(row.month)at(row.month).sales=Number(row.total);
  for(const row of skipped.results)if(row.month)at(row.month).skipped=Number(row.total);
  return [...months.values()].sort((a,b)=>a.month.localeCompare(b.month));
}

// refunded: lo que ya se devolvió. refunding: lo que está pedido y todavía no se devolvió.
export async function listPlanPayments(userId:string):Promise<PlanPayment[]> {
  const rows=await database().prepare(`SELECT p.provider_payment_id AS id,p.amount,p.currency,p.status,p.paid_at,
    (SELECT COALESCE(SUM(r.refund_amount),0) FROM billing_refunds r WHERE r.mp_payment_id=p.mp_payment_id AND r.status IN ('done','manual') AND r.resolved_at IS NOT NULL) AS refunded,
    (SELECT COALESCE(SUM(r.refund_amount),0) FROM billing_refunds r WHERE r.mp_payment_id=p.mp_payment_id AND r.resolved_at IS NULL) AS refunding,
    (SELECT string_agg(i.kind,',' ORDER BY i.kind) FROM billing_invoices i WHERE i.user_id=p.user_id AND i.payment_id=p.provider_payment_id) AS invoices
    FROM subscription_payments p WHERE p.user_id=? ORDER BY p.paid_at DESC LIMIT 60`).bind(userId)
    .all<{id:string;amount:number|string;currency:string;status:string;paid_at:string;refunded:number|string;refunding:number|string;invoices:string|null}>();
  return rows.results.map(row=>({id:row.id,amount:Number(row.amount),currency:row.currency,status:row.status,paidAt:row.paid_at,refunded:Number(row.refunded||0),refunding:Number(row.refunding||0),invoices:(row.invoices?row.invoices.split(','):[]) as InvoiceKind[]}));
}

export async function getBillingProfile(userId:string):Promise<{profile:BillingProfile;saved:boolean}|null> {
  const saved=await database().prepare('SELECT name,cuit,condition,address FROM billing_profiles WHERE user_id=?').bind(userId).first<BillingProfile>();
  if(saved)return {profile:saved,saved:true};
  // Lo que ya contó al registrarse: queda propuesto, para que lo confirme.
  const account=await database().prepare('SELECT cuit,tax_condition FROM accounts WHERE user_id=?').bind(userId).first<{cuit:string|null;tax_condition:string|null}>();
  return account?{profile:{name:'',cuit:account.cuit||'',condition:account.tax_condition||'',address:''},saved:false}:null;
}

export async function saveBillingProfile(userId:string,profile:BillingProfile) {
  await database().prepare('INSERT INTO billing_profiles (user_id,name,cuit,condition,address,updated_at) VALUES (?,?,?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET name=excluded.name,cuit=excluded.cuit,condition=excluded.condition,address=excluded.address,updated_at=excluded.updated_at')
    .bind(userId,profile.name,profile.cuit,profile.condition,profile.address,new Date().toISOString()).run();
}

export async function getInvoiceFile(userId:string,paymentId:string,kind:string) {
  return database().prepare('SELECT file_name,content FROM billing_invoices WHERE user_id=? AND payment_id=? AND kind=?').bind(userId,paymentId,kind).first<{file_name:string;content:string}>();
}

// Devuelve false si ese cobro no es de esa tienda.
export async function saveInvoiceFile(input:{userId:string;paymentId:string;kind:InvoiceKind;fileName:string;content:string;actor:string}) {
  const payment=await database().prepare('SELECT 1 AS found FROM subscription_payments WHERE user_id=? AND provider_payment_id=?').bind(input.userId,input.paymentId).first();
  if(!payment)return false;
  await database().prepare('INSERT INTO billing_invoices (user_id,payment_id,kind,file_name,content,created_at,created_by) VALUES (?,?,?,?,?,?,?) ON CONFLICT(user_id,payment_id,kind) DO UPDATE SET file_name=excluded.file_name,content=excluded.content,created_at=excluded.created_at,created_by=excluded.created_by')
    .bind(input.userId,input.paymentId,input.kind,input.fileName,input.content,new Date().toISOString(),input.actor).run();
  return true;
}

export async function deleteInvoiceFile(userId:string,paymentId:string,kind:string) {
  return (await database().prepare('DELETE FROM billing_invoices WHERE user_id=? AND payment_id=? AND kind=?').bind(userId,paymentId,kind).run()).meta.changes>0;
}

// --- Pedidos de Enterprise ---
export async function openPlanRequest(userId:string) {
  return (await database().prepare('SELECT created_at FROM plan_requests WHERE user_id=? AND resolved_at IS NULL').bind(userId).first<{created_at:string}>())?.created_at??null;
}
export async function savePlanRequest(userId:string,phone:string,message:string) {
  const now=new Date().toISOString();
  await database().prepare('INSERT INTO plan_requests (user_id,phone,message,created_at,resolved_at) VALUES (?,?,?,?,NULL) ON CONFLICT(user_id) DO UPDATE SET phone=excluded.phone,message=excluded.message,created_at=excluded.created_at,resolved_at=NULL')
    .bind(userId,phone,message,now).run();
  return now;
}
export async function listPlanRequests() {
  const rows=await database().prepare('SELECT r.user_id,r.phone,r.message,r.created_at,a.email,a.store_name,a.owner_name FROM plan_requests r JOIN accounts a ON a.user_id=r.user_id WHERE r.resolved_at IS NULL ORDER BY r.created_at')
    .all<{user_id:string;phone:string;message:string;created_at:string;email:string;store_name:string|null;owner_name:string|null}>();
  return rows.results;
}
export async function resolvePlanRequest(userId:string) {
  return (await database().prepare('UPDATE plan_requests SET resolved_at=? WHERE user_id=? AND resolved_at IS NULL').bind(new Date().toISOString(),userId).run()).meta.changes>0;
}

// Los mails que le llegaron al dueño. Quedan afuera las facturas a sus compradores y los avisos internos de Rentia.
export async function listOwnerEmails(userId:string) {
  const rows=await database().prepare("SELECT kind,ref,status,created_at,sent_at FROM email_log WHERE user_id=? AND status='sent' AND kind NOT IN ('invoice','arca_permission_waiting') ORDER BY created_at DESC LIMIT 200").bind(userId).all<{kind:string;ref:string;status:string;created_at:string;sent_at:string|null}>();
  return rows.results;
}
