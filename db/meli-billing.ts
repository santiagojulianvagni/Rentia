import {database} from './client';
import {ARGENTINA_MONTH_SQL} from '../lib/local-date';
import {billingJob,readBillingProgress,type BillingEntry,type BillingGroup} from '../lib/meli-billing-data';
import {CONTROL_TOLERANCE,type ChargeLine,type Control,type ControlRow,type MonthSales} from '../lib/meli-charges';
import {dueDay,type Invoice,type InvoiceDetail,type InvoicePeriod} from '../lib/meli-invoices';

export async function billingState(userId:string,sellerId:string,group:BillingGroup,period:string) {
  const row=await database().prepare('SELECT state_json,lease_expires_at FROM sync_jobs WHERE user_id=? AND provider=?').bind(userId,billingJob(group,period)).first<{state_json:string;lease_expires_at:number}>();
  return {progress:readBillingProgress(row?.state_json||null,sellerId),leaseExpiresAt:row?.lease_expires_at||0};
}
function guard(){return "EXISTS (SELECT 1 FROM sync_jobs j JOIN integrations i ON i.user_id=j.user_id AND i.provider='mercadolibre' WHERE j.user_id=? AND j.provider=? AND j.lease_token=? AND j.lease_expires_at>? AND i.external_store_id=? AND i.status IN ('authorized','connected'))";}
export async function saveBillingPage(userId:string,sellerId:string,group:BillingGroup,period:string,token:string,generation:string,entries:BillingEntry[]) {
  if(!entries.length)return;
  const now=new Date().toISOString();
  const saved=await database().batch(entries.map(entry=>database().prepare(`INSERT INTO meli_billing_entries (user_id,seller_id,period,billing_group,detail_id,generation,name,code,direction,amount_cents,currency,created_at,order_ids,entry_json,imported_at) SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,? WHERE ${guard()} ON CONFLICT(user_id,seller_id,period,billing_group,detail_id) DO UPDATE SET generation=excluded.generation,name=excluded.name,code=excluded.code,direction=excluded.direction,amount_cents=excluded.amount_cents,currency=excluded.currency,created_at=excluded.created_at,order_ids=excluded.order_ids,entry_json=excluded.entry_json,imported_at=excluded.imported_at`)
    .bind(userId,sellerId,period,group,entry.id,generation,entry.name,entry.code,entry.direction,entry.amountCents,entry.currency,entry.createdAt,JSON.stringify(entry.orderIds),JSON.stringify(entry),now,userId,billingJob(group,period),token,Date.now(),sellerId)));
  if(saved.some(result=>!Number(result.meta.changes)))throw new Error('mercadolibre_billing_lease_lost');
}
export async function finishBillingGeneration(userId:string,sellerId:string,group:BillingGroup,period:string,token:string,generation:string) {
  // The visible generation is published only after both document scans. Keep
  // older rows for recovery; generation filtering excludes them from totals.
  const valid=await database().prepare(`SELECT 1 AS valid WHERE ${guard()}`).bind(userId,billingJob(group,period),token,Date.now(),sellerId).first<{valid:number}>();
  if(!valid||!generation)throw new Error('mercadolibre_billing_lease_lost');
}

