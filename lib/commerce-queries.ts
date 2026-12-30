import {ARGENTINA_DAY_SQL} from './local-date';
// Every read is tenant-scoped. Batch size bounds memory, not the total history.
// Retired Mercado Libre variations can survive in orders after the publication
// becomes a single-variant item. Inherit only that exact publication's base cost,
// never a different live variation, product, provider, or tenant.
// Mismo producto en otra tienda: si una variante no tiene costo propio, se usa el del mismo SKU en
// otra tienda de la cuenta (primero el manual). Así el costo se carga una sola vez.
export function SKU_COST_LOOKUP(provider:string,sku:string,user:string) {
  return `SELECT s.id,s.manual_cost,s.cost FROM product_variants s WHERE s.user_id=${user} AND ${sku} IS NOT NULL AND s.sku=${sku} AND s.provider<>${provider} AND (s.manual_cost IS NOT NULL OR s.cost>0) ORDER BY (COALESCE(s.manual_cost,s.cost,0)<=0),(s.manual_cost IS NULL),s.id DESC LIMIT 1`;
}
// pc: el costo que tenía el producto cuando se hizo la venta, si después cambió con una importación (product_cost_periods).
// Se busca en la misma variante de la que sale el costo de hoy. Necesita la orden con el alias o.
export const ITEM_COST_JOINS=`LEFT JOIN product_variants pv ON pv.user_id=oi.user_id AND pv.provider=COALESCE(oi.source_provider,oi.provider) AND pv.external_variant_id=oi.external_variant_id AND (oi.external_product_id IS NULL OR pv.external_product_id=oi.external_product_id)
  LEFT JOIN product_variants base ON oi.provider='mercadolibre' AND pv.id IS NULL AND base.user_id=oi.user_id AND base.provider=oi.provider AND base.external_product_id=oi.external_product_id AND base.external_variant_id=oi.external_product_id
  LEFT JOIN order_item_cost_overrides oc ON oc.user_id=oi.user_id AND oc.provider=oi.provider AND oc.external_order_id=oi.external_order_id AND oc.external_line_id=oi.external_line_id
  LEFT JOIN LATERAL (${SKU_COST_LOOKUP('COALESCE(oi.source_provider,oi.provider)',"COALESCE(NULLIF(pv.sku,''),NULLIF(oi.sku,''))",'oi.user_id')}) sk ON TRUE
  LEFT JOIN LATERAL (SELECT c.cost FROM product_cost_periods c WHERE c.user_id=oi.user_id AND c.variant_id=CASE WHEN pv.manual_cost IS NOT NULL OR pv.cost>0 THEN pv.id WHEN base.manual_cost IS NOT NULL OR base.cost>0 THEN base.id ELSE sk.id END AND c.until_at>o.source_created_at ORDER BY c.until_at LIMIT 1) pc ON TRUE`;
