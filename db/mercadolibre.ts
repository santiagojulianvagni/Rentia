import {SYNCED_STOCK_SQL} from '../lib/direct-stock';
import {database} from './client';
import type {MercadoLibreNotice} from '../lib/mercadolibre';
import type {MeliOrder} from '../lib/mercadolibre-data';
import {allowedOrderIds,type SyncedProduct} from './database';
import {ITEM_COST_JOINS,ITEM_COST_MISSING_SQL} from '../lib/commerce-queries';
import {nextFeeRecord,type FeeObservation,type FeeRow} from '../lib/meli-listing-fees';


// Single-use consumption is one statement, including expiry and tenant checks.
export async function consumeMercadoLibreState(state:string,userId:string) {
  return database().prepare("DELETE FROM oauth_states WHERE state=? AND provider='mercadolibre' AND user_id=? AND expires_at>? RETURNING user_id")
    .bind(state,userId,new Date().toISOString()).first<{user_id:string}>();
}

export async function saveMercadoLibreConnection(input:{userId:string;sellerId:string;encryptedToken:string;iv:string;scopes:string}) {
  const now=new Date().toISOString();
  // A seller cannot silently move between tenants, and reconnecting a different
  // seller cannot mix that seller's history into an existing Rentia store.
  // connected_at es la última conexión: con ella se reintenta la factura y se borra el aviso de ventas sin aviso.
  const saved=await database().prepare("INSERT INTO integrations (user_id,provider,external_store_id,encrypted_access_token,token_iv,scopes,status,connected_at,updated_at) SELECT ?,'mercadolibre',?,?,?,?, 'authorized',?,? WHERE NOT EXISTS (SELECT 1 FROM integrations WHERE provider='mercadolibre' AND status<>'disconnected' AND ((external_store_id=? AND user_id<>?) OR (user_id=? AND external_store_id<>?))) ON CONFLICT(user_id,provider,external_store_id) DO UPDATE SET encrypted_access_token=excluded.encrypted_access_token,token_iv=excluded.token_iv,scopes=excluded.scopes,status=CASE WHEN integrations.status='connected' THEN 'connected' ELSE 'authorized' END,connected_at=excluded.connected_at,updated_at=excluded.updated_at")
    .bind(input.userId,input.sellerId,input.encryptedToken,input.iv,input.scopes,now,now,input.sellerId,input.userId,input.userId,input.sellerId).run();
  return Number(saved.meta.changes||0)>0;
}

export async function enqueueMercadoLibreNotice(notice:MercadoLibreNotice) {
  const now=new Date().toISOString();
  const eventKey=`mercadolibre:${notice.sellerId}:${notice.topic}:${notice.id}`;
  // Public notifications are hints, not trusted financial data. Persist only
  // minimal metadata for already authorized sellers. The consumer must GET
  // the allowlisted resource with that seller's token and verify ownership.
  // No network fetch or business-data mutation runs on this public endpoint.
  // A seller holds at most MELI_PENDING_EVENTS_CAP unresolved notices: anything above that is
  // dropped (the periodic update windows still pick those sales up), so forged notices cannot
  // grow the shared table or queue unbounded upstream work.
  const inserted=await database().prepare("INSERT INTO webhook_events (provider,event_key,user_id,external_store_id,event_type,resource_id,payload_json,status,received_at,updated_at) SELECT 'mercadolibre',?,i.user_id,i.external_store_id,?,?,?,'pending',?,? FROM integrations i WHERE i.provider='mercadolibre' AND i.external_store_id=? AND i.status IN ('authorized','connected') AND NOT EXISTS (SELECT 1 FROM webhook_events e WHERE e.provider=i.provider AND e.user_id=i.user_id AND e.resource_id=? AND e.status='pending') AND (SELECT COUNT(*) FROM webhook_events p WHERE p.user_id=i.user_id AND p.provider=i.provider AND p.status IN ('pending','failed','processing'))<? LIMIT 1 ON CONFLICT DO NOTHING RETURNING user_id")
    .bind(eventKey,notice.topic,notice.resource,JSON.stringify(notice),now,now,notice.sellerId,notice.resource,MELI_PENDING_EVENTS_CAP).first<{user_id:string}>();
  return inserted?.user_id||null;
}
export const MELI_PENDING_EVENTS_CAP=300;

