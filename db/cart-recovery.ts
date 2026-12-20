import {database} from './client';
import type {RecoveryOrder} from '../lib/abandoned-carts';

// Órdenes pagadas de la tienda (Tiendanube y Shopify) entre dos fechas, con sus productos y el código
// anónimo del contacto: con ellas se ve qué carritos abandonados terminaron en compra.
export async function getRecoveryOrders(userId:string,since:string,until:string):Promise<RecoveryOrder[]> {
  const rows=await database().prepare("SELECT o.provider,o.external_order_id,o.order_number,o.total,o.source_created_at,o.contact_keys,oi.external_product_id,oi.external_variant_id,oi.name FROM orders o LEFT JOIN order_items oi ON oi.user_id=o.user_id AND oi.provider=o.provider AND oi.external_order_id=o.external_order_id WHERE o.user_id=? AND o.provider IN ('tiendanube','shopify') AND o.source_created_at>=? AND o.source_created_at<? AND o.payment_status='paid' AND o.status!='cancelled' ORDER BY o.source_created_at,o.external_order_id LIMIT 100000")
    .bind(userId,since,until).all<{provider:string;external_order_id:string;order_number:string|null;total:number;source_created_at:string;contact_keys:string|null;external_product_id:string|null;external_variant_id:string|null;name:string|null}>();
  const orders=new Map<string,RecoveryOrder>();
  for(const row of rows.results) {
    const key=`${row.provider}:${row.external_order_id}`;
    let order=orders.get(key);
    if(!order){order={id:String(row.external_order_id),number:row.order_number?String(row.order_number):null,provider:String(row.provider),createdAt:String(row.source_created_at),total:Number(row.total||0),contactKeys:row.contact_keys?String(row.contact_keys).split(' ').filter(Boolean):[],items:[]};orders.set(key,order);}
    if(row.name!==null||row.external_product_id!==null)order.items.push({productId:row.external_product_id?String(row.external_product_id):null,variantId:row.external_variant_id?String(row.external_variant_id):null,name:String(row.name||'')});
  }
  return [...orders.values()];
}

// Desde cuándo hay carritos guardados: antes de eso no se puede comparar la tasa de abandono.
export async function firstCartAt(userId:string) {
  const row=await database().prepare('SELECT MIN(created_at) AS first FROM abandoned_checkouts WHERE user_id=?').bind(userId).first<{first:string|null}>();
  return row?.first||null;
}
