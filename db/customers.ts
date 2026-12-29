import {database} from './client';
import {ORDER_ANALYTICS_SELECT} from '../lib/commerce-queries';
import type {AnalyticsOrder} from '../lib/order-calculations';
import {MESSAGE_MAX} from '../lib/cart-messages';

// Clientes: las ventas pagas con su comprador (código seudónimo), el lugar, lo que llevó y a quién ya se le escribió.
const PAID="payment_status='paid' AND status!='cancelled'";
const SELECT=ORDER_ANALYTICS_SELECT.replace('SELECT o.id AS cursor_id,',`SELECT o.id AS cursor_id,o.customer_key,o.ship_province,o.ship_city,o.shipping_method,o.storefront,
  (SELECT MIN(f.source_created_at) FROM orders f WHERE f.user_id=o.user_id AND f.customer_key=o.customer_key AND f.${PAID.replace('status!=','f.status!=')}) AS first_order_at,`);
if(SELECT===ORDER_ANALYTICS_SELECT)throw new Error('customers: ORDER_ANALYTICS_SELECT changed');
const ORDERS_SQL=`${SELECT} WHERE o.user_id=? AND o.source_created_at>=? AND o.source_created_at<? AND o.payment_status='paid' AND o.status!='cancelled' AND (o.source_created_at>? OR (o.source_created_at=? AND o.id>?)) GROUP BY o.id ORDER BY o.source_created_at,o.id LIMIT ?`;
export type CustomerRow=AnalyticsOrder&{order_number:string|null;customer_key:string|null;ship_province:string|null;ship_city:string|null;shipping_method:string|null;storefront:string|null;first_order_at:string|null};

// Ventas pagas entre since y until (ISO), de a 5.000, con el costo de sus productos.
export async function* iterateCustomerOrders(userId:string,since:string,until:string,batchSize=5000) {
  let cursorDate='',cursorId=0;
  for(;;){
    const batch=await database().prepare(ORDERS_SQL).bind(userId,since,until,cursorDate,cursorDate,cursorId,batchSize).all<CustomerRow>();
    for(const row of batch.results)yield row;
    if(batch.results.length<batchSize)return;
    const last=batch.results[batch.results.length-1];
    cursorDate=String(last.source_created_at);cursorId=Number(last.cursor_id);
  }
}

// La primera venta con comprador conocido: antes de eso no se puede comparar.
export async function firstCustomerOrderAt(userId:string) {
  const row=await database().prepare(`SELECT MIN(source_created_at) AS first FROM orders WHERE user_id=? AND customer_key IS NOT NULL AND ${PAID}`).bind(userId).first<{first:string|null}>();
  return row?.first||null;
}

export type SoldItem={provider:string;orderId:string;productId:string|null;name:string;quantity:number;revenue:number};
// all: también las ventas sin comprador identificado.
export async function getCustomerItems(userId:string,since:string,until:string,all=false):Promise<SoldItem[]> {
  const rows=await database().prepare(`SELECT o.provider,o.external_order_id,oi.external_product_id,COALESCE(p.name,oi.name) AS name,oi.quantity,oi.quantity*oi.unit_price AS revenue FROM orders o JOIN order_items oi ON oi.user_id=o.user_id AND oi.provider=o.provider AND oi.external_order_id=o.external_order_id
    LEFT JOIN products p ON p.user_id=oi.user_id AND p.provider=COALESCE(oi.source_provider,oi.provider) AND p.external_product_id=oi.external_product_id
    WHERE o.user_id=? AND o.source_created_at>=? AND o.source_created_at<? ${all?"AND o.provider<>'mercadolibre'":'AND o.customer_key IS NOT NULL'} AND o.payment_status='paid' AND o.status!='cancelled' ORDER BY o.id,oi.id LIMIT 300000`)
    .bind(userId,since,until).all<Record<string,unknown>>();
  return rows.results.map(row=>({provider:String(row.provider),orderId:String(row.external_order_id),productId:row.external_product_id?String(row.external_product_id):null,name:String(row.name||'Producto'),quantity:Number(row.quantity||0),revenue:Number(row.revenue||0)}));
}