// Resolved notices (processed, ignored, or failed for good) are only kept for a while.
export async function pruneMeliWebhookEvents(now=Date.now(),days=30) {
  const cutoff=new Date(now-days*86400000).toISOString();
  const result=await database().prepare("DELETE FROM webhook_events WHERE provider='mercadolibre' AND status IN ('processed','ignored','failed') AND updated_at<?").bind(cutoff).run();
  return Number(result.meta.changes||0);
}

export type MeliCredentials={id:number;user_id:string;external_store_id:string;encrypted_access_token:string;token_iv:string;status:string;connected_at:string};
export async function getMeliCredentials(userId:string) {
  return database().prepare("SELECT id,user_id,external_store_id,encrypted_access_token,token_iv,status,connected_at FROM integrations WHERE user_id=? AND provider='mercadolibre' AND status IN ('authorized','connected') LIMIT 1").bind(userId).first<MeliCredentials>();
}
export async function replaceMeliCredentials(previous:MeliCredentials,encryptedToken:string,iv:string) {
  const result=await database().prepare("UPDATE integrations SET encrypted_access_token=?,token_iv=?,updated_at=? WHERE id=? AND user_id=? AND provider='mercadolibre' AND external_store_id=? AND encrypted_access_token=? AND token_iv=? AND status IN ('authorized','connected')")
    .bind(encryptedToken,iv,new Date().toISOString(),previous.id,previous.user_id,previous.external_store_id,previous.encrypted_access_token,previous.token_iv).run();
  return Number(result.meta.changes)>0;
}
export async function requireMeliReauthorization(previous:MeliCredentials) {
  await database().prepare("UPDATE integrations SET status='reauthorization_required',updated_at=? WHERE id=? AND user_id=? AND provider='mercadolibre' AND encrypted_access_token=? AND token_iv=? AND status IN ('authorized','connected')")
    .bind(new Date().toISOString(),previous.id,previous.user_id,previous.encrypted_access_token,previous.token_iv).run();
}

