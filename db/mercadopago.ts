import { database } from './client';
import { isTransfer, matchPayments, mercadoPagoReceivableDays, paymentCost, readSummary, type MpPayment, type MpSummary } from '../lib/mercadopago-money';

// Mercado Pago de cada tienda (tabla mercadopago_accounts, migración 0059). Todo filtrado por la
// tienda (user_id). Los tokens llegan ya cifrados: acá nunca se ven en texto.

type Encrypted={encryptedToken:string;iv:string};
export type MercadoPagoRow={user_id:string;mp_user_id:string;encrypted_access_token:string;access_iv:string;encrypted_refresh_token:string;refresh_iv:string;expires_at:string;status:string;use_in_cashflow:number;summary_json:string|null;fetched_at:string|null;attempted_at:string|null;last_error:string|null;connected_at:string;live_mode:number;synced_until:string|null;history_from:string|null;history_done:number};

// Conectar (o volver a conectar). Si cambia la cuenta de Mercado Pago, se borra lo leído de la anterior.
export async function saveMercadoPagoConnection(input:{userId:string;mpUserId:string;access:Encrypted;refresh:Encrypted;scopes:string;liveMode:boolean;expiresAt:string},now=new Date()) {
  const stamp=now.toISOString();
  await database().batch([
   database().prepare('DELETE FROM mercadopago_payments WHERE user_id=? AND NOT EXISTS (SELECT 1 FROM mercadopago_accounts a WHERE a.user_id=mercadopago_payments.user_id AND a.mp_user_id=?)').bind(input.userId,input.mpUserId),
   database().prepare(`INSERT INTO mercadopago_accounts (user_id,mp_user_id,encrypted_access_token,access_iv,encrypted_refresh_token,refresh_iv,scopes,live_mode,expires_at,status,connected_at,updated_at,token_refreshed_at)
    VALUES (?,?,?,?,?,?,?,?,?,'connected',?,?,?)
    ON CONFLICT(user_id) DO UPDATE SET
      summary_json=CASE WHEN mercadopago_accounts.mp_user_id=excluded.mp_user_id THEN mercadopago_accounts.summary_json ELSE NULL END,
      fetched_at=CASE WHEN mercadopago_accounts.mp_user_id=excluded.mp_user_id THEN mercadopago_accounts.fetched_at ELSE NULL END,
      synced_until=CASE WHEN mercadopago_accounts.mp_user_id=excluded.mp_user_id THEN mercadopago_accounts.synced_until ELSE NULL END,
      history_from=CASE WHEN mercadopago_accounts.mp_user_id=excluded.mp_user_id THEN mercadopago_accounts.history_from ELSE NULL END,
      history_done=CASE WHEN mercadopago_accounts.mp_user_id=excluded.mp_user_id THEN mercadopago_accounts.history_done ELSE 0 END,
      mp_user_id=excluded.mp_user_id,encrypted_access_token=excluded.encrypted_access_token,access_iv=excluded.access_iv,
      encrypted_refresh_token=excluded.encrypted_refresh_token,refresh_iv=excluded.refresh_iv,scopes=excluded.scopes,live_mode=excluded.live_mode,
      expires_at=excluded.expires_at,status='connected',attempted_at=NULL,last_error=NULL,connected_at=excluded.connected_at,updated_at=excluded.updated_at,token_refreshed_at=excluded.token_refreshed_at`)
    .bind(input.userId,input.mpUserId,input.access.encryptedToken,input.access.iv,input.refresh.encryptedToken,input.refresh.iv,input.scopes,input.liveMode?1:0,input.expiresAt,stamp,stamp,stamp),
  ]);
}

export async function getMercadoPagoRow(userId:string) {
  return database().prepare('SELECT user_id,mp_user_id,encrypted_access_token,access_iv,encrypted_refresh_token,refresh_iv,expires_at,status,use_in_cashflow,summary_json,fetched_at,attempted_at,last_error,connected_at,live_mode,synced_until,history_from,history_done FROM mercadopago_accounts WHERE user_id=?')
    .bind(userId).first<MercadoPagoRow>();
}

