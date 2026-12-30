// Buscador de Órdenes: por número, producto, SKU, canal, medio de pago o cliente de una venta cargada a mano, sin distinguir tildes ni mayúsculas. Un
// número corto busca solo en el número de orden: si no, "400" traería cualquier venta con esas cifras en su código interno.
export type OrderSearch={sql:string;binds:string[]};
const fold=(value:string)=>`translate(lower(${value}),'áéíóúüñ-_','aeiouun  ')`;
const WORDS=`COALESCE(o.order_number,'') || ' ' || o.external_order_id || ' ' || COALESCE(o.payment_method,'') || ' ' || COALESCE(o.sale_customer,'') || CASE o.provider WHEN 'mercadolibre' THEN ' mercado libre' WHEN 'tiendanube' THEN ' tiendanube' WHEN 'shopify' THEN ' shopify' ELSE '' END || CASE WHEN o.payment_type IN ('wire_transfer','bank_transfer','transfer') THEN ' transferencia' ELSE '' END`;
export const NO_SEARCH:OrderSearch={sql:'TRUE',binds:[]};

export function orderSearch(value:string):OrderSearch {
  const query=String(value||'').trim().replace(/^#\s*/,'');
  if(!query)return NO_SEARCH;
  if(/^\d{1,4}$/.test(query))return {sql:"starts_with(ltrim(COALESCE(o.order_number,o.external_order_id),'#'),?)",binds:[query]};
  if(/^\d+$/.test(query))return {sql:"strpos(COALESCE(o.order_number,'') || ' ' || o.external_order_id,?)>0",binds:[query]};
  return {sql:`(strpos(${fold(WORDS)},${fold('?::text')})>0 OR EXISTS(SELECT 1 FROM order_items s WHERE s.user_id=o.user_id AND s.provider=o.provider AND s.external_order_id=o.external_order_id AND strpos(${fold("s.name || ' ' || COALESCE(s.sku,'')")},${fold('?::text')})>0))`,binds:[query,query]};
}