// Every business write is fenced by the tenant's active import lease and seller
// connection. A late/timed-out worker cannot overwrite a newer worker's data.
const writeGuard="EXISTS (SELECT 1 FROM sync_jobs j JOIN integrations i ON i.user_id=j.user_id AND i.provider=j.provider WHERE j.user_id=? AND j.provider='mercadolibre' AND j.lease_token=? AND j.lease_expires_at>? AND i.external_store_id=? AND i.status IN ('authorized','connected'))";
function guardValues(userId:string,lease:string,sellerId:string) { return [userId,lease,Date.now(),sellerId]; }
export async function saveMeliOrder(userId:string,sellerId:string,lease:string,order:MeliOrder) {
  if(!(await allowedOrderIds(userId,'mercadolibre',[{externalId:order.externalId,createdAt:order.createdAt}])).has(order.externalId))return false;
  const now=new Date().toISOString(),guard=guardValues(userId,lease,sellerId);
  const accepted="EXISTS (SELECT 1 FROM orders o WHERE o.user_id=? AND o.provider='mercadolibre' AND o.external_order_id=? AND o.source_updated_at IS NOT DISTINCT FROM ? AND o.synced_at=?)";
  const statements=[database().prepare(`INSERT INTO orders (user_id,provider,external_order_id,order_number,currency,status,payment_status,payment_method,payment_type,payment_installments,shipping_status,source_shipping_cost,source_commission_cost,source_commission_checked_at,total,subtotal,discount,source_created_at,source_updated_at,synced_at) SELECT ?,'mercadolibre',?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,? WHERE ${writeGuard} ON CONFLICT(user_id,provider,external_order_id) DO UPDATE SET order_number=excluded.order_number,currency=excluded.currency,status=excluded.status,payment_status=excluded.payment_status,payment_method=excluded.payment_method,payment_type=excluded.payment_type,payment_installments=excluded.payment_installments,shipping_status=excluded.shipping_status,source_shipping_cost=excluded.source_shipping_cost,source_commission_cost=excluded.source_commission_cost,source_commission_checked_at=excluded.source_commission_checked_at,total=excluded.total,subtotal=excluded.subtotal,discount=excluded.discount,source_updated_at=excluded.source_updated_at,synced_at=excluded.synced_at WHERE orders.source_updated_at IS NULL OR excluded.source_updated_at>=orders.source_updated_at`)
    .bind(userId,order.externalId,order.number,order.currency,order.status,order.paymentStatus,order.paymentMethod,order.paymentType,order.paymentInstallments,order.shippingStatus,order.shippingCost,order.commissionCost,now,order.total,order.subtotal,order.discount,order.createdAt,order.updatedAt,now,...guard),
    database().prepare(`DELETE FROM order_items WHERE user_id=? AND provider='mercadolibre' AND external_order_id=? AND ${writeGuard} AND ${accepted}`).bind(userId,order.externalId,...guard,userId,order.externalId,order.updatedAt,now)];
  for(const item of order.items)statements.push(database().prepare(`INSERT INTO order_items (user_id,provider,external_order_id,external_line_id,external_product_id,external_variant_id,name,sku,quantity,unit_price,unit_cost) SELECT ?,'mercadolibre',?,?,?,?,?,?,?,?,? WHERE ${writeGuard} AND ${accepted}`)
    .bind(userId,order.externalId,item.externalLineId,item.productId,item.variantId,item.name,item.sku,item.quantity,item.unitPrice,item.unitCost,...guard,userId,order.externalId,order.updatedAt,now));
  const result=await database().batch(statements);
  if(order.postSale)await database().prepare(`UPDATE orders SET meli_post_sale_json=?,meli_post_sale_checked_at=? WHERE user_id=? AND provider='mercadolibre' AND external_order_id=? AND ${writeGuard} AND ${accepted}`).bind(JSON.stringify(order.postSale),now,userId,order.externalId,...guard,userId,order.externalId,order.updatedAt,now).run();
  // Zero changes may mean a stale API version. Lease checks are performed by
  // the caller's subsequent checkpoint, and no partial lines/costs are written.
  return Number(result[0].meta.changes)>0;
}
export async function getMeliOrderPostSale(userId:string,id:string) {
  return database().prepare("SELECT meli_post_sale_json,meli_post_sale_checked_at FROM orders WHERE user_id=? AND provider='mercadolibre' AND external_order_id=?").bind(userId,id).first<{meli_post_sale_json:string|null;meli_post_sale_checked_at:string|null}>();
}
export async function saveMeliProduct(userId:string,sellerId:string,lease:string,product:SyncedProduct) {
  const now=new Date().toISOString(),guard=guardValues(userId,lease,sellerId);
  const statements=[database().prepare(`INSERT INTO products (user_id,provider,external_product_id,name,image_url,published,source_created_at,source_updated_at,synced_at) SELECT ?,'mercadolibre',?,?,?,?,?,?,? WHERE ${writeGuard} ON CONFLICT(user_id,provider,external_product_id) DO UPDATE SET name=excluded.name,image_url=excluded.image_url,published=excluded.published,source_updated_at=excluded.source_updated_at,synced_at=excluded.synced_at WHERE products.source_updated_at IS NULL OR excluded.source_updated_at>=products.source_updated_at`)
    .bind(userId,product.externalId,product.name,product.imageUrl,product.published?1:0,product.createdAt,product.updatedAt,now,...guard)];
  for(const variant of product.variants)statements.push(database().prepare(`INSERT INTO product_variants (user_id,provider,external_product_id,external_variant_id,sku,price,cost,stock,source_stock,stock_management,synced_at,stock_places,variant_name) SELECT ?,'mercadolibre',?,?,?,?,0,?,?,?,?,?::jsonb,? WHERE ${writeGuard} AND EXISTS (SELECT 1 FROM products p WHERE p.user_id=? AND p.provider='mercadolibre' AND p.external_product_id=? AND p.synced_at=?) ON CONFLICT(user_id,provider,external_variant_id) DO UPDATE SET sku=excluded.sku,price=excluded.price,${SYNCED_STOCK_SQL},stock_management=excluded.stock_management,stock_places=excluded.stock_places,variant_name=COALESCE(excluded.variant_name,product_variants.variant_name),synced_at=excluded.synced_at`)
    .bind(userId,product.externalId,variant.externalId,variant.sku,variant.price,variant.stock,variant.stock,variant.stockManagement?1:0,now,variant.places?.length?JSON.stringify(variant.places):null,variant.name||null,...guard,userId,product.externalId,now));
  await database().batch(statements);
}
export async function completeMeliImport(userId:string,sellerId:string,lease:string) {
  await database().prepare(`UPDATE integrations SET status='connected',updated_at=? WHERE user_id=? AND provider='mercadolibre' AND external_store_id=? AND status IN ('authorized','connected') AND ${writeGuard}`)
    .bind(new Date().toISOString(),userId,sellerId,...guardValues(userId,lease,sellerId)).run();
}
export async function meliCounts(userId:string) {
  const row=await database().prepare("SELECT (SELECT COUNT(*) FROM orders WHERE user_id=? AND provider='mercadolibre') AS orders,(SELECT COUNT(*) FROM products WHERE user_id=? AND provider='mercadolibre') AS products,(SELECT COUNT(*) FROM webhook_events WHERE user_id=? AND provider='mercadolibre' AND status IN ('pending','processing','failed')) AS \"pendingEvents\"")
    .bind(userId,userId,userId).first<{orders:number;products:number;pendingEvents:number}>();
  return row||{orders:0,products:0,pendingEvents:0};
}
export async function meliOrdersMissingCosts(userId:string) {
  const rows=await database().prepare(`SELECT external_order_id FROM orders o WHERE user_id=? AND provider='mercadolibre' AND ((payment_status='paid' AND status<>'cancelled' AND (source_shipping_cost IS NULL OR source_commission_cost IS NULL OR EXISTS (SELECT 1 FROM order_items oi ${ITEM_COST_JOINS} WHERE oi.user_id=o.user_id AND oi.provider=o.provider AND oi.external_order_id=o.external_order_id AND ${ITEM_COST_MISSING_SQL}))) OR (CASE WHEN jsonb_typeof(meli_post_sale_json::jsonb->'claims')='array' THEN jsonb_array_length(meli_post_sale_json::jsonb->'claims') ELSE 0 END)>0 OR payment_status IN ('refunded','partially_refunded','charged_back')) AND (source_commission_checked_at IS NULL OR source_commission_checked_at<?) ORDER BY source_commission_checked_at,source_created_at LIMIT 2`)
    .bind(userId,new Date(Date.now()-24*60*60*1000).toISOString()).all<{external_order_id:string}>();
  return rows.results.map(row=>row.external_order_id);
}
export async function queueMeliShipmentOrders(userId:string,sellerId:string,lease:string,eventId:number,ids:string[]) {
  // A shipment may have many orders. Durable fan-out, not one unbounded network
  // loop, lets each order finish under a separate request's execution budget.
  const now=new Date().toISOString();
  await database().prepare(`INSERT INTO webhook_events (provider,event_key,user_id,external_store_id,event_type,resource_id,payload_json,status,received_at,updated_at) SELECT 'mercadolibre',?||ids.value,?,?,'orders_v2','/orders/'||ids.value,'{}','pending',?,? FROM jsonb_array_elements_text(?::jsonb) AS ids(value) WHERE ${writeGuard} ON CONFLICT DO NOTHING`)
    .bind(`mercadolibre:shipment:${eventId}:`,userId,sellerId,now,now,JSON.stringify(ids),...guardValues(userId,lease,sellerId)).run();
}
export async function getMeliProgress(userId:string) {
  return database().prepare("SELECT state_json,updated_at,CASE WHEN lease_token IS NOT NULL THEN lease_expires_at ELSE 0 END AS lease_expires_at FROM sync_jobs WHERE user_id=? AND provider='mercadolibre'").bind(userId).first<{state_json:string;updated_at:string;lease_expires_at:number}>();
}
export async function meliUsersForReconciliation(staleBefore:string,limit=5) {
  const rows=await database().prepare("SELECT i.user_id FROM integrations i LEFT JOIN sync_status s ON s.user_id=i.user_id AND s.provider=i.provider LEFT JOIN sync_jobs j ON j.user_id=i.user_id AND j.provider=i.provider WHERE i.provider='mercadolibre' AND i.status IN ('authorized','connected') AND (s.last_completed_at IS NULL OR s.last_completed_at<? OR (j.state_json::jsonb->>'phase')<>'done' OR EXISTS (SELECT 1 FROM webhook_events e WHERE e.user_id=i.user_id AND e.provider=i.provider AND e.status IN ('pending','failed','processing') AND (e.next_retry_at IS NULL OR e.next_retry_at<=?))) GROUP BY i.user_id ORDER BY MIN(COALESCE(s.last_started_at,s.last_completed_at,'')) LIMIT ?")
    .bind(staleBefore,new Date().toISOString(),limit).all<{user_id:string}>();
  return rows.results.map(row=>row.user_id);
}
export type MeliEvent={id:number;event_type:string;resource_id:string;external_store_id:string;attempts:number;updated_at:string};
export async function claimMeliEvent(userId:string,sellerId:string) {
  const now=new Date().toISOString(),stale=new Date(Date.now()-10*60*1000).toISOString();
  return database().prepare("UPDATE webhook_events SET status='processing',attempts=attempts+1,updated_at=? WHERE id=(SELECT id FROM webhook_events WHERE user_id=? AND provider='mercadolibre' AND external_store_id=? AND ((status IN ('pending','failed') AND (next_retry_at IS NULL OR next_retry_at<=?)) OR (status='processing' AND updated_at<?)) ORDER BY received_at,id LIMIT 1) RETURNING id,event_type,resource_id,external_store_id,attempts,updated_at")
    .bind(now,userId,sellerId,now,stale).first<MeliEvent>();
}
export async function finishMeliEvent(userId:string,event:MeliEvent,status:'processed'|'failed'|'ignored',error:string|null=null,retrySeconds=30) {
  const now=new Date().toISOString();
  await database().prepare("UPDATE webhook_events SET status=?,last_error=?,next_retry_at=?,processed_at=?,updated_at=? WHERE id=? AND user_id=? AND provider='mercadolibre' AND status='processing' AND updated_at=?")
    .bind(status,error,status==='failed'?new Date(Date.now()+retrySeconds*1000).toISOString():null,status==='failed'?null:now,now,event.id,userId,event.updated_at).run();
  if(status==='processed')await database().prepare("UPDATE sync_status SET webhook_status='active',last_webhook_at=?,webhook_error=NULL WHERE user_id=? AND provider='mercadolibre'").bind(now,userId).run();
}