const INVOICES_JOB='mercadolibre_invoices';
const lost=()=>new Error('mercadolibre_billing_lease_lost');
export async function invoicesJob(userId:string) {
  return database().prepare('SELECT state_json,CASE WHEN lease_token IS NOT NULL THEN lease_expires_at ELSE 0 END AS lease_expires_at FROM sync_jobs WHERE user_id=? AND provider=?').bind(userId,INVOICES_JOB).first<{state_json:string;lease_expires_at:number}>();
}
export async function saveInvoicePeriods(userId:string,sellerId:string,token:string,rows:InvoicePeriod[]) {
  if(!rows.length)return;
  const now=new Date().toISOString();
  const saved=await database().batch(rows.map(row=>database().prepare(`INSERT INTO meli_invoices (user_id,seller_id,billing_group,period,date_from,date_to,expires_at,status,amount_cents,unpaid_cents,synced_at) SELECT ?,?,?,?,?,?,?,?,?::bigint,?::bigint,? WHERE ${guard()} ON CONFLICT(user_id,seller_id,billing_group,period) DO UPDATE SET date_from=excluded.date_from,date_to=excluded.date_to,expires_at=excluded.expires_at,status=excluded.status,amount_cents=excluded.amount_cents,unpaid_cents=excluded.unpaid_cents,synced_at=excluded.synced_at`)
    .bind(userId,sellerId,row.group,row.period,row.from,row.to,row.expiresAt,row.status,row.amount,row.unpaid,now,userId,INVOICES_JOB,token,Date.now(),sellerId)));
  if(saved.some(result=>!Number(result.meta.changes)))throw lost();
}
export async function saveInvoiceDetail(userId:string,sellerId:string,token:string,group:BillingGroup,period:string,detail:InvoiceDetail) {
  const saved=await database().prepare(`UPDATE meli_invoices SET detail_json=?,detail_at=? WHERE user_id=? AND seller_id=? AND billing_group=? AND period=? AND ${guard()}`)
    .bind(JSON.stringify(detail),new Date().toISOString(),userId,sellerId,group,period,userId,INVOICES_JOB,token,Date.now(),sellerId).run();
  if(!Number(saved.meta.changes))throw lost();
}
export async function savedInvoices(userId:string,sellerId:string):Promise<Array<Invoice&{detailAt:string|null}>> {
  const rows=await database().prepare('SELECT billing_group,period,date_from,date_to,expires_at,status,amount_cents,unpaid_cents,detail_json,detail_at FROM meli_invoices WHERE user_id=? AND seller_id=? ORDER BY date_to DESC,billing_group').bind(userId,sellerId)
    .all<{billing_group:BillingGroup;period:string;date_from:string;date_to:string;expires_at:string|null;status:'open'|'closed';amount_cents:number;unpaid_cents:number;detail_json:string|null;detail_at:string|null}>();
  return rows.results.map(row=>({group:row.billing_group,period:row.period,from:row.date_from,to:row.date_to,expiresAt:dueDay(row.expires_at),status:row.status,amount:Number(row.amount_cents),unpaid:Number(row.unpaid_cents),detail:row.detail_json?JSON.parse(row.detail_json) as InvoiceDetail:null,detailAt:row.detail_at}));
}

