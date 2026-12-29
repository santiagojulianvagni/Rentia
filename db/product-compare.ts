import {database} from './client';

// Última venta cobrada de cada variante, en todo el historial de la tienda.
export async function lastSales(userId:string):Promise<Record<string,string>> {
  const rows=await database().prepare(`SELECT COALESCE(pv.id,base.id) AS variant_id,MAX(o.source_created_at) AS last FROM orders o
    JOIN order_items oi ON oi.user_id=o.user_id AND oi.provider=o.provider AND oi.external_order_id=o.external_order_id
    LEFT JOIN product_variants pv ON pv.user_id=oi.user_id AND pv.provider=COALESCE(oi.source_provider,oi.provider) AND pv.external_variant_id=oi.external_variant_id AND (oi.external_product_id IS NULL OR pv.external_product_id=oi.external_product_id)
    LEFT JOIN product_variants base ON oi.provider='mercadolibre' AND pv.id IS NULL AND base.user_id=oi.user_id AND base.provider=oi.provider AND base.external_product_id=oi.external_product_id AND base.external_variant_id=oi.external_product_id
    WHERE o.user_id=? AND o.payment_status='paid' AND o.status!='cancelled' AND COALESCE(pv.id,base.id) IS NOT NULL GROUP BY 1`).bind(userId).all<{variant_id:number;last:string}>();
  return Object.fromEntries(rows.results.map(row=>[String(row.variant_id),String(row.last)]));
}