// Despachos: lo que dijo Mercado Libre del envío de cada venta la última vez que se consultó.
export type MeliShippingInfo={shipmentId:string;substatus:string|null;shipBy:string|null;sla:string|null;pending:boolean};
export async function saveMeliShipping(userId:string,sellerId:string,lease:string,orderId:string,info:MeliShippingInfo) {
  await database().prepare(`UPDATE orders SET meli_shipment_id=?,meli_ship_substatus=?,meli_ship_by=?,meli_ship_sla=?,meli_ship_pending=?,meli_ship_checked_at=? WHERE user_id=? AND provider='mercadolibre' AND external_order_id=? AND ${writeGuard}`)
    .bind(info.shipmentId,info.substatus,info.shipBy,info.sla,info.pending?1:0,new Date().toISOString(),userId,orderId,...guardValues(userId,lease,sellerId)).run();
}
// Una venta que ya no se puede consultar (no existe o no es del vendedor) no se reintenta enseguida.
export async function markMeliShippingChecked(userId:string,orderId:string) {
  await database().prepare("UPDATE orders SET meli_ship_pending=0,meli_ship_checked_at=? WHERE user_id=? AND provider='mercadolibre' AND external_order_id=?").bind(new Date().toISOString(),userId,orderId).run();
}
// Ventas cuyo plazo hay que (re)consultar: las que están por despachar y nunca se miraron, o las
// pendientes cuyo dato tiene más de unas horas (Mercado Libre puede correr el plazo hasta el día anterior).
export async function meliShippingToRefresh(userId:string,limit=3,staleHours=6) {
  const now=Date.now();
  const rows=await database().prepare("SELECT external_order_id FROM orders WHERE user_id=? AND provider='mercadolibre' AND status<>'cancelled' AND source_created_at>? AND ((meli_ship_checked_at IS NULL AND shipping_status IN ('ready_to_ship','handling','pending')) OR (meli_ship_pending=1 AND meli_ship_checked_at<?)) ORDER BY meli_ship_checked_at NULLS FIRST,source_created_at DESC LIMIT ?")
    .bind(userId,new Date(now-45*86400000).toISOString(),new Date(now-staleHours*3600000).toISOString(),limit).all<{external_order_id:string}>();
  return rows.results.map(row=>row.external_order_id);
}
export type MeliDispatchRow={meli_shipment_id:string|null;external_order_id:string;order_number:string|null;meli_ship_by:string|null;meli_ship_sla:string|null;meli_ship_substatus:string|null;item_name:string|null;items:number};
export async function meliDispatchRows(userId:string,limit=200) {
  const rows=await database().prepare("SELECT o.external_order_id,o.order_number,o.meli_shipment_id,o.meli_ship_by,o.meli_ship_sla,o.meli_ship_substatus,(SELECT oi.name FROM order_items oi WHERE oi.user_id=o.user_id AND oi.provider=o.provider AND oi.external_order_id=o.external_order_id ORDER BY oi.id LIMIT 1) AS item_name,(SELECT COALESCE(SUM(oi.quantity),0) FROM order_items oi WHERE oi.user_id=o.user_id AND oi.provider=o.provider AND oi.external_order_id=o.external_order_id) AS items FROM orders o WHERE o.user_id=? AND o.provider='mercadolibre' AND o.meli_ship_pending=1 AND o.status<>'cancelled' ORDER BY o.meli_ship_by NULLS LAST,o.external_order_id LIMIT ?")
    .bind(userId,limit).all<MeliDispatchRow>();
  return rows.results.map(row=>({...row,items:Number(row.items||0)}));
}
export async function meliConnectedUsers() {
  const rows=await database().prepare("SELECT DISTINCT user_id FROM integrations WHERE provider='mercadolibre' AND status IN ('authorized','connected')").all<{user_id:string}>();
  return rows.results.map(row=>row.user_id);
}