// Productos de la tienda con su foto y si están sin stock (el stock vacío es "sin límite").
export async function getProductStates(userId:string) {
  const rows=await database().prepare(`SELECT p.provider,p.external_product_id,p.image_url,COUNT(v.id) AS variants,SUM(CASE WHEN v.stock IS NULL OR v.stock>0 THEN 1 ELSE 0 END) AS available FROM products p LEFT JOIN product_variants v ON v.user_id=p.user_id AND v.provider=p.provider AND v.external_product_id=p.external_product_id WHERE p.user_id=? AND p.provider IN ('tiendanube','shopify') GROUP BY p.id`)
    .bind(userId).all<Record<string,unknown>>();
  return new Map(rows.results.map(row=>[`${row.provider}:${row.external_product_id}`,{image:row.image_url?String(row.image_url):null,out:Number(row.variants)>0&&Number(row.available)===0}]));
}

export type ContactMark={at:string;by:string|null;via:string|null};
export async function getContactMarks(userId:string) {
  const rows=await database().prepare('SELECT provider,customer_key,contacted_at,contacted_by,contacted_via FROM customer_contacts WHERE user_id=?').bind(userId).all<Record<string,unknown>>();
  return new Map<string,ContactMark>(rows.results.map(row=>[`${row.provider}:${row.customer_key}`,{at:String(row.contacted_at),by:row.contacted_by?String(row.contacted_by):null,via:row.contacted_via?String(row.contacted_via):null}]));
}

// Marca (o desmarca, con via null) que se le escribió a quien hizo esa venta. El código del comprador no sale del servidor.
export async function markCustomerContacted(userId:string,provider:string,orderId:string,by:string,via:string|null,now=new Date()) {
  const row=await database().prepare('SELECT customer_key FROM orders WHERE user_id=? AND provider=? AND external_order_id=? AND customer_key IS NOT NULL').bind(userId,provider,orderId).first<{customer_key:string}>();
  if(!row)return false;
  if(via)await database().prepare('INSERT INTO customer_contacts (user_id,provider,customer_key,contacted_at,contacted_by,contacted_via) VALUES (?,?,?,?,?,?) ON CONFLICT (user_id,provider,customer_key) DO UPDATE SET contacted_at=excluded.contacted_at,contacted_by=excluded.contacted_by,contacted_via=excluded.contacted_via').bind(userId,provider,row.customer_key,now.toISOString(),by,via).run();
  else await database().prepare('DELETE FROM customer_contacts WHERE user_id=? AND provider=? AND customer_key=?').bind(userId,provider,row.customer_key).run();
  return true;
}

// De esas ventas, las que son de la tienda y tienen un comprador identificado.
export async function ownedOrders(userId:string,provider:string,orderIds:string[]) {
  if(!orderIds.length)return [];
  const rows=await database().prepare(`SELECT external_order_id FROM orders WHERE user_id=? AND provider=? AND customer_key IS NOT NULL AND external_order_id IN (${orderIds.map(()=>'?').join(',')})`).bind(userId,provider,...orderIds).all<{external_order_id:string}>();
  return rows.results.map(row=>String(row.external_order_id));
}

export const DEFAULT_CUSTOMER_MESSAGE='¡Hola {nombre}! Soy de {tienda}. ¿Cómo te fue con {producto}? Si querés volver a pedirlo o necesitás algo más, contame y te ayudo.';
export async function getCustomerMessage(userId:string) {
  const row=await database().prepare('SELECT customer_message FROM accounts WHERE user_id=?').bind(userId).first<{customer_message:string|null}>();
  return row?.customer_message?.trim()?row.customer_message:DEFAULT_CUSTOMER_MESSAGE;
}
export async function saveCustomerMessage(userId:string,message:string) {
  const clean=message.trim()&&message.trim()!==DEFAULT_CUSTOMER_MESSAGE?message.slice(0,MESSAGE_MAX):null;
  await database().prepare('UPDATE accounts SET customer_message=? WHERE user_id=?').bind(clean,userId).run();
  return clean||DEFAULT_CUSTOMER_MESSAGE;
}