// Períodos con todos sus cargos leídos. generation null: se está releyendo y se muestra lo que ya había.
export type ReadyPeriod={g:BillingGroup;p:string;v:string|null};
export async function readyPeriods(userId:string,sellerId:string):Promise<ReadyPeriod[]> {
  const rows=await database().prepare("SELECT provider,state_json FROM sync_jobs WHERE user_id=? AND provider LIKE 'mercadolibre_billing:%'").bind(userId).all<{provider:string;state_json:string}>();
  return rows.results.flatMap((row):ReadyPeriod[]=>{
    const progress=readBillingProgress(row.state_json,sellerId),[,group,period]=row.provider.split(':');
    return progress?.completedAt?[{g:group as BillingGroup,p:period,v:progress.generation}]:progress?.previousAt?[{g:group as BillingGroup,p:period,v:null}]:[];
  });
}
const READY="EXISTS (SELECT 1 FROM jsonb_to_recordset(?::jsonb) AS r(g text,p text,v text) WHERE r.g=e.billing_group AND r.p=e.period AND (r.v IS NULL OR r.v=e.generation))";
type EntryRow={entry_json:string;period:string;original:string|null};
const ENTRY_SQL='SELECT e.entry_json,e.period,(SELECT o.name FROM meli_billing_entries o WHERE o.user_id=e.user_id AND o.seller_id=e.seller_id AND o.billing_group=e.billing_group AND o.detail_id=e.entry_json::jsonb->>\'originalChargeId\' LIMIT 1) AS original FROM meli_billing_entries e WHERE e.user_id=? AND e.seller_id=?';
export type SavedCharge=BillingEntry&{period:string;original:string|null};
const charge=(row:EntryRow):SavedCharge=>({...JSON.parse(row.entry_json) as BillingEntry,period:row.period,original:row.original});
export async function periodCharges(userId:string,sellerId:string,ready:ReadyPeriod,limit=15000) {
  const rows=await database().prepare(`${ENTRY_SQL} AND ${READY} ORDER BY e.created_at DESC,e.detail_id DESC LIMIT ?`).bind(userId,sellerId,JSON.stringify([ready]),limit).all<EntryRow>();
  return rows.results.map(charge);
}
export async function orderCharges(userId:string,sellerId:string,ready:ReadyPeriod[],orderId:string) {
  if(!ready.length)return [];
  const rows=await database().prepare(`${ENTRY_SQL} AND ${READY} AND strpos(e.order_ids,?)>0 AND EXISTS (SELECT 1 FROM jsonb_array_elements_text(e.order_ids::jsonb) AS ids(value) WHERE ids.value=?) ORDER BY e.created_at,e.detail_id LIMIT 100`).bind(userId,sellerId,JSON.stringify(ready),orderId,orderId).all<EntryRow>();
  return rows.results.map(charge);
}
/** Los cargos de un período sumados por concepto. loose: los que no traen venta ni envío. */
export async function chargeTotals(userId:string,sellerId:string,ready:ReadyPeriod):Promise<{lines:ChargeLine[];loose:ChargeLine[];otherCurrency:number}> {
  const rows=await database().prepare(`WITH e AS (SELECT * FROM meli_billing_entries e WHERE e.user_id=? AND e.seller_id=? AND ${READY})
    SELECT e.name,e.direction,o.name AS original,e.currency,(e.order_ids='[]' AND e.entry_json::jsonb->>'shippingId' IS NULL) AS loose,SUM(e.amount_cents) AS amount,COUNT(*) AS count
    FROM e LEFT JOIN e o ON o.detail_id=e.entry_json::jsonb->>'originalChargeId' GROUP BY 1,2,3,4,5`).bind(userId,sellerId,JSON.stringify([ready])).all<{name:string;direction:ChargeLine['direction'];original:string|null;currency:string;loose:boolean;amount:number;count:number}>();
  const lines=rows.results.filter(row=>row.currency==='ARS'&&row.direction!=='unknown').map(row=>({name:row.name,direction:row.direction,original:row.original,amount:Number(row.amount),loose:Boolean(row.loose)}));
  return {lines,loose:lines.filter(line=>line.loose),otherCurrency:rows.results.filter(row=>row.currency!=='ARS').reduce((sum,row)=>sum+Number(row.count),0)};
}
export async function chargeNames(userId:string,sellerId:string,ready:ReadyPeriod[]) {
  const rows=await database().prepare(`SELECT DISTINCT e.name FROM meli_billing_entries e WHERE e.user_id=? AND e.seller_id=? AND ${READY}`).bind(userId,sellerId,JSON.stringify(ready)).all<{name:string}>();
  return rows.results.map(row=>row.name);
}
/** Lo facturado por cada venta contra lo que restó Rentia. Solo compara lo que ya vino en una factura, y cargos de una sola venta. */
export async function chargesControl(userId:string,sellerId:string,ready:ReadyPeriod[],names:{fees:string[];shipping:string[]}):Promise<Control> {
  const cte=`WITH billed AS (
      SELECT e.order_ids::jsonb->>0 AS order_id,
        SUM(CASE WHEN f.name IS NOT NULL THEN CASE WHEN e.direction='credit' THEN -e.amount_cents ELSE e.amount_cents END END)/100.0 AS fees,
        SUM(CASE WHEN s.name IS NOT NULL THEN CASE WHEN e.direction='credit' THEN -e.amount_cents ELSE e.amount_cents END END)/100.0 AS shipping,
        -- Lo que pagó el comprador por el envío (solo en lecturas nuevas).
        MAX(CASE WHEN s.name IS NOT NULL AND e.direction='charge' THEN (e.entry_json::jsonb->>'buyerShippingCents')::numeric END)/100.0 AS buyer
      FROM meli_billing_entries e
        -- Una devolución cuenta en el tipo del cargo que devuelve.
        LEFT JOIN meli_billing_entries c ON c.user_id=e.user_id AND c.seller_id=e.seller_id AND c.billing_group=e.billing_group AND c.period=e.period AND c.detail_id=e.entry_json::jsonb->>'originalChargeId'
        LEFT JOIN (SELECT jsonb_array_elements_text(?::jsonb) AS name) f ON f.name=COALESCE(c.name,e.name)
        LEFT JOIN (SELECT jsonb_array_elements_text(?::jsonb) AS name) s ON s.name=COALESCE(c.name,e.name)
      WHERE e.user_id=? AND e.seller_id=? AND e.currency='ARS' AND e.direction IN ('charge','credit') AND e.order_ids<>'[]' AND strpos(e.order_ids,',')=0 AND ${READY} GROUP BY 1
    ),matched AS (
      SELECT o.external_order_id,o.order_number,o.source_created_at,b.fees,COALESCE(o.source_commission_cost,0) AS our_fees,COALESCE(o.source_shipping_cost,0) AS our_shipping,
        -- El envío se compara sin la parte del comprador. Si no cierra y no se sabe cuánto puso, no se acusa: queda sin comparar.
        CASE WHEN b.shipping IS NULL OR ABS(b.shipping-COALESCE(o.source_shipping_cost,0))<?::numeric THEN b.shipping
          WHEN b.buyer=0 THEN b.shipping
          WHEN ABS(b.shipping-b.buyer-COALESCE(o.source_shipping_cost,0))<?::numeric THEN b.shipping-b.buyer END AS shipping,
        b.shipping IS NOT NULL AS shipped
      FROM billed b JOIN orders o ON o.user_id=? AND o.provider='mercadolibre' AND o.external_order_id=b.order_id
      WHERE o.payment_status='paid' AND o.status<>'cancelled' AND (b.fees IS NOT NULL OR b.shipping IS NOT NULL)
    ),compared AS (
      SELECT external_order_id,order_number,source_created_at,
        CASE WHEN fees IS NULL THEN 0 ELSE our_fees END+CASE WHEN shipping IS NULL THEN 0 ELSE our_shipping END AS ours,
        COALESCE(fees,0)+COALESCE(shipping,0) AS billed
      FROM matched WHERE NOT shipped OR shipping IS NOT NULL OR ABS(COALESCE(fees,our_fees)-our_fees)>=?::numeric
    )`;
  const binds=[JSON.stringify(names.fees),JSON.stringify(names.shipping),userId,sellerId,JSON.stringify(ready),CONTROL_TOLERANCE,CONTROL_TOLERANCE,userId,CONTROL_TOLERANCE];
  const [total,rows]=await Promise.all([
    database().prepare(`${cte} SELECT COUNT(*) AS orders,COUNT(*) FILTER (WHERE ABS(billed-ours)>=?) AS different,COALESCE(SUM(billed-ours) FILTER (WHERE ABS(billed-ours)>=?),0) AS extra FROM compared`).bind(...binds,CONTROL_TOLERANCE,CONTROL_TOLERANCE).first<{orders:number;different:number;extra:number}>(),
    database().prepare(`${cte} SELECT external_order_id,order_number,source_created_at,ours,billed FROM compared WHERE ABS(billed-ours)>=? ORDER BY ABS(billed-ours) DESC,external_order_id LIMIT 100`).bind(...binds,CONTROL_TOLERANCE).all<{external_order_id:string;order_number:string|null;source_created_at:string;ours:number;billed:number}>(),
  ]);
  const cents=(value:number)=>Math.round(Number(value)*100)/100;
  return {orders:Number(total?.orders||0),different:Number(total?.different||0),extra:cents(total?.extra||0),
    rows:rows.results.map((row):ControlRow=>({orderId:row.external_order_id,orderNumber:row.order_number,date:row.source_created_at,ours:cents(row.ours),billed:cents(row.billed),diff:cents(Number(row.billed)-Number(row.ours))}))};
}