// Reputación: una fila por tienda, con lo mínimo que hace falta para la tarjeta.
export type MeliReputationRow={seller_id:string;site_id:string|null;reputation_json:string|null;error:string|null;checked_at:string};
export async function getMeliReputation(userId:string) {
  return database().prepare('SELECT seller_id,site_id,reputation_json,error,checked_at FROM meli_reputation WHERE user_id=?').bind(userId).first<MeliReputationRow>();
}
export async function saveMeliReputation(userId:string,sellerId:string,lease:string,input:{siteId:string|null;reputationJson:string|null;error:string|null}) {
  // Un error no borra la última reputación conocida: solo anota cuándo se intentó.
  await database().prepare(`INSERT INTO meli_reputation (user_id,seller_id,site_id,reputation_json,error,checked_at) SELECT ?,?,?,?,?,? WHERE ${writeGuard} ON CONFLICT(user_id) DO UPDATE SET seller_id=excluded.seller_id,site_id=COALESCE(excluded.site_id,meli_reputation.site_id),reputation_json=CASE WHEN excluded.error IS NULL OR meli_reputation.seller_id<>excluded.seller_id THEN excluded.reputation_json ELSE meli_reputation.reputation_json END,error=excluded.error,checked_at=excluded.checked_at`)
    .bind(userId,sellerId,input.siteId,input.reputationJson,input.error,new Date().toISOString(),...guardValues(userId,lease,sellerId)).run();
}