// Tokens nuevos después de renovarlos (el refresh token también cambia). Solo si en la tabla sigue el
// refresh token que se usó (previousRefresh): si otra renovación ganó o la tienda volvió a conectar en el
// medio, no pisa los tokens nuevos. Devuelve si guardó.
export async function saveMercadoPagoTokens(userId:string,input:{access:Encrypted;refresh:Encrypted;expiresAt:string},now=new Date(),previousRefresh?:string) {
  const stamp=now.toISOString();
  const row=await database().prepare(`UPDATE mercadopago_accounts SET encrypted_access_token=?,access_iv=?,encrypted_refresh_token=?,refresh_iv=?,expires_at=?,token_refreshed_at=?,updated_at=?,status='connected' WHERE user_id=?${previousRefresh===undefined?'':' AND encrypted_refresh_token=?'} RETURNING user_id`)
    .bind(input.access.encryptedToken,input.access.iv,input.refresh.encryptedToken,input.refresh.iv,input.expiresAt,stamp,stamp,userId,...(previousRefresh===undefined?[]:[previousRefresh])).first();
  return Boolean(row);
}

// Mercado Pago rechazó el permiso: hay que volver a conectar (los datos guardados quedan). Con
// expectedRefresh, solo si los tokens siguen siendo los que fallaron. Devuelve si marcó.
export async function markMercadoPagoReauthorize(userId:string,now=new Date(),expectedRefresh?:string) {
  const row=await database().prepare(`UPDATE mercadopago_accounts SET status='reauthorize',last_error='reauthorize',updated_at=? WHERE user_id=?${expectedRefresh===undefined?'':' AND encrypted_refresh_token=?'} RETURNING user_id`)
    .bind(now.toISOString(),userId,...(expectedRefresh===undefined?[]:[expectedRefresh])).first();
  return Boolean(row);
}

// Espera mínima entre actualizaciones a pedido, en un solo paso: dos pedidos juntos no consultan dos veces.
export const MP_REFRESH_COOLDOWN_SECONDS=5*60;
export async function claimMercadoPagoRefresh(userId:string,now=new Date(),cooldownSeconds=MP_REFRESH_COOLDOWN_SECONDS) {
  const before=new Date(now.getTime()-cooldownSeconds*1000).toISOString();
  const row=await database().prepare("UPDATE mercadopago_accounts SET attempted_at=? WHERE user_id=? AND status='connected' AND (attempted_at IS NULL OR attempted_at<?) RETURNING user_id")
    .bind(now.toISOString(),userId,before).first<{user_id:string}>();
  return Boolean(row);
}

export async function saveMercadoPagoSummary(userId:string,summary:MpSummary,now=new Date()) {
  await database().prepare('UPDATE mercadopago_accounts SET summary_json=?,fetched_at=?,last_error=NULL,updated_at=? WHERE user_id=?')
    .bind(JSON.stringify(summary),now.toISOString(),now.toISOString(),userId).run();
}

export async function saveMercadoPagoError(userId:string,code:string,now=new Date()) {
  await database().prepare('UPDATE mercadopago_accounts SET last_error=?,updated_at=? WHERE user_id=?').bind(code.slice(0,60),now.toISOString(),userId).run();
}

export async function setMercadoPagoCashflow(userId:string,enabled:boolean,now=new Date()) {
  const row=await database().prepare('UPDATE mercadopago_accounts SET use_in_cashflow=?,updated_at=? WHERE user_id=? RETURNING user_id').bind(enabled?1:0,now.toISOString(),userId).first<{user_id:string}>();
  return Boolean(row);
}

// Desconectar: se borra todo (tokens, foto y cobros). Rentia deja de leer la cuenta. Las ventas conservan la
// comisión que ya se les aplicó, como la que informa Tiendanube.
export async function deleteMercadoPagoConnection(userId:string) {
  await database().prepare('DELETE FROM mercadopago_payments WHERE user_id=?').bind(userId).run();
  const row=await database().prepare('DELETE FROM mercadopago_accounts WHERE user_id=? RETURNING user_id').bind(userId).first<{user_id:string}>();
  return Boolean(row);
}

