import { database } from './client';
import { DEFAULT_DISPATCH_DAYS, REVIEW_WINDOW_DAYS, UNSENT_WINDOW_DAYS, type ShipStats, type StoreShipRow } from '../lib/store-dispatch';

// Despachos de Tiendanube y Shopify, y los envíos que salieron y no figuran entregados (también de Mercado Libre).
// Los plazos de Mercado Libre están en db/mercadolibre.ts.
const TO_SHIP="('unpacked','packed','unshipped','unfulfilled','partially_packed','partially_fulfilled','in_progress','open','pending_fulfillment','request_declined')";
const PAID="o.payment_status IN ('paid','partially_refunded') AND o.status<>'cancelled'";
const CONNECTED="EXISTS (SELECT 1 FROM integrations i WHERE i.user_id=o.user_id AND i.provider=o.provider AND i.status IN ('connected','authorized'))";
const since=(now:Date,days=REVIEW_WINDOW_DAYS)=>new Date(now.getTime()-days*86_400_000).toISOString();

export async function storeShipRows(userId:string,now=new Date(),limit=600) {
  const rows=await database().prepare(`SELECT o.provider,o.external_order_id,o.order_number,o.status,o.shipping_status,o.shipping_method,o.source_created_at,o.paid_at,o.shipped_at,(SELECT oi.name FROM order_items oi WHERE oi.user_id=o.user_id AND oi.provider=o.provider AND oi.external_order_id=o.external_order_id ORDER BY oi.id LIMIT 1) AS item_name,(SELECT COALESCE(SUM(oi.quantity),0) FROM order_items oi WHERE oi.user_id=o.user_id AND oi.provider=o.provider AND oi.external_order_id=o.external_order_id) AS items FROM orders o WHERE o.user_id=? AND o.source_created_at>=? AND o.dispatch_done_at IS NULL AND ${PAID} AND ((o.provider IN ('tiendanube','shopify') AND o.shipping_status IN ${TO_SHIP}) OR (o.provider IN ('tiendanube','mercadolibre') AND o.shipping_status='shipped' AND o.source_created_at>=?)) AND ${CONNECTED} ORDER BY o.source_created_at DESC,o.external_order_id LIMIT ?`)
    .bind(userId,since(now,UNSENT_WINDOW_DAYS),since(now),limit).all<StoreShipRow>();
  return rows.results.map(row=>({...row,items:Number(row.items||0)}));
}

// Para saber si la tienda marca sus envíos y si el correo avisa cuando llegan. Solo cuentan ventas con tiempo de sobra.
export async function shipStats(userId:string,now=new Date()):Promise<ShipStats[]> {
  const rows=await database().prepare(`SELECT o.provider,COUNT(*) FILTER (WHERE o.source_created_at<?) AS settled,COUNT(*) FILTER (WHERE o.source_created_at<? AND o.shipping_status NOT IN ${TO_SHIP}) AS sent,COUNT(*) FILTER (WHERE o.source_created_at<? AND o.shipping_status IN ('shipped','delivered')) AS arrivable,COUNT(*) FILTER (WHERE o.source_created_at<? AND o.shipping_status='delivered') AS arrived FROM orders o WHERE o.user_id=? AND o.provider IN ('tiendanube','shopify','mercadolibre') AND o.source_created_at>=? AND ${PAID} GROUP BY o.provider`)
    .bind(since(now,10),since(now,10),since(now,15),since(now,15),userId,since(now)).all<Record<keyof ShipStats,unknown>>();
  return rows.results.map(row=>({provider:row.provider as ShipStats['provider'],settled:Number(row.settled),sent:Number(row.sent),arrivable:Number(row.arrivable),arrived:Number(row.arrived)}));
}

export type DispatchSettings={days:number;mail:boolean;tips:string[]};
export async function getDispatchSettings(userId:string):Promise<DispatchSettings> {
  const row=await database().prepare('SELECT dispatch_days,dispatch_mail,dispatch_tips FROM accounts WHERE user_id=?').bind(userId).first<{dispatch_days:number|null;dispatch_mail:boolean|null;dispatch_tips:string|null}>();
  let tips:string[]=[];
  try { const value=JSON.parse(row?.dispatch_tips||'[]') as unknown;if(Array.isArray(value))tips=value.filter((item):item is string=>typeof item==='string'); } catch { /* sin tildes guardados */ }
  return {days:Number(row?.dispatch_days??DEFAULT_DISPATCH_DAYS),mail:row?.dispatch_mail!==false,tips};
}
export async function saveDispatchSettings(userId:string,change:{days?:number;mail?:boolean;tips?:string[]}) {
  await database().prepare('UPDATE accounts SET dispatch_days=COALESCE(CAST(? AS INTEGER),dispatch_days),dispatch_mail=COALESCE(CAST(? AS INTEGER)<>0,dispatch_mail),dispatch_tips=COALESCE(CAST(? AS TEXT),dispatch_tips) WHERE user_id=?')
    .bind(change.days??null,change.mail??null,change.tips?JSON.stringify(change.tips):null,userId).run();
  return getDispatchSettings(userId);
}
// «Ya la despaché» y «Ya llegó»: solo la saca de la lista de Rentia; no cambia nada en el canal.
export async function markDispatchDone(userId:string,provider:string,orderId:string,done:boolean) {
  const result=await database().prepare('UPDATE orders SET dispatch_done_at=? WHERE user_id=? AND provider=? AND external_order_id=?').bind(done?new Date().toISOString():null,userId,provider,orderId).run();
  return result.meta.changes>0;
}

export async function dispatchConnections(userId:string) {
  const rows=await database().prepare("SELECT provider,external_store_id,admin_host FROM integrations WHERE user_id=? AND provider IN ('tiendanube','shopify','mercadolibre') AND status IN ('connected','authorized') ORDER BY updated_at").bind(userId).all<{provider:'tiendanube'|'shopify'|'mercadolibre';external_store_id:string;admin_host:string|null}>();
  return new Map(rows.results.map(row=>[row.provider,{storeId:row.external_store_id,host:row.provider==='shopify'?row.external_store_id:row.admin_host}]));
}
export async function saveAdminHost(userId:string,storeId:string,host:string) {
  await database().prepare("UPDATE integrations SET admin_host=? WHERE user_id=? AND provider='tiendanube' AND external_store_id=? AND admin_host IS DISTINCT FROM ?").bind(host,userId,storeId,host).run();
}
export async function dispatchUsers() {
  const rows=await database().prepare("SELECT DISTINCT user_id FROM integrations WHERE provider IN ('tiendanube','shopify','mercadolibre') AND status IN ('connected','authorized') ORDER BY user_id").all<{user_id:string}>();
  return rows.results.map(row=>row.user_id);
}
