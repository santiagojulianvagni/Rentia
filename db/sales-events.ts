import { database } from './client';
import type { HourSlot, LiveEvent, StockInput } from '../lib/sales-event-live';

// Eventos comerciales de cada tienda con su meta y presupuesto (0060), y los datos del modo en vivo.
// Todo se lee con el user_id de la tienda: nunca se mezcla una tienda con otra.

type EventRecord={id:number;name:string;start_date:string;end_date:string;sales_goal:number|null;ad_budget:number|null};
const toEvent=(row:EventRecord):LiveEvent=>({id:Number(row.id),name:row.name,start:row.start_date,end:row.end_date,goal:row.sales_goal===null||row.sales_goal===undefined?null:Number(row.sales_goal),budget:row.ad_budget===null||row.ad_budget===undefined?null:Number(row.ad_budget)});
const COLUMNS='id,name,start_date,end_date,sales_goal,ad_budget';
export type EventInput={name:string;start:string;end:string;goal:number|null;budget:number|null};

export async function listEvents(userId:string) {
  const rows=await database().prepare(`SELECT ${COLUMNS} FROM sales_events WHERE user_id=? ORDER BY start_date DESC,id DESC LIMIT 100`).bind(userId).all<EventRecord>();
  return rows.results.map(toEvent);
}
export async function getEvent(userId:string,id:number) {
  const row=await database().prepare(`SELECT ${COLUMNS} FROM sales_events WHERE id=? AND user_id=?`).bind(id,userId).first<EventRecord>();
  return row?toEvent(row):null;
}
export async function createEvent(userId:string,input:EventInput) {
  const now=new Date().toISOString();
  const row=await database().prepare(`INSERT INTO sales_events (user_id,name,start_date,end_date,sales_goal,ad_budget,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?) RETURNING ${COLUMNS}`)
    .bind(userId,input.name,input.start,input.end,input.goal,input.budget,now,now).first<EventRecord>();
  return toEvent(row!);
}
export async function updateEvent(userId:string,id:number,input:EventInput) {
  const row=await database().prepare(`UPDATE sales_events SET name=?,start_date=?,end_date=?,sales_goal=?,ad_budget=?,updated_at=? WHERE id=? AND user_id=? RETURNING ${COLUMNS}`)
    .bind(input.name,input.start,input.end,input.goal,input.budget,new Date().toISOString(),id,userId).first<EventRecord>();
  return row?toEvent(row):null;
}

// Órdenes pagadas y no canceladas (la misma regla que las ventas del panel), entre dos momentos en UTC.
const PAID_SCOPE="o.user_id=? AND o.source_created_at>=? AND o.source_created_at<? AND o.payment_status='paid' AND o.status!='cancelled'";

// Ventas y órdenes por hora de Argentina («AAAA-MM-DD HH»).
export async function hourlySales(userId:string,since:string,until:string):Promise<HourSlot[]> {
  if(since>=until)return [];
  const rows=await database().prepare(`SELECT to_char((o.source_created_at::timestamptz AT TIME ZONE 'UTC') - interval '3 hours','YYYY-MM-DD HH24') AS slot,COUNT(*) AS orders,COALESCE(SUM(o.total),0) AS revenue FROM orders o WHERE ${PAID_SCOPE} AND length(o.source_created_at)>10 GROUP BY 1 ORDER BY 1`)
    .bind(userId,since,until).all<{slot:string;orders:number;revenue:number}>();
  return rows.results.map(row=>({day:row.slot.slice(0,10),hour:Number(row.slot.slice(11,13)),orders:Number(row.orders||0),revenue:Number(row.revenue||0)}));
}

// Lo más vendido: por producto, con la venta real de cada línea (su parte del total de la orden, que ya
// trae descuentos y envío cobrado), como en Productos.
export async function topProducts(userId:string,since:string,until:string,limit=5) {
  if(since>=until)return [];
  const rows=await database().prepare(`SELECT COALESCE(p.name,oi.name) AS name,COALESCE(SUM(oi.quantity),0) AS units,COALESCE(SUM(CASE WHEN g.gross>0 THEN oi.quantity*oi.unit_price/g.gross*o.total ELSE 0 END),0) AS revenue
    FROM orders o JOIN order_items oi ON oi.user_id=o.user_id AND oi.provider=o.provider AND oi.external_order_id=o.external_order_id
    LEFT JOIN products p ON p.user_id=oi.user_id AND p.provider=COALESCE(oi.source_provider,oi.provider) AND p.external_product_id=oi.external_product_id
    JOIN LATERAL (SELECT COALESCE(SUM(x.quantity*x.unit_price),0) AS gross FROM order_items x WHERE x.user_id=o.user_id AND x.provider=o.provider AND x.external_order_id=o.external_order_id) g ON TRUE
    WHERE ${PAID_SCOPE} GROUP BY COALESCE(p.name,oi.name) ORDER BY revenue DESC,units DESC LIMIT ?`)
    .bind(userId,since,until,limit).all<{name:string;units:number;revenue:number}>();
  return rows.results.map(row=>({name:String(row.name),units:Number(row.units||0),revenue:Number(row.revenue||0)}));
}

// Variantes que controlan stock y se vendieron en el evento: stock de la última sincronización y unidades.
export async function eventStock(userId:string,since:string,until:string):Promise<StockInput[]> {
  if(since>=until)return [];
  const rows=await database().prepare(`SELECT pv.id,MIN(COALESCE(p.name,oi.name)) AS product,MIN(oi.name) AS line,pv.sku,pv.stock,COALESCE(SUM(oi.quantity),0) AS units
    FROM orders o JOIN order_items oi ON oi.user_id=o.user_id AND oi.provider=o.provider AND oi.external_order_id=o.external_order_id
    JOIN product_variants pv ON pv.user_id=oi.user_id AND pv.provider=COALESCE(oi.source_provider,oi.provider) AND pv.external_variant_id=oi.external_variant_id
    LEFT JOIN products p ON p.user_id=pv.user_id AND p.provider=pv.provider AND p.external_product_id=pv.external_product_id
    WHERE ${PAID_SCOPE} AND pv.stock IS NOT NULL GROUP BY pv.id,pv.sku,pv.stock ORDER BY pv.id LIMIT 2000`)
    .bind(userId,since,until).all<{id:number;product:string|null;line:string|null;sku:string|null;stock:number;units:number}>();
  return rows.results.map(row=>({name:String(row.line||row.product||'Producto'),sku:row.sku||null,stock:Number(row.stock),unitsSold:Number(row.units||0)}));
}

// Hasta cuándo están los datos: la última sincronización o aviso (webhook) de las tiendas y la última
// orden guardada; aparte, la última sincronización de la publicidad.
export async function eventFreshness(userId:string) {
  const row=await database().prepare(`SELECT
    (SELECT MAX(x) FROM (SELECT MAX(last_completed_at) AS x FROM sync_status WHERE user_id=? AND provider IN ('tiendanube','shopify','mercadolibre') UNION ALL SELECT MAX(last_webhook_at) FROM sync_status WHERE user_id=? AND provider IN ('tiendanube','shopify','mercadolibre') UNION ALL SELECT MAX(synced_at) FROM orders WHERE user_id=?) s) AS sales,
    (SELECT MAX(last_completed_at) FROM sync_status WHERE user_id=? AND provider IN ('meta','google_ads','tiktok')) AS ads`)
    .bind(userId,userId,userId,userId).first<{sales:string|null;ads:string|null}>();
  return {sales:row?.sales||null,ads:row?.ads||null};
}
