import { database } from './client';
import type { OrderSubscription } from '../lib/order-subscription';

// Órdenes de Tiendanube a las que todavía no se les preguntó si son de una suscripción, de los últimos meses.
const PENDING="user_id=? AND provider='tiendanube' AND subscription IS NULL AND source_created_at>=?";
export async function pendingSubscriptions(userId:string,since:string):Promise<{first:string;last:string}|null> {
  const row=await database().prepare(`SELECT MIN(source_created_at) AS first,MAX(source_created_at) AS last FROM orders WHERE ${PENDING}`).bind(userId,since).first<{first:string|null;last:string|null}>();
  return row?.first&&row.last?{first:row.first,last:row.last}:null;
}
export async function saveSubscriptions(userId:string,rows:Array<{id:string;subscription:OrderSubscription}>) {
  if(!rows.length)return;
  await database().prepare("UPDATE orders SET subscription=v.subscription FROM jsonb_to_recordset(?::jsonb) AS v(id text,subscription text) WHERE orders.user_id=? AND orders.provider='tiendanube' AND orders.external_order_id=v.id AND orders.subscription IS DISTINCT FROM v.subscription").bind(JSON.stringify(rows),userId).run();
}
// Las que Tiendanube no devolvió (por ejemplo, borradas) no se vuelven a pedir.
export async function closeSubscriptions(userId:string,from:string,to:string) {
  await database().prepare(`UPDATE orders SET subscription='' WHERE ${PENDING} AND source_created_at<=?`).bind(userId,from,to).run();
}
