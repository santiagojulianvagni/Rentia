import { database } from './client';
import { ORDER_ANALYTICS_SELECT } from '../lib/commerce-queries';
import type { AnalyticsOrder } from '../lib/order-calculations';
import { CLICK_CAPTURE_SINCE, normalizeSourceMap, type SourceMap } from '../lib/customer-origin';

// Por dónde llegaron: lo que guarda la tienda (de dónde es cada utm_source, tabla customer_origin_settings)
// y las ventas pagas con su origen y su costo (la misma consulta que usa el Dashboard para la ganancia).

export async function getOriginSettings(userId:string):Promise<{sourceMap:SourceMap}> {
  const row=await database().prepare('SELECT source_map FROM customer_origin_settings WHERE user_id=?').bind(userId).first<Record<string,unknown>>();
  if(!row)return {sourceMap:{}};
  const raw=typeof row.source_map==='string'?(()=>{try{return JSON.parse(row.source_map as string);}catch{return {};}})():row.source_map;
  return {sourceMap:normalizeSourceMap(raw)};
}

export async function saveOriginSettings(userId:string,input:SourceMap,by:string|null,now=new Date()) {
  const sourceMap=normalizeSourceMap(input);
  await database().prepare('INSERT INTO customer_origin_settings (user_id,source_map,updated_by,updated_at) VALUES (?,?::jsonb,?,?) ON CONFLICT (user_id) DO UPDATE SET source_map=excluded.source_map,updated_by=excluded.updated_by,updated_at=excluded.updated_at')
    .bind(userId,JSON.stringify(sourceMap),by,now.toISOString()).run();
  return {sourceMap};
}

// first_order: la primera compra de esa persona (puede ser esta misma), con la marca de su link.
const SELECT=ORDER_ANALYTICS_SELECT.replace('SELECT o.id AS cursor_id,',`SELECT o.id AS cursor_id,o.customer_key,o.landing_utm,o.storefront,o.synced_at,
  (SELECT json_build_object('at',f.source_created_at,'provider',f.provider,'storefront',f.storefront,'landingUtm',f.landing_utm,'syncedAt',f.synced_at)::text FROM orders f WHERE f.user_id=o.user_id AND f.customer_key=o.customer_key AND f.payment_status='paid' AND f.status!='cancelled' ORDER BY f.source_created_at,f.id LIMIT 1) AS first_order,`);
if(SELECT===ORDER_ANALYTICS_SELECT)throw new Error('customer-origin: ORDER_ANALYTICS_SELECT changed');
const ORIGIN_ORDERS_SQL=`${SELECT} WHERE o.user_id=? AND o.source_created_at>=? AND o.source_created_at<? AND o.payment_status='paid' AND o.status!='cancelled' AND (o.source_created_at>? OR (o.source_created_at=? AND o.id>?)) GROUP BY o.id ORDER BY o.source_created_at,o.id LIMIT ?`;

export type OriginAnalyticsOrder=AnalyticsOrder&{customer_key:string|null;landing_utm:string|null;storefront:string|null;synced_at:string|null;first_order:string|null};

// Ventas pagas entre since y until (ISO), de a 5.000, con el costo de sus productos.
export async function* iterateOriginOrders(userId:string,since:string,until:string,batchSize=5000) {
  let cursorDate='',cursorId=0;
  for(;;){
    const batch=await database().prepare(ORIGIN_ORDERS_SQL).bind(userId,since,until,cursorDate,cursorDate,cursorId,batchSize).all<OriginAnalyticsOrder>();
    if(!batch.results.length)return;
    for(const row of batch.results)yield row;
    const last=batch.results[batch.results.length-1];
    cursorDate=String(last.source_created_at);cursorId=Number(last.cursor_id);
    if(batch.results.length<batchSize)return;
  }
}

export async function getPaidTotals(userId:string,since:string,until:string) {
  const row=await database().prepare("SELECT COUNT(*) AS orders,COALESCE(SUM(total),0) AS revenue FROM orders WHERE user_id=? AND source_created_at>=? AND source_created_at<? AND payment_status='paid' AND status!='cancelled'").bind(userId,since,until).first<{orders:number;revenue:number}>();
  return {orders:Number(row?.orders||0),revenue:Number(row?.revenue||0)};
}

// Ventas pagas de Tiendanube sin marca que se leyeron (y se consultaron, si se consultaron) antes de que Rentia guardara todas
// las marcas. checkedAt nunca queda antes de esa fecha: así cada venta se vuelve a preguntar una sola vez.
const checkedAt=(now:Date)=>{const at=now.toISOString();return at>CLICK_CAPTURE_SINCE?at:CLICK_CAPTURE_SINCE;};
const PENDING_ORIGIN="user_id=? AND provider='tiendanube' AND payment_status='paid' AND status!='cancelled' AND COALESCE(landing_utm,'')='' AND (landing_checked_at IS NULL OR landing_checked_at<?) AND (synced_at IS NULL OR synced_at<?) AND COALESCE(storefront,'') NOT IN ('meli','pos','form')";

export async function countPendingOrigins(userId:string) {
  const row=await database().prepare(`SELECT COUNT(*) AS total FROM orders WHERE ${PENDING_ORIGIN}`).bind(userId,CLICK_CAPTURE_SINCE,CLICK_CAPTURE_SINCE).first<{total:number}>();
  return Number(row?.total||0);
}

export async function newestPendingOrigin(userId:string) {
  const row=await database().prepare(`SELECT source_created_at FROM orders WHERE ${PENDING_ORIGIN} ORDER BY source_created_at DESC LIMIT 1`).bind(userId,CLICK_CAPTURE_SINCE,CLICK_CAPTURE_SINCE).first<{source_created_at:string}>();
  return row?.source_created_at||null;
}

// Guarda solo el origen (utm '' = llegó sin UTM). No pisa uno que ya estaba ni toca otro dato de la venta.
export async function saveOrderOrigins(userId:string,rows:Array<{id:string;utm:string}>,now=new Date()) {
  if(!rows.length)return 0;
  const saved=await database().prepare("UPDATE orders SET landing_utm=v.utm,landing_checked_at=? FROM jsonb_to_recordset(?::jsonb) AS v(id text,utm text) WHERE orders.user_id=? AND orders.provider='tiendanube' AND orders.external_order_id=v.id AND COALESCE(orders.landing_utm,'')='' RETURNING orders.landing_utm")
    .bind(checkedAt(now),JSON.stringify(rows),userId).all<{landing_utm:string}>();
  return saved.results.filter(row=>row.landing_utm).length;
}

// Las que Tiendanube no devolvió (por ejemplo, borradas) quedan sin dato y no se vuelven a pedir.
export async function markOriginsChecked(userId:string,since:string,until:string,now=new Date()) {
  await database().prepare(`UPDATE orders SET landing_checked_at=? WHERE ${PENDING_ORIGIN} AND source_created_at>=? AND source_created_at<=?`).bind(checkedAt(now),userId,CLICK_CAPTURE_SINCE,CLICK_CAPTURE_SINCE,since,until).run();
}