// Regla de envío gratis obligatorio de Mercado Libre (una por sitio, igual para todas las tiendas).
export type MeliShippingRule={site_id:string;free_shipping_threshold:number;previous_threshold:number|null;status:'confirmado'|'dudoso';checked_at:string;changed_at:string|null;note:string|null};
export async function getMeliShippingRule(siteId='MLA') {
  const row=await database().prepare('SELECT site_id,free_shipping_threshold,previous_threshold,status,checked_at,changed_at,note FROM meli_shipping_rules WHERE site_id=?').bind(siteId).first<MeliShippingRule>();
  return row?{...row,free_shipping_threshold:Number(row.free_shipping_threshold),previous_threshold:row.previous_threshold===null?null:Number(row.previous_threshold)}:null;
}
export async function saveMeliShippingRule(rule:MeliShippingRule) {
  await database().prepare('INSERT INTO meli_shipping_rules (site_id,free_shipping_threshold,previous_threshold,status,checked_at,changed_at,note) VALUES (?,?,?,?,?,?,?) ON CONFLICT(site_id) DO UPDATE SET free_shipping_threshold=excluded.free_shipping_threshold,previous_threshold=excluded.previous_threshold,status=excluded.status,checked_at=excluded.checked_at,changed_at=excluded.changed_at,note=excluded.note')
    .bind(rule.site_id,rule.free_shipping_threshold,rule.previous_threshold,rule.status,rule.checked_at,rule.changed_at,rule.note).run();
}
// Publicaciones de Mercado Libre de una tienda con precio cerca de un monto: para comparar con la marca
// "envío gratis obligatorio" que pone Mercado Libre en cada una.
export async function meliItemsNearPrice(userId:string,price:number,each=3) {
  const query="SELECT external_product_id AS id,MAX(price) AS price FROM product_variants WHERE user_id=? AND provider='mercadolibre' AND price>0 GROUP BY external_product_id HAVING MAX(price)";
  const [below,above]=await Promise.all([
    database().prepare(`${query}<? AND MAX(price)>=? ORDER BY MAX(price) DESC LIMIT ?`).bind(userId,price,price*0.5,each).all<{id:string;price:number}>(),
    database().prepare(`${query}>=? AND MAX(price)<=? ORDER BY MAX(price) ASC LIMIT ?`).bind(userId,price,price*2,each).all<{id:string;price:number}>(),
  ]);
  return [...below.results,...above.results].map(row=>({id:String(row.id),price:Number(row.price)}));
}
// Ventas de Mercado Libre con reclamo, cancelación o reembolso desde una fecha: las que mueven la
// reputación ("Qué ventas te bajaron"). Solo lee la base.
export async function meliReputationSales(userId:string,since:string,limit=60) {
  const rows=await database().prepare("SELECT o.external_order_id,o.order_number,o.status,o.payment_status,o.total,o.source_created_at,o.meli_post_sale_json,(SELECT oi.name FROM order_items oi WHERE oi.user_id=o.user_id AND oi.provider=o.provider AND oi.external_order_id=o.external_order_id ORDER BY oi.id LIMIT 1) AS item_name FROM orders o WHERE o.user_id=? AND o.provider='mercadolibre' AND o.source_created_at>=? AND ((o.status='cancelled' AND o.payment_status IN ('paid','refunded','partially_refunded','charged_back')) OR o.payment_status IN ('refunded','partially_refunded','charged_back') OR (CASE WHEN o.meli_post_sale_json IS NOT NULL AND jsonb_typeof(o.meli_post_sale_json::jsonb->'claims')='array' THEN jsonb_array_length(o.meli_post_sale_json::jsonb->'claims') ELSE 0 END)>0) ORDER BY o.source_created_at DESC LIMIT ?")
    .bind(userId,since,limit).all<{external_order_id:string;order_number:string|null;status:string;payment_status:string;total:number;source_created_at:string;meli_post_sale_json:string|null;item_name:string|null}>();
  return rows.results;
}