export const ITEM_UNIT_COST_SQL='COALESCE(oc.unit_cost,pc.cost,pv.manual_cost,NULLIF(pv.cost,0),base.manual_cost,NULLIF(base.cost,0),sk.manual_cost,NULLIF(sk.cost,0),oi.unit_cost,0)';
export const ITEM_COST_SOURCE_SQL="CASE WHEN oc.unit_cost IS NOT NULL THEN 'orden_manual' WHEN pc.cost IS NOT NULL THEN 'anterior' WHEN pv.manual_cost IS NOT NULL THEN 'manual' WHEN pv.cost>0 THEN 'tiendanube' WHEN base.manual_cost IS NOT NULL OR base.cost>0 THEN 'publicacion' WHEN sk.manual_cost IS NOT NULL OR sk.cost>0 THEN 'mismo_sku' WHEN oi.unit_cost>0 THEN 'orden' ELSE 'sin_costo' END";
// Costo del producto ignorando los ceros cargados (para la pérdida de un reembolso con producto no recuperado:
// un cero manual en una variante no puede dejar la pérdida en $ 0 si el mismo producto tiene costo).
export const ITEM_POSITIVE_COST_SQL='COALESCE(NULLIF(oc.unit_cost,0),pc.cost,NULLIF(pv.manual_cost,0),NULLIF(pv.cost,0),NULLIF(base.manual_cost,0),NULLIF(base.cost,0),NULLIF(sk.manual_cost,0),NULLIF(sk.cost,0),NULLIF(oi.unit_cost,0),0)';
export const ITEM_COST_MISSING_SQL='oc.unit_cost IS NULL AND pc.cost IS NULL AND pv.manual_cost IS NULL AND base.manual_cost IS NULL AND COALESCE(pv.cost,0)<=0 AND COALESCE(base.cost,0)<=0 AND sk.manual_cost IS NULL AND COALESCE(sk.cost,0)<=0 AND COALESCE(oi.unit_cost,0)<=0';
export const ORDER_ANALYTICS_SELECT=`SELECT o.id AS cursor_id,o.provider,o.external_order_id,o.order_number,o.currency,o.status,o.payment_status,o.payment_method,o.payment_type,o.payment_installments,o.shipping_status,o.source_shipping_cost,o.source_commission_cost,o.mp_commission_cost,o.mp_withheld,o.manual_commission_cost,o.total,o.subtotal,o.discount,o.source_created_at,o.subscription,o.meli_post_sale_json,o.meli_post_sale_checked_at,o.meli_refund_adjustment_json,
  COALESCE(SUM(oi.quantity*${ITEM_UNIT_COST_SQL}),0) AS product_cost,
  COALESCE(SUM(oi.quantity*${ITEM_POSITIVE_COST_SQL}),0) AS positive_product_cost,
  COUNT(oi.id) AS item_count,
  SUM(CASE WHEN oi.id IS NOT NULL AND ${ITEM_COST_MISSING_SQL} THEN 1 ELSE 0 END) AS missing_product_costs
  FROM orders o LEFT JOIN order_items oi ON oi.user_id=o.user_id AND oi.provider=o.provider AND oi.external_order_id=o.external_order_id
  ${ITEM_COST_JOINS}`;