// Tarea diaria: primero las que vencen pronto, después las fotos más viejas.
export async function mercadoPagoTokensToRenew(before:string,limit=50) {
  const rows=await database().prepare("SELECT user_id FROM mercadopago_accounts WHERE status='connected' AND expires_at<=? ORDER BY expires_at LIMIT ?").bind(before,limit).all<{user_id:string}>();
  return rows.results.map(row=>row.user_id);
}
export async function mercadoPagoAccountsToRefresh(staleBefore:string,limit=20) {
  const rows=await database().prepare("SELECT user_id FROM mercadopago_accounts WHERE status='connected' AND (fetched_at IS NULL OR fetched_at<?) ORDER BY fetched_at NULLS FIRST LIMIT ?").bind(staleBefore,limit).all<{user_id:string}>();
  return rows.results.map(row=>row.user_id);
}

// Lo que ve el panel: nunca los tokens.
export async function getMercadoPagoView(userId:string) {
  const row=await getMercadoPagoRow(userId);
  if(!row)return null;
  return {status:row.status as 'connected'|'reauthorize',mpUserId:row.mp_user_id,connectedAt:row.connected_at,useInCashflow:Number(row.use_in_cashflow)===1,
    fetchedAt:row.fetched_at,attemptedAt:row.attempted_at,error:row.last_error,expiresAt:row.expires_at,liveMode:Number(row.live_mode)===1,summary:readSummary(row.summary_json),historyFrom:row.history_from,historyDone:Number(row.history_done)===1};
}

// Para la plata por cobrar del Cashflow: solo si está conectada, con foto y con la opción prendida.
export async function getMercadoPagoReceivables(userId:string,today:string) {
  const row=await database().prepare("SELECT summary_json,fetched_at FROM mercadopago_accounts WHERE user_id=? AND status='connected' AND use_in_cashflow=1 AND summary_json IS NOT NULL")
    .bind(userId).first<{summary_json:string;fetched_at:string}>();
  const summary=readSummary(row?.summary_json);
  if(!row||!summary)return null;
  const days=mercadoPagoReceivableDays(summary,today);
  return {days,amount:Math.round(days.reduce((sum,day)=>sum+day.amount,0)*100)/100,updatedAt:row.fetched_at};
}

// --- Cobros guardados (tabla mercadopago_payments, migración 0073) ---

// Guarda o actualiza cobros. El vínculo con la venta (order_*) no se toca.
export async function saveMercadoPagoPayments(userId:string,payments:MpPayment[]) {
  const rows=[...new Map(payments.map(payment=>[payment.id,payment])).values()].filter(payment=>payment.approved);
  for(let index=0;index<rows.length;index+=50) {
    const chunk=rows.slice(index,index+50);
    await database().prepare(`INSERT INTO mercadopago_payments (user_id,payment_id,status,approved_at,updated_at,release_at,release_status,amount,refunded,net,currency,meli,operation,method,description,reference,detail_json)
      VALUES ${chunk.map(()=>'(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').join(',')}
      ON CONFLICT(user_id,payment_id) DO UPDATE SET status=excluded.status,approved_at=excluded.approved_at,updated_at=excluded.updated_at,release_at=excluded.release_at,release_status=excluded.release_status,amount=excluded.amount,refunded=excluded.refunded,net=excluded.net,currency=excluded.currency,meli=excluded.meli,operation=excluded.operation,method=excluded.method,description=excluded.description,reference=excluded.reference,detail_json=excluded.detail_json`)
      .bind(...chunk.flatMap(payment=>[userId,payment.id,payment.status,payment.approved,payment.updated,payment.releaseDate,payment.releaseStatus,payment.amount,payment.refunded,payment.net,payment.currency,payment.meli?1:0,payment.operation,payment.method,payment.description,payment.reference,JSON.stringify({fees:payment.fees,deductions:payment.deductions,refunds:payment.refunds,type:payment.methodType||null,installments:payment.installments||null})])).run();
  }
  return rows.length;
}

export async function saveMercadoPagoProgress(userId:string,input:{syncedUntil?:string;historyFrom?:string;historyDone?:boolean}) {
  await database().prepare('UPDATE mercadopago_accounts SET synced_until=COALESCE(?,synced_until),history_from=COALESCE(?,history_from),history_done=GREATEST(history_done,?) WHERE user_id=?')
    .bind(input.syncedUntil??null,input.historyFrom??null,input.historyDone?1:0,userId).run();
}