/** Lo que se quedó Mercado Libre por mes argentino, con los cargos que vienen en cada venta cobrada. */
export async function meliMonthSales(userId:string,since:string):Promise<MonthSales[]> {
  const rows=await database().prepare(`SELECT ${ARGENTINA_MONTH_SQL('source_created_at')} AS month,COUNT(*) AS orders,SUM(total) AS revenue,SUM(COALESCE(source_commission_cost,0)) AS commissions,SUM(COALESCE(source_shipping_cost,0)) AS shipping,COUNT(*) FILTER (WHERE source_commission_cost IS NULL OR source_shipping_cost IS NULL) AS missing
    FROM orders WHERE user_id=? AND provider='mercadolibre' AND payment_status='paid' AND status<>'cancelled' AND source_created_at>=? GROUP BY 1 ORDER BY 1 DESC`).bind(userId,since).all<Record<string,unknown>>();
  return rows.results.map(row=>({month:String(row.month),orders:Number(row.orders),revenue:Number(row.revenue||0),commissions:Number(row.commissions||0),shipping:Number(row.shipping||0),missing:Number(row.missing)}));
}
/** Gasto diario de Product Ads y los días leídos. off: la cuenta no tiene Product Ads. */
export async function meliAdsSpend(userId:string,sellerId:string,from:string) {
  const [daily,covered,job]=await Promise.all([
    database().prepare('SELECT date,SUM(cost_cents)/100.0 AS spend FROM meli_ads_daily WHERE user_id=? AND seller_id=? AND date>=? GROUP BY date').bind(userId,sellerId,from).all<{date:string;spend:number}>(),
    database().prepare('SELECT date_from,date_to FROM meli_ads_coverage WHERE user_id=? AND seller_id=? AND date_to>=?').bind(userId,sellerId,from).all<{date_from:string;date_to:string}>(),
    database().prepare("SELECT state_json FROM sync_jobs WHERE user_id=? AND provider='mercadolibre_ads'").bind(userId).first<{state_json:string}>(),
  ]);
  return {daily:daily.results.map(row=>({date:row.date,spend:Number(row.spend)})),covered:covered.results.map(row=>({from:row.date_from,to:row.date_to})),off:/"error":"mercadolibre_ads_not_enabled"/.test(job?.state_json||'')};
}

/** A quién le toca releer la factura esta noche: nunca leída, leída antes de stale, o a medias. */
export async function meliChargesUsers(staleAt:string,limit:number,now=Date.now()) {
  const rows=await database().prepare(`SELECT i.user_id FROM integrations i LEFT JOIN sync_jobs j ON j.user_id=i.user_id AND j.provider='${INVOICES_JOB}'
    WHERE i.provider='mercadolibre' AND i.status IN ('authorized','connected') AND (j.user_id IS NULL OR j.state_json::jsonb->>'sellerId'<>i.external_store_id OR
      (COALESCE(j.state_json::jsonb->>'completedAt','')<? AND (COALESCE((j.state_json::jsonb->>'retryAt')::bigint,0)<=?::bigint OR i.connected_at>j.updated_at)))
    ORDER BY COALESCE(j.updated_at,''),i.user_id LIMIT ?`).bind(staleAt,now,limit).all<{user_id:string}>();
  return rows.results.map(row=>row.user_id);
}