export const ORDER_SCOPE='o.user_id=? AND o.source_created_at>=? AND o.source_created_at<?';
// Las órdenes de un período que coinciden con la búsqueda (lib/order-search.ts). TRUE: sin búsqueda.
const batchSql=(select:string,search:string)=>`${select} WHERE ${ORDER_SCOPE} AND ${search} AND (o.source_created_at>? OR (o.source_created_at=? AND o.id>?)) GROUP BY o.id ORDER BY o.source_created_at,o.id LIMIT ?`;
export const orderBatchSql=(search='TRUE')=>batchSql(ORDER_ANALYTICS_SELECT,search);
export const ORDER_ANALYTICS_BATCH_SQL=orderBatchSql();
// Esa persona ya había comprado antes (con una venta cobrada). Mercado Libre no dice quién compró: ahí es siempre falso.
const BOUGHT_BEFORE_SQL="(o.customer_key IS NOT NULL AND EXISTS (SELECT 1 FROM orders f WHERE f.user_id=o.user_id AND f.customer_key=o.customer_key AND f.payment_status='paid' AND f.status!='cancelled' AND f.source_created_at<o.source_created_at))";
// La página de Órdenes también trae por dónde llegó la venta (lib/sale-origin.ts).
const ORDER_ORIGIN_SELECT=ORDER_ANALYTICS_SELECT.replace('SELECT o.id AS cursor_id,','SELECT o.id AS cursor_id,o.landing_utm,o.storefront,o.synced_at,'+BOUGHT_BEFORE_SQL+' AS bought_before,');
export const orderListSql=(search='TRUE')=>batchSql(ORDER_ORIGIN_SELECT,search);
// Para el Excel: además, qué se vendió en cada orden.
export const orderExportSql=(search='TRUE')=>batchSql(ORDER_ORIGIN_SELECT.replace('SELECT o.id AS cursor_id,',"SELECT o.id AS cursor_id,(SELECT string_agg(s.quantity || ' × ' || s.name,' + ' ORDER BY s.id) FROM order_items s WHERE s.user_id=o.user_id AND s.provider=o.provider AND s.external_order_id=o.external_order_id) AS item_names,(SELECT COALESCE(SUM(s.quantity),0) FROM order_items s WHERE s.user_id=o.user_id AND s.provider=o.provider AND s.external_order_id=o.external_order_id) AS units,"),search);
export const orderPageSql=(search='TRUE')=>`${ORDER_ORIGIN_SELECT} WHERE ${ORDER_SCOPE} AND ${search} GROUP BY o.id ORDER BY o.source_created_at DESC,o.id DESC LIMIT ? OFFSET ?`;
export const orderIdsSql=(count:number)=>`${ORDER_ORIGIN_SELECT} WHERE o.user_id=? AND o.id IN (${Array(count).fill('?').join(',')}) GROUP BY o.id`;
export const orderStatesSql=(search='TRUE')=>`SELECT o.provider,o.payment_status,o.status,COUNT(*) AS total FROM orders o WHERE ${ORDER_SCOPE} AND ${search} GROUP BY o.provider,o.payment_status,o.status`;
// Las ventas cobradas (sin renovaciones) por día, link de entrada y si esa persona ya había comprado.
export const ORDER_ARRIVALS_SQL=`SELECT provider,storefront,landing_utm,day,bought_before,COUNT(*) AS total FROM (SELECT o.provider,o.storefront,o.landing_utm,${ARGENTINA_DAY_SQL('o.source_created_at')} AS day,${BOUGHT_BEFORE_SQL} AS bought_before FROM orders o WHERE ${ORDER_SCOPE} AND o.payment_status='paid' AND o.status!='cancelled' AND o.subscription IS DISTINCT FROM 'renewal') sold GROUP BY provider,storefront,landing_utm,day,bought_before`;
export const orderElsewhereSql=(search:string)=>`SELECT COUNT(*) AS total,MIN(o.source_created_at) AS first,MAX(o.source_created_at) AS last FROM orders o WHERE o.user_id=? AND o.source_created_at>=? AND ${search}`;
export const PAID_TOTAL_SQL=`SELECT COUNT(*) AS orders,COALESCE(SUM(o.total),0) AS revenue,COUNT(*) FILTER (WHERE o.subscription='renewal') AS renewals,COALESCE(SUM(o.total) FILTER (WHERE o.subscription='renewal'),0) AS renewal_revenue FROM orders o WHERE ${ORDER_SCOPE} AND o.payment_status='paid' AND o.status!='cancelled'`;
export const PRODUCT_SALES_BATCH_SQL=`SELECT o.provider,o.id AS order_cursor,oi.id AS line_cursor,COALESCE(pv.id,base.id) AS variant_id,oi.external_order_id,oi.quantity,oi.unit_price,${ITEM_UNIT_COST_SQL} AS unit_cost,o.total AS order_total,o.currency,o.payment_method,o.payment_type,o.payment_installments,o.source_shipping_cost,o.source_commission_cost,o.mp_commission_cost,o.mp_withheld,o.manual_commission_cost,o.source_created_at,
  (SELECT COALESCE(SUM(g.quantity*g.unit_price),0) FROM order_items g WHERE g.user_id=oi.user_id AND g.provider=oi.provider AND g.external_order_id=oi.external_order_id) AS order_gross
  FROM orders o JOIN order_items oi ON oi.user_id=o.user_id AND oi.provider=o.provider AND oi.external_order_id=o.external_order_id
  ${ITEM_COST_JOINS}
  WHERE ${ORDER_SCOPE} AND o.payment_status='paid' AND o.status!='cancelled' AND (o.id>? OR (o.id=? AND oi.id>?)) ORDER BY o.id,oi.id LIMIT ?`;
