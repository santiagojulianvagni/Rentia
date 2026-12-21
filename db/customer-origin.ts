import { database } from './client';
import { ORDER_ANALYTICS_SELECT } from '../lib/commerce-queries';
import type { AnalyticsOrder } from '../lib/order-calculations';
import { DEFAULT_WINDOW_MONTHS, normalizeSourceMap, normalizeWindowMonths, type SourceMap } from '../lib/customer-origin';

// Valor por origen: lo que guarda la tienda (plazo y mapeo de utm_source, tabla customer_origin_settings)
// y las ventas pagas con su origen y su costo (la misma consulta que usa el Dashboard para la ganancia).

export async function getOriginSettings(userId:string):Promise<{windowMonths:number;sourceMap:SourceMap;updatedAt:string|null}> {
  const row=await database().prepare('SELECT window_months,source_map,updated_at FROM customer_origin_settings WHERE user_id=?').bind(userId).first<Record<string,unknown>>();
  if(!row)return {windowMonths:DEFAULT_WINDOW_MONTHS,sourceMap:{},updatedAt:null};
  const raw=typeof row.source_map==='string'?(()=>{try{return JSON.parse(row.source_map as string);}catch{return {};}})():row.source_map;
  return {windowMonths:normalizeWindowMonths(row.window_months),sourceMap:normalizeSourceMap(raw),updatedAt:row.updated_at?String(row.updated_at):null};
}

// Guarda solo lo que llega (el plazo, el mapeo o los dos); lo demás queda como estaba.
export async function saveOriginSettings(userId:string,input:{windowMonths?:number;sourceMap?:SourceMap},by:string|null,now=new Date()) {
  const current=await getOriginSettings(userId);
  const windowMonths=input.windowMonths===undefined?current.windowMonths:normalizeWindowMonths(input.windowMonths);
  const sourceMap=input.sourceMap===undefined?current.sourceMap:normalizeSourceMap(input.sourceMap);
  const stamp=now.toISOString();
  await database().prepare('INSERT INTO customer_origin_settings (user_id,window_months,source_map,updated_by,updated_at) VALUES (?,?,?::jsonb,?,?) ON CONFLICT (user_id) DO UPDATE SET window_months=excluded.window_months,source_map=excluded.source_map,updated_by=excluded.updated_by,updated_at=excluded.updated_at')
    .bind(userId,windowMonths,JSON.stringify(sourceMap),by,stamp).run();
  return {windowMonths,sourceMap,updatedAt:stamp};
}

const SELECT=ORDER_ANALYTICS_SELECT.replace('SELECT o.id AS cursor_id,','SELECT o.id AS cursor_id,o.customer_key,o.landing_utm,o.storefront,o.synced_at,');
if(SELECT===ORDER_ANALYTICS_SELECT)throw new Error('customer-origin: ORDER_ANALYTICS_SELECT changed');
const ORIGIN_ORDERS_SQL=`${SELECT} WHERE o.user_id=? AND o.source_created_at>=? AND o.source_created_at<? AND o.payment_status='paid' AND o.status!='cancelled' AND (o.source_created_at>? OR (o.source_created_at=? AND o.id>?)) GROUP BY o.id ORDER BY o.source_created_at,o.id LIMIT ?`;

export type OriginAnalyticsOrder=AnalyticsOrder&{customer_key:string|null;landing_utm:string|null;storefront:string|null;synced_at:string|null};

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

// Clientes que ya habían comprado antes del comienzo del plazo (no cuentan como nuevos).
export async function getPriorCustomerKeys(userId:string,before:string) {
  const rows=await database().prepare("SELECT DISTINCT customer_key FROM orders WHERE user_id=? AND customer_key IS NOT NULL AND payment_status='paid' AND status!='cancelled' AND source_created_at<?").bind(userId,before).all<{customer_key:string}>();
  return new Set(rows.results.map(row=>String(row.customer_key)));
}

export async function getPaidTotals(userId:string,since:string,until:string) {
  const row=await database().prepare("SELECT COUNT(*) AS orders,COALESCE(SUM(total),0) AS revenue FROM orders WHERE user_id=? AND source_created_at>=? AND source_created_at<? AND payment_status='paid' AND status!='cancelled'").bind(userId,since,until).first<{orders:number;revenue:number}>();
  return {orders:Number(row?.orders||0),revenue:Number(row?.revenue||0)};
}