export type StoredMpPayment=MpPayment&{orderProvider:string|null;orderId:string|null;orderNumber:string|null};
type PaymentRow={payment_id:string;status:string;approved_at:string|null;updated_at:string|null;release_at:string|null;release_status:string|null;amount:number;refunded:number;net:number|null;currency:string;meli:number;operation:string|null;method:string|null;description:string|null;reference:string|null;detail_json:string;order_provider:string|null;order_id:string|null;order_number?:string|null};
const PAYMENT_COLUMNS='p.payment_id,p.status,p.approved_at,p.updated_at,p.release_at,p.release_status,p.amount,p.refunded,p.net,p.currency,p.meli,p.operation,p.method,p.description,p.reference,p.detail_json,p.order_provider,p.order_id';
function readPayment(row:PaymentRow):StoredMpPayment {
  const detail=JSON.parse(row.detail_json) as Pick<MpPayment,'fees'|'deductions'|'refunds'>;
  return {id:row.payment_id,status:row.status,approved:row.approved_at,updated:row.updated_at,releaseDate:row.release_at,releaseStatus:row.release_status,amount:Number(row.amount),refunded:Number(row.refunded),net:row.net===null?null:Number(row.net),currency:row.currency,meli:Number(row.meli)===1,
    operation:row.operation||'',method:row.method||'',description:row.description||'',reference:row.reference||'',fees:detail.fees||[],deductions:detail.deductions||[],refunds:detail.refunds||[],
    orderProvider:row.order_provider,orderId:row.order_id,orderNumber:row.order_number??null};
}

// Lo que hace falta para las cuentas de [since, until): los cobros aprobados ahí y los de antes que tuvieron
// una devolución o un contracargo desde entonces. Los más nuevos primero.
export async function listMercadoPagoPayments(userId:string,since:string,until:string) {
  const rows=await database().prepare(`SELECT ${PAYMENT_COLUMNS},o.order_number FROM mercadopago_payments p
    LEFT JOIN orders o ON o.user_id=p.user_id AND o.provider=p.order_provider AND o.external_order_id=p.order_id
    WHERE p.user_id=? AND ((p.approved_at>=? AND p.approved_at<?) OR (p.approved_at<? AND p.updated_at>=? AND (p.refunded>0 OR p.status IN ('refunded','charged_back'))))
    ORDER BY p.approved_at DESC,p.payment_id DESC`).bind(userId,since,until,since,since).all<PaymentRow>();
  return rows.results.map(readPayment);
}

// Plata retenida ahora por reclamos abiertos, sin importar de cuándo es el cobro.
export async function mercadoPagoMediations(userId:string) {
  const row=await database().prepare("SELECT COALESCE(SUM(amount),0) AS amount,COUNT(*) AS count FROM mercadopago_payments WHERE user_id=? AND status='in_mediation' AND currency='ARS'").bind(userId).first<{amount:number;count:number}>();
  return {amount:Math.round(Number(row?.amount||0)*100)/100,count:Number(row?.count||0)};
}

// Ventas de la tienda cobradas con Mercado Pago (no las de Mercado Libre ni las cargadas a mano).
const MP_ORDER="user_id=? AND provider<>'mercadolibre' AND left(provider,8)<>'directa_' AND payment_status='paid' AND status<>'cancelled' AND COALESCE(currency,'ARS')='ARS' AND payment_method ~* 'mercado[-_ ]?pago'";

