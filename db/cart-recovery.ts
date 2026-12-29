import {database} from './client';
import type {RecoveryOrder} from '../lib/abandoned-carts';
import {cleanCartMessages, DEFAULT_CART_MESSAGES, type CartMessages} from '../lib/cart-messages';

// Órdenes de la tienda (Tiendanube y Shopify) entre dos fechas con el código seudónimo del contacto: con ellas se ve
// qué personas que dejaron un carrito compraron después, o hicieron la orden y todavía no la pagaron.
const UNPAID="('pending','in_process','authorized','partially_paid')";
export async function getRecoveryOrders(userId:string,since:string,until:string):Promise<RecoveryOrder[]> {
  const rows=await database().prepare(`SELECT provider,external_order_id,order_number,total,source_created_at,contact_keys,payment_status FROM orders WHERE user_id=? AND provider IN ('tiendanube','shopify') AND source_created_at>=? AND source_created_at<? AND contact_keys IS NOT NULL AND (payment_status='paid' OR payment_status IN ${UNPAID}) AND status NOT IN ('cancelled','canceled') ORDER BY source_created_at,external_order_id LIMIT 100000`)
    .bind(userId,since,until).all<{provider:string;external_order_id:string;order_number:string|null;total:number;source_created_at:string;contact_keys:string;payment_status:string}>();
  return rows.results.map(row=>({id:String(row.external_order_id),number:row.order_number?String(row.order_number):null,provider:String(row.provider),createdAt:String(row.source_created_at),total:Number(row.total||0),contactKeys:String(row.contact_keys).split(' ').filter(Boolean),paid:row.payment_status==='paid'}));
}

// Desde cuándo hay carritos guardados: antes de eso no se puede calcular ni comparar la tasa de abandono.
export async function firstCartAt(userId:string) {
  const row=await database().prepare('SELECT MIN(created_at) AS first FROM abandoned_checkouts WHERE user_id=?').bind(userId).first<{first:string|null}>();
  return row?.first||null;
}

// Marca que alguien del equipo le escribió a esa persona (todos sus carritos juntos). Con via null se deshace la última
// marca: si le habían escrito dos veces, queda la primera.
export async function markCartContacted(userId:string,externalIds:string[],by:string,via:string|null) {
  const ids=externalIds.slice(0,50);
  if(!ids.length)return false;
  const list=ids.map(()=>'?').join(','),now=new Date().toISOString();
  const result=via
    ?await database().prepare(`UPDATE abandoned_checkouts SET contacted_at=?,first_contacted_at=COALESCE(first_contacted_at,?),contact_count=contact_count+1,contacted_by=?,contacted_via=? WHERE user_id=? AND external_id IN (${list})`).bind(now,now,by,via,userId,...ids).run()
    :await database().prepare(`UPDATE abandoned_checkouts SET contacted_at=CASE WHEN contact_count>1 THEN first_contacted_at END,contacted_by=CASE WHEN contact_count>1 THEN contacted_by END,contacted_via=CASE WHEN contact_count>1 THEN contacted_via END,first_contacted_at=CASE WHEN contact_count>1 THEN first_contacted_at END,contact_count=GREATEST(contact_count-1,0) WHERE user_id=? AND external_id IN (${list})`).bind(userId,...ids).run();
  return result.meta.changes>0;
}

// saved: false mientras la tienda no cambió ningún mensaje (se muestran los de Rentia).
export type CartSettings={messages:CartMessages;mail:boolean;saved:boolean};
export async function getCartSettings(userId:string):Promise<CartSettings> {
  const row=await database().prepare('SELECT cart_messages,cart_mail FROM accounts WHERE user_id=?').bind(userId).first<{cart_messages:string|null;cart_mail:boolean|null}>();
  let messages=DEFAULT_CART_MESSAGES;
  try { if(row?.cart_messages)messages=cleanCartMessages(JSON.parse(row.cart_messages)); } catch { /* quedan los de Rentia */ }
  return {messages,mail:row?.cart_mail!==false,saved:Boolean(row?.cart_messages)};
}
export async function saveCartSettings(userId:string,change:{messages?:unknown;mail?:boolean}) {
  await database().prepare('UPDATE accounts SET cart_messages=COALESCE(CAST(? AS TEXT),cart_messages),cart_mail=COALESCE(CAST(? AS INTEGER)<>0,cart_mail) WHERE user_id=?')
    .bind(change.messages===undefined?null:JSON.stringify(cleanCartMessages(change.messages)),change.mail??null,userId).run();
  return getCartSettings(userId);
}

export async function cartMailUsers() {
  const rows=await database().prepare("SELECT DISTINCT i.user_id FROM integrations i JOIN accounts a ON a.user_id=i.user_id WHERE i.provider IN ('tiendanube','shopify') AND i.status IN ('connected','authorized') AND a.cart_mail ORDER BY i.user_id").all<{user_id:string}>();
  return rows.results.map(row=>row.user_id);
}

// Las órdenes guardadas antes del 20/12/2026 no tienen el código del comprador. Se completan una sola vez, desde el
// primer carrito que todavía conserva su contacto (90 días): sin eso, quien ya compró parecería no haber comprado.
export async function contactBackfillSince(userId:string,now=Date.now()) {
  const row=await database().prepare("SELECT (SELECT contacts_filled_at FROM integrations WHERE user_id=? AND provider='tiendanube' ORDER BY updated_at DESC LIMIT 1) AS filled,(SELECT MIN(created_at) FROM abandoned_checkouts WHERE user_id=? AND provider='tiendanube' AND created_at>=?) AS first")
    .bind(userId,userId,new Date(now-90*86_400_000).toISOString()).first<{filled:string|null;first:string|null}>();
  return row?.filled||!row?.first?null:row.first;
}
export async function fillContactKeys(userId:string,rows:Array<{externalId:string;contactKeys:string}>) {
  const statements=rows.map(row=>database().prepare("UPDATE orders SET contact_keys=? WHERE user_id=? AND provider='tiendanube' AND external_order_id=? AND contact_keys IS NULL").bind(row.contactKeys,userId,row.externalId));
  for(let index=0;index<statements.length;index+=50)await database().batch(statements.slice(index,index+50));
}
export async function contactBackfillDone(userId:string,storeId:string) {
  await database().prepare("UPDATE integrations SET contacts_filled_at=? WHERE user_id=? AND provider='tiendanube' AND external_store_id=?").bind(new Date().toISOString(),userId,storeId).run();
}