// Tarifas y "Avisame" de las publicaciones (tabla meli_listing_fees, ver lib/meli-listing-fees.ts).
const FEE_COLUMNS='item_id,listing_type,category_id,price,fee_rate,fee_checked_at,previous_fee_rate,fee_changed_at,notify,last_state,state_at';
export async function getMeliListingFees(userId:string) {
  const rows=await database().prepare(`SELECT ${FEE_COLUMNS} FROM meli_listing_fees WHERE user_id=? ORDER BY item_id`).bind(userId).all<FeeRow>();
  return rows.results.map(row=>({...row,notify:Boolean(row.notify)}));
}
// Guarda la tarifa que se vio recién; si Mercado Libre cambió el % para el mismo tipo y categoría,
// queda anotado el anterior y la fecha del cambio. Devuelve si cambió.
export async function saveMeliListingFee(userId:string,seen:FeeObservation,now=new Date().toISOString()) {
  const prev=await database().prepare(`SELECT ${FEE_COLUMNS} FROM meli_listing_fees WHERE user_id=? AND item_id=?`).bind(userId,seen.item).first<FeeRow>();
  const next=nextFeeRecord(prev||null,seen,now);
  await database().prepare('INSERT INTO meli_listing_fees (user_id,item_id,listing_type,category_id,price,fee_rate,fee_checked_at,previous_fee_rate,fee_changed_at) VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT (user_id,item_id) DO UPDATE SET listing_type=excluded.listing_type,category_id=excluded.category_id,price=excluded.price,fee_rate=excluded.fee_rate,fee_checked_at=excluded.fee_checked_at,previous_fee_rate=excluded.previous_fee_rate,fee_changed_at=excluded.fee_changed_at')
    .bind(userId,seen.item,next.listing_type,next.category_id,next.price,next.fee_rate,next.fee_checked_at,next.previous_fee_rate,next.fee_changed_at).run();
  return next;
}
// "Avisame" de una publicación ('*' = todas).
export async function setMeliListingNotify(userId:string,item:string,notify:boolean) {
  await database().prepare('INSERT INTO meli_listing_fees (user_id,item_id,notify) VALUES (?,?,?) ON CONFLICT (user_id,item_id) DO UPDATE SET notify=excluded.notify').bind(userId,item,notify).run();
}
// De a 200 por consulta (la primera vez puede haber cientos de publicaciones).
export async function saveMeliListingStates(userId:string,states:Array<{id:string;state:string}>,now=new Date().toISOString()) {
  for(let start=0;start<states.length;start+=200){
    const chunk=states.slice(start,start+200);
    await database().prepare(`INSERT INTO meli_listing_fees (user_id,item_id,last_state,state_at) VALUES ${chunk.map(()=>'(?,?,?,?)').join(',')} ON CONFLICT (user_id,item_id) DO UPDATE SET last_state=excluded.last_state,state_at=excluded.state_at`).bind(...chunk.flatMap(item=>[userId,item.id,item.state,now])).run();
  }
}
// Una publicación que no se pudo leer (no es de la cuenta, se borró, etc.): queda como revisada hoy, así no
// vuelve a gastar el cupo diario de consultas todos los días. No toca la tarifa guardada.
export async function markMeliListingChecked(userId:string,item:string,now=new Date().toISOString()) {
  await database().prepare('INSERT INTO meli_listing_fees (user_id,item_id,fee_checked_at) VALUES (?,?,?) ON CONFLICT (user_id,item_id) DO UPDATE SET fee_checked_at=excluded.fee_checked_at').bind(userId,item,now).run();
}
// "Avisame" solo de publicaciones de la tienda: las sincronizadas o las que tuvieron ventas.
export async function meliItemBelongsToUser(userId:string,item:string) {
  const row=await database().prepare("SELECT 1 AS found FROM product_variants WHERE user_id=? AND provider='mercadolibre' AND (external_product_id=? OR external_variant_id=? OR external_variant_id LIKE ?) UNION ALL SELECT 1 FROM order_items WHERE user_id=? AND provider='mercadolibre' AND external_product_id=? LIMIT 1")
    .bind(userId,item,item,`${item}:%`,userId,item).first<{found:number}>();
  return Boolean(row);
}
export const MAX_MELI_LISTING_WATCHES=500;
export async function countMeliListingWatches(userId:string) {
  const row=await database().prepare('SELECT COUNT(*) AS total FROM meli_listing_fees WHERE user_id=? AND notify=1').bind(userId).first<{total:number|string}>();
  return Number(row?.total||0);
}
// Tiendas con Mercado Libre para la revisión diaria de tarifas: primero las que hace más tiempo que no se
// revisan (nunca, primero), así el tope de tiempo de cada día no deja siempre afuera a las mismas.
export async function meliUsersForListingFees() {
  const rows=await database().prepare("SELECT i.user_id FROM integrations i LEFT JOIN meli_listing_fees f ON f.user_id=i.user_id WHERE i.provider='mercadolibre' AND i.status IN ('authorized','connected') GROUP BY i.user_id ORDER BY MAX(f.fee_checked_at) NULLS FIRST,i.user_id").all<{user_id:string}>();
  return rows.results.map(row=>String(row.user_id));
}
// Publicaciones a las que les toca revisar la tarifa: las que tienen "Avisame" y las más vendidas
// desde una fecha, sin revisar desde staleBefore.
export async function meliListingsToCheck(userId:string,since:string,staleBefore:string,limit=25) {
  const rows=await database().prepare("SELECT x.item FROM (SELECT oi.external_product_id AS item,SUM(oi.quantity) AS units FROM order_items oi JOIN orders o ON o.user_id=oi.user_id AND o.provider=oi.provider AND o.external_order_id=oi.external_order_id WHERE oi.user_id=? AND oi.provider='mercadolibre' AND o.source_created_at>=? AND oi.external_product_id IS NOT NULL GROUP BY oi.external_product_id UNION ALL SELECT item_id,1000000000 FROM meli_listing_fees WHERE user_id=? AND notify=1 AND item_id<>'*') x LEFT JOIN meli_listing_fees f ON f.user_id=? AND f.item_id=x.item WHERE x.item ~ '^[A-Z]{3}[0-9]+$' AND (f.fee_checked_at IS NULL OR f.fee_checked_at<?) GROUP BY x.item ORDER BY MAX(x.units) DESC,x.item LIMIT ?")
    .bind(userId,since,userId,userId,staleBefore,limit).all<{item:string}>();
  return rows.results.map(row=>String(row.item));
}
// Tiendas con algún "Avisame" prendido y Mercado Libre conectado; primero las que hace más tiempo que no se
// revisan (con tope de tiempo, las que no entran hoy van primeras mañana).
export async function meliListingWatchUsers() {
  const rows=await database().prepare("SELECT f.user_id FROM meli_listing_fees f WHERE f.notify=1 AND EXISTS (SELECT 1 FROM integrations i WHERE i.user_id=f.user_id AND i.provider='mercadolibre' AND i.status IN ('authorized','connected')) GROUP BY f.user_id ORDER BY (SELECT MAX(g.state_at) FROM meli_listing_fees g WHERE g.user_id=f.user_id) NULLS FIRST,f.user_id").all<{user_id:string}>();
  return rows.results.map(row=>String(row.user_id));
}