// Con qué pagaron cada venta de la tienda y en cuántos días se libera, según la cuenta de Mercado Pago.
export async function mercadoPagoOrderDetails(userId:string,since:string) {
  const DAY=24*60*60*1000;
  const rows=await database().prepare("SELECT order_provider,order_id,method,detail_json,approved_at,release_at FROM mercadopago_payments WHERE user_id=? AND order_id IS NOT NULL AND approved_at>=? AND status IN ('approved','in_mediation') ORDER BY amount")
    .bind(userId,since).all<{order_provider:string;order_id:string;method:string|null;detail_json:string;approved_at:string;release_at:string|null}>();
  return new Map(rows.results.map(row=>{
    const detail=JSON.parse(row.detail_json) as {type?:string|null;installments?:number|null};
    const days=row.release_at?Math.round((Date.parse(row.release_at)-Date.parse(row.approved_at))/DAY):null;
    return [`${row.order_provider}|${row.order_id}`,{method:row.method||'',type:detail.type||null,installments:detail.installments||null,releaseDays:days===null?null:Math.max(0,days)}];
  }));
}

export async function countMercadoPagoOrders(userId:string,since:string,until:string) {
  const row=await database().prepare(`SELECT COUNT(*) AS total,COUNT(mp_commission_cost) AS matched FROM orders WHERE ${MP_ORDER} AND source_created_at>=? AND source_created_at<?`).bind(userId,since,until).first<{total:number;matched:number}>();
  return {total:Number(row?.total||0),matched:Number(row?.matched||0)};
}

// Pone en cada venta la comisión que cobró Mercado Pago de verdad: busca a qué venta corresponde cada
// cobro desde since y actualiza las que cambiaron (por ejemplo, si Mercado Pago devolvió parte del cargo).
export async function applyMercadoPagoCommissions(userId:string,since:string) {
  const DAY=24*60*60*1000;
  const [paymentRows,orderRows]=await Promise.all([
    database().prepare(`SELECT ${PAYMENT_COLUMNS} FROM mercadopago_payments p WHERE p.user_id=? AND p.approved_at>=? AND p.meli=0 AND p.currency='ARS' AND p.status IN ('approved','in_mediation')`).bind(userId,since).all<PaymentRow>(),
    database().prepare(`SELECT provider,external_order_id,total,source_created_at,mp_commission_cost,mp_withheld FROM orders WHERE ${MP_ORDER} AND source_created_at>=?`).bind(userId,new Date(Date.parse(since)-5*DAY).toISOString()).all<{provider:string;external_order_id:string;total:number;source_created_at:string;mp_commission_cost:number|null;mp_withheld:number|null}>(),
  ]);
  const payments=paymentRows.results.map(readPayment).filter(payment=>!isTransfer(payment));
  const orderKey=(provider:string|null,id:string|null)=>JSON.stringify([provider,id]);
  const orders=new Map(orderRows.results.map(row=>[orderKey(row.provider,row.external_order_id),row]));
  const linked=new Set(payments.filter(payment=>payment.orderId).map(payment=>orderKey(payment.orderProvider,payment.orderId)));
  const links=matchPayments(payments.filter(payment=>!payment.orderId).map(payment=>({id:payment.id,amount:payment.amount,approved:payment.approved!,reference:payment.reference})),
    [...orders].filter(([key])=>!linked.has(key)).map(([,row])=>({provider:row.provider,id:row.external_order_id,total:Number(row.total),created:row.source_created_at})));
  const byId=new Map(payments.map(payment=>[payment.id,payment]));
  const statements=links.map(link=>database().prepare('UPDATE mercadopago_payments SET order_provider=?,order_id=? WHERE user_id=? AND payment_id=?').bind(link.provider,link.orderId,userId,link.paymentId));
  let updated=0;
  for(const link of [...links,...payments.filter(payment=>payment.orderId).map(payment=>({paymentId:payment.id,provider:payment.orderProvider!,orderId:payment.orderId!}))]) {
    const order=orders.get(orderKey(link.provider,link.orderId)),cost=paymentCost(byId.get(link.paymentId)!);
    if(!order||!cost||(order.mp_commission_cost!==null&&Number(order.mp_commission_cost)===cost.commission&&Number(order.mp_withheld||0)===cost.withheld))continue;
    statements.push(database().prepare('UPDATE orders SET mp_commission_cost=?,mp_withheld=? WHERE user_id=? AND provider=? AND external_order_id=?').bind(cost.commission,cost.withheld,userId,link.provider,link.orderId));updated++;
  }
  for(let index=0;index<statements.length;index+=100)await database().batch(statements.slice(index,index+100));
  return {linked:links.length,updated};
}
