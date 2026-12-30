import {orderLocations,tiendanubeLocations,tiendanubePlaces} from './stock-places';
import {placedLocations,saveStockLocations} from '../db/stock-places';
import { env } from './env';
import { archiveProduct, claimSourceCommissionCheck, claimWebhookEvent, countOrdersAwaitingSourceCommission, getKnownPaymentDetails, recordSourceCommissionMiss, disconnectIntegrationByStore, finishReconciliationRun, getIntegrationCredentials, getIntegrationUser, getOrderForCommissionLookup, getOrdersAwaitingSourceCommission, getRetryableWebhookEvents, getSyncStatus, getVariantStoreCosts, markSyncCompleted, markSyncFailed, markSyncStarted, markWebhookEventFailed, markWebhookEventProcessed, markWebhookFailed, markWebhookProcessed, markWebhooksRegistered, registerWebhookEvent, resetSourceCommissionChecks, saveSourceCommission, saveTiendanubePlan, startReconciliationRun, type SyncedOrder, type SyncedProduct, upsertOrders, upsertProducts } from '../db/database';
import { decryptToken } from './token-crypto';
import { merchantShippingCost } from './tiendanube-shipping';
import { tiendanubeCategories, tiendanubeOrderExtras } from './order-customer';
import { checkoutContact, normalizeTiendanubeCheckout, type AbandonedCart } from './abandoned-carts';
import { purgeOldCartContacts, upsertAbandonedCarts } from '../db/database';
import { contactBackfillDone, contactBackfillSince, fillContactKeys } from '../db/cart-recovery';
import { encryptToken } from './token-crypto';
import { merchantCommissionCost } from './tiendanube-commissions';
import { tiendanubeFetch, tiendanubeRetryDelay } from './tiendanube-http';
import { countPendingOrigins, markOriginsChecked, newestPendingOrigin, saveOrderOrigins } from '../db/customer-origin';
import { landingUtm } from './order-customer';
import { subscriptionOf } from './order-subscription';
import { closeSubscriptions, pendingSubscriptions, saveSubscriptions } from '../db/order-subscriptions';
import { TIENDANUBE_LOGIN_URL, tiendanubeAdminHost, tiendanubeAppsAdminLink } from './tiendanube-admin';
import { saveAdminHost } from '../db/dispatch';
import {claimImportJob,checkpointImportJob,releaseImportJob,markSyncPending,recoverableSkippedOrders,forgetSkippedOrder} from '../db/database';
import {IMPORT_PAGE_SIZE,IMPORT_VERSION,advanceImportWindow,importOrdersPath,newImportProgress,parseImportProgress,splitImportWindow} from './ingestion-progress';

type UnknownRecord = Record<string,unknown>;
type TiendanubeRuntime = {TIENDANUBE_CLIENT_ID?:string;TIENDANUBE_CLIENT_SECRET?:string;TOKEN_ENCRYPTION_KEY?:string;RENTIA_PUBLIC_ORIGIN?:string};
export type TiendanubeWebhookPayload = {store_id:string|number;event:string;id?:string|number};

const automaticEvents=['order/created','order/updated','order/paid','order/cancelled','order/edited','product/created','product/updated','product/deleted','app/uninstalled'] as const;

function record(value:unknown):UnknownRecord { return value&&typeof value==='object'&&!Array.isArray(value)?value as UnknownRecord:{}; }
function list(value:unknown):unknown[] { return Array.isArray(value)?value:[]; }
function text(value:unknown) { return value===null||value===undefined?'':String(value); }
function number(value:unknown) { const parsed=Number(value); return Number.isFinite(parsed)?parsed:0; }
function nullableNumber(value:unknown) { if (value===null||value===undefined||value==='') return null; const parsed=Number(value); return Number.isFinite(parsed)?parsed:null; }
function translated(value:unknown) {
  if (typeof value==='string') return value;
  const values=record(value);
  return text(values.es||values.pt||values.en||Object.values(values)[0]);
}

function runtime() { return env as unknown as TiendanubeRuntime; }

// Tiendanube pide identificar la app con su nombre y el mail de contacto.
function apiHeaders(token:string) {
  return {authorization:`Bearer ${token}`,'user-agent':'Rentia (hola@rentiaapp.com)','content-type':'application/json'};
}

// 401 = Tiendanube ya no acepta el permiso (la app se desinstaló o se revocó el acceso).
async function markRevoked(storeId:string) {
  try { await disconnectIntegrationByStore('tiendanube',storeId); } catch { /* la conciliación vuelve a intentarlo */ }
}

async function apiRequest(storeId:string,token:string,path:string,init:RequestInit={},notFoundValue?:unknown,version='v1') {
  const response=await tiendanubeFetch(storeId,`https://api.tiendanube.com/${version}/${storeId}/${path}`,{...init,headers:{...apiHeaders(token),...(init.headers||{})}});
  if (response.status===404&&notFoundValue!==undefined) {await response.body?.cancel();return notFoundValue;}
  if (response.status===401) await markRevoked(storeId);
  if (!response.ok) {await response.body?.cancel();throw new Error(`Tiendanube respondió ${response.status} al consultar ${path.split('?')[0]}`);}
  if (response.status===204) return null;
  const body=await response.text();
  return body?JSON.parse(body) as unknown:null;
}

async function fetchCollection(storeId:string,token:string,path:string) {
  const output:UnknownRecord[]=[];
  for (let page=1;;page++) {
    const separator=path.includes('?')?'&':'?';
    const rows=list(await apiRequest(storeId,token,`${path}${separator}page=${page}&per_page=200`,{},[])).map(record);
    output.push(...rows);
    if (rows.length<200) break;
  }
  return output;
}

// Nombres de los depósitos (Inventario · Depósitos). Solo si la tienda tiene stock en más de uno. Es un dato de
// más: si falla, la sincronización sigue igual y la conexión no se toca. Sin permiso para leer los depósitos,
// el nombre sale de las últimas ventas, que dicen de cuál salió cada una.
async function syncLocations(userId:string,storeId:string,token:string) {
  try {
    const {used,unnamed}=await placedLocations(userId,'tiendanube');
    if(used<2)return;
    const response=await tiendanubeFetch(storeId,`https://api.tiendanube.com/2025-03/${storeId}/locations`,{headers:apiHeaders(token)});
    if(response.ok){
      const locations=tiendanubeLocations(await response.json());
      if(locations.length)await saveStockLocations(userId,'tiendanube',locations,true);
      return;
    }
    await response.body?.cancel();
    if(!unnamed)return;
    const sales=await tiendanubeFetch(storeId,`https://api.tiendanube.com/v1/${storeId}/orders?aggregates=fulfillment_orders&per_page=100`,{headers:apiHeaders(token)});
    if(!sales.ok){await sales.body?.cancel();return;}
    const found=orderLocations(await sales.json());
    if(found.length)await saveStockLocations(userId,'tiendanube',found,false);
  } catch { /* se vuelve a intentar en la próxima sincronización */ }
}

class CollectionWindowTooLarge extends Error {}

async function fetchImportPage(storeId:string,token:string,path:string) {
  const response=await tiendanubeFetch(storeId,`https://api.tiendanube.com/v1/${storeId}/${path}`,{headers:apiHeaders(token)});
  const total=Number(response.headers.get('x-total-count')||0);
  if(path.startsWith('orders?')&&total>10000){await response.body?.cancel();throw new CollectionWindowTooLarge();}
  if(response.status===404){await response.body?.cancel();return [];}
  if(response.status===401)await markRevoked(storeId);
  if(!response.ok){
    const body=await response.text();
    if((response.status===400||response.status===422)&&/(?:10[.,]?000|too many|maximum.*(?:orders|results)|(?:query|result).*limit)/i.test(body))throw new CollectionWindowTooLarge();
    throw new Error(`Tiendanube respondió ${response.status}; el lote quedó pendiente para reintentar.`);
  }
  const rows=await response.json() as unknown;
  if(!Array.isArray(rows))throw new Error('Tiendanube no devolvió una lista válida. No se avanzó la importación.');
  return rows.map(record);
}

async function fetchResource(storeId:string,token:string,path:string,version='v1') {
  return record(await apiRequest(storeId,token,path,{},undefined,version));
}

function needsPaymentDetails(order:UnknownRecord) {
  if (text(order.payment_status)!=='paid'||!/(?:pago[-_ ]?nube|nuvem[-_ ]?pago)/i.test(text(order.gateway))) return false;
  const details=record(order.payment_details);
  const method=text(details.method)||text(details.type);
  return !method||method==='custom'&&!text(details.credit_card_company)||nullableNumber(details.installments)===null;
}

function mergePaymentDetails(order:UnknownRecord,sources:UnknownRecord[]) {
  const merged={...record(order.payment_details)};
  for (const source of sources) {
    for (const field of ['method','type','credit_card_company','installments']) {
      if (source[field]!==null&&source[field]!==undefined&&source[field]!=='') merged[field]=source[field];
    }
  }
  order.payment_details=merged;
}

type KnownPaymentDetails=Map<string,{paymentType:string;installments:number}>;
// Lo que Rentia ya sabe del pago (guardado en una consulta anterior) completa la orden sin
// volver a pedirla a la API.
function applyKnownPaymentDetails(orders:UnknownRecord[],known:KnownPaymentDetails) {
  for (const order of orders) {
    const saved=known.get(text(order.id));
    if (saved&&needsPaymentDetails(order)) mergePaymentDetails(order,[{method:saved.paymentType,installments:saved.installments}]);
  }
}

async function paidHistoryMethod(storeId:string,token:string,orderId:string) {
  const history=await apiRequest(storeId,token,`orders/${encodeURIComponent(orderId)}/history/values`,{},[],'2025-03').catch(()=>[]);
  const paidHistory=list(history).map(record)
    .filter(entry=>text(entry.status).toUpperCase()==='PAID'&&number(entry.total_paid_diff)>0)
    .sort((a,b)=>text(b.closed_at||b.happened_at).localeCompare(text(a.closed_at||a.happened_at)));
  return text(paidHistory[0]?.gateway_method);
}

async function enrichPaymentDetails(storeId:string,token:string,orders:UnknownRecord[],known:KnownPaymentDetails=new Map(),options:{singleOrder?:boolean}={}) {
  // The list and webhook payloads can omit payment_details. Query both order
  // versions and the value history before declaring a Pago Nube commission
  // unavailable. Tiendanube documents gateway_method on the PAID history entry
  // even when payment_details.method is null on the order itself.
  // Orders whose payment Rentia already knows are not requested again.
  applyKnownPaymentDetails(orders,known);
  const candidates=orders.filter(needsPaymentDetails).slice(0,5);
  for (let index=0;index<candidates.length;index+=5) {
    await Promise.all(candidates.slice(index,index+5).map(async order=>{
      try {
        const orderId=encodeURIComponent(text(order.id));
        // A single order was just read from v1: asking v1 again would repeat the same call.
        const [legacy,detailed]=await Promise.all([
          options.singleOrder?Promise.resolve({}):fetchResource(storeId,token,`orders/${orderId}`).catch(()=>({})),
          fetchResource(storeId,token,`orders/${orderId}`,'2025-03').catch(()=>({})),
        ]);
        mergePaymentDetails(order,[record(record(legacy).payment_details),record(record(detailed).payment_details)]);
        // The history only adds the method: ask for it only when the method is still missing.
        if (text(record(order.payment_details).method)) return;
        const historyMethod=await paidHistoryMethod(storeId,token,text(order.id));
        if (historyMethod) mergePaymentDetails(order,[{method:historyMethod}]);
      } catch {
        // The original order and the real provider charge remain authoritative.
      }
    }));
  }
}

function normalizeProducts(rows:UnknownRecord[]):SyncedProduct[] {
  return rows.map(product=>({
    externalId:text(product.id),
    name:translated(product.name)||'Producto sin nombre',
    imageUrl:text(record(list(product.images)[0]).src)||null,
    published:product.published!==false,
    createdAt:text(product.created_at)||null,
    updatedAt:text(product.updated_at)||null,
    categories:tiendanubeCategories(product),
    variants:list(product.variants).map(value=>{
      const variant=record(value);
      return {externalId:text(variant.id),name:list(variant.values).map(translated).filter(Boolean).join(' / ').slice(0,120)||null,sku:text(variant.sku)||null,price:number(variant.price),cost:number(variant.cost),stock:nullableNumber(variant.stock),stockManagement:Boolean(variant.stock_management),places:nullableNumber(variant.stock)===null?null:tiendanubePlaces(variant.inventory_levels)};
    }).filter(variant=>Boolean(variant.externalId)),
  })).filter(product=>Boolean(product.externalId));
}

function normalizeOrders(rows:UnknownRecord[],costs:Map<string,number>):SyncedOrder[] {
  return rows.map(order=>{
    const payment=record(order.payment_details);
    const reportedPaymentType=text(payment.method)||text(payment.type);
    const paymentType=reportedPaymentType==='custom'&&text(payment.credit_card_company)
      ?'credit_card'
      :reportedPaymentType||(text(payment.credit_card_company)?'credit_card':null);
    return {
    externalId:text(order.id),number:text(order.number)||null,currency:text(order.currency)||'ARS',status:text(order.status)||'open',paymentStatus:text(order.payment_status)||'pending',paymentMethod:text(order.gateway)||reportedPaymentType||null,paymentType,paymentInstallments:nullableNumber(payment.installments),shippingStatus:text(order.shipping_status)||null,
    ...tiendanubeOrderExtras(order),shippingCost:merchantShippingCost(order),total:number(order.total),subtotal:number(order.subtotal),discount:number(order.discount),createdAt:text(order.created_at)||new Date().toISOString(),updatedAt:text(order.updated_at)||null,
    items:list(order.products).map((value,index)=>{
      const item=record(value); const variantId=text(item.variant_id)||null;
      return {externalLineId:text(item.id)||`${text(order.id)}-${index}`,productId:text(item.product_id)||null,variantId,name:text(item.name)||'Producto',sku:text(item.sku)||null,quantity:Math.max(0,Math.round(number(item.quantity))),unitPrice:number(item.price),unitCost:variantId?costs.get(variantId)||0:0};
    }),
  }}).filter(order=>Boolean(order.externalId));
}

const WEBHOOK_CHECK_MS=24*60*60*1000;
// A paid order whose charge is still unknown is asked again at most every 6 hours.
const COMMISSION_RECHECK_MS=6*60*60*1000;
type CommissionSyncResult={outcome:'imported'|'unavailable'|'retry';retryAfterMs?:number};
type CommissionBatch={checked:number;imported:number;unavailable:number;retry:number;remaining:number;missing:number;checkedBefore:string;retryAfterMs:number};
type OrderTransactionsResult={transactions:unknown[]|null;source:'order_aggregate'|'transactions_endpoint'|null;httpStatus:number;retryAfterMs?:number;order?:UnknownRecord};

async function fetchOrderTransactions(storeId:string,token:string,orderId:string):Promise<OrderTransactionsResult> {
  const encodedOrderId=encodeURIComponent(orderId);
  const aggregateResponse=await tiendanubeFetch(storeId,`https://api.tiendanube.com/2025-03/${storeId}/orders/${encodedOrderId}?aggregates=transactions`,{headers:apiHeaders(token)},0);
  if (aggregateResponse.ok) {
    const order=record(await aggregateResponse.json() as unknown);
    if (Array.isArray(order.transactions)) return {transactions:order.transactions,source:'order_aggregate',httpStatus:aggregateResponse.status,order};
  }
  // A temporary error is not evidence that the transaction endpoint is absent.
  if (aggregateResponse.status===429||aggregateResponse.status>=500) {
    const retryAfterMs=tiendanubeRetryDelay(aggregateResponse);
    await aggregateResponse.body?.cancel();
    return {transactions:null,source:null,httpStatus:aggregateResponse.status,retryAfterMs};
  }
  if (!aggregateResponse.ok) await aggregateResponse.body?.cancel();
  if (aggregateResponse.status===401) return {transactions:null,source:null,httpStatus:401};

  // Compatibility fallback for stores whose API version still exposes the
  // collection as a subresource. The order aggregate remains the main flow.
  const transactionsResponse=await tiendanubeFetch(storeId,`https://api.tiendanube.com/2025-03/${storeId}/orders/${encodedOrderId}/transactions`,{headers:apiHeaders(token)},0);
  if (transactionsResponse.ok) {
    const transactions=await transactionsResponse.json() as unknown;
    if (Array.isArray(transactions)) return {transactions,source:'transactions_endpoint',httpStatus:transactionsResponse.status};
  }
  const transient=transactionsResponse.status===429||transactionsResponse.status>=500;
  if (!transactionsResponse.ok) await transactionsResponse.body?.cancel();
  return {transactions:null,source:null,httpStatus:transient?transactionsResponse.status:aggregateResponse.ok?transactionsResponse.status:aggregateResponse.status,retryAfterMs:transient?tiendanubeRetryDelay(transactionsResponse):undefined};
}

// An explicit, owner-only check keeps the upstream status visible without
// exposing the access token or the customer's payment information.
export async function diagnoseTiendanubeCommission(userId:string,orderId:string) {
  const order=await getOrderForCommissionLookup(userId,'tiendanube',orderId);
  if (!order) return {outcome:'order_not_found' as const};
  if (order.payment_status!=='paid'||order.status==='cancelled') return {outcome:'not_paid' as const};
  const integration=await getIntegrationCredentials(userId,'tiendanube');
  if (!integration) return {outcome:'not_connected' as const};
  const config=runtime();
  if (!config.TOKEN_ENCRYPTION_KEY) throw new Error('Falta la clave de cifrado del servidor');
  const token=await decryptToken(integration.encrypted_access_token,integration.token_iv,config.TOKEN_ENCRYPTION_KEY);
  try {
    const result=await fetchOrderTransactions(integration.external_store_id,token,orderId);
    if (!result.transactions) return {outcome:'upstream_error' as const,httpStatus:result.httpStatus};
    const transactions=result.transactions;
    const commission=merchantCommissionCost(transactions,order.currency);
    const paid=transactions.map(record).filter(transaction=>String(transaction.status).toLowerCase()==='paid');
    const chargeTypes=[...new Set(paid.flatMap(transaction=>list(record(transaction.info).merchant_charges).map(charge=>text(record(charge).type))).filter(Boolean))];
    if (commission===null) await recordSourceCommissionMiss(userId,'tiendanube',orderId);
    else await saveSourceCommission(userId,'tiendanube',orderId,commission);
    if (commission===null) return {outcome:'no_charge' as const,httpStatus:result.httpStatus,source:result.source,transactionCount:transactions.length,paidTransactions:paid.length,chargeTypes};
    return {outcome:'imported' as const,httpStatus:result.httpStatus,source:result.source,commission,transactionCount:transactions.length,paidTransactions:paid.length,chargeTypes};
  } catch {
    return {outcome:'network_error' as const};
  }
}

// Each order is asked a few times at most: a charge that is not reported yet is retried
// later, further apart each time (lib/commission-retries.ts, only while the order is recent), and then
// the order is closed, so Rentia does not request the same order again and again.
async function storeOrderCommission(userId:string,orderId:string,currency:string,result:OrderTransactionsResult,livePayment=false):Promise<CommissionSyncResult> {
  // Some payment providers do not expose merchant charges. Keep the
  // configured rule as fallback instead of treating missing data as $0.
  if (!result.transactions&&result.httpStatus===404) {
    await saveSourceCommission(userId,'tiendanube',orderId,null);
    return {outcome:'unavailable'};
  }
  if (!result.transactions) {
    // A rate limit pauses the batch and the order is resumed in the same run; any other
    // failure counts as one of the few attempts.
    if (result.httpStatus!==429) await recordSourceCommissionMiss(userId,'tiendanube',orderId,{livePayment});
    return {outcome:'retry',retryAfterMs:result.retryAfterMs||2000};
  }
  const commission=merchantCommissionCost(result.transactions,currency);
  if (commission===null) {
    await recordSourceCommissionMiss(userId,'tiendanube',orderId,{livePayment});
    return {outcome:'unavailable'};
  }
  await saveSourceCommission(userId,'tiendanube',orderId,commission);
  return {outcome:'imported'};
}

async function syncOrderCommission(userId:string,storeId:string,token:string,orderId:string,currency:string):Promise<CommissionSyncResult> {
  try {
    return await storeOrderCommission(userId,orderId,currency,await fetchOrderTransactions(storeId,token,orderId));
  } catch {
    // A transient payment API failure must not interrupt order synchronization.
    await recordSourceCommissionMiss(userId,'tiendanube',orderId).catch(()=>undefined);
    return {outcome:'retry',retryAfterMs:2000};
  }
}

async function syncCommissionBatch(userId:string,storeId:string,token:string,checkedBefore=new Date().toISOString(),limit=20):Promise<CommissionBatch> {
  const awaiting=await getOrdersAwaitingSourceCommission(userId,'tiendanube',limit,checkedBefore);
  const results:CommissionSyncResult[]=[];
  for (const order of awaiting) {
    const result=await syncOrderCommission(userId,storeId,token,order.external_order_id,order.currency);
    results.push(result);
    // Leave failed lookups eligible, pause and resume in the next HTTP batch.
    if (result.outcome==='retry') break;
  }
  const [remaining,missing]=await Promise.all([countOrdersAwaitingSourceCommission(userId,'tiendanube',checkedBefore),countOrdersAwaitingSourceCommission(userId,'tiendanube')]);
  return {checked:results.filter(result=>result.outcome!=='retry').length,imported:results.filter(result=>result.outcome==='imported').length,unavailable:results.filter(result=>result.outcome==='unavailable').length,retry:results.filter(result=>result.outcome==='retry').length,remaining,missing,checkedBefore,retryAfterMs:Math.max(0,...results.map(result=>result.retryAfterMs||0))};
}

// A separate batch lets the panel finish a large historical import with one
// click without repeating product, order and webhook synchronization.
export async function syncPendingTiendanubeCommissions(userId:string,checkedBefore?:string) {
  const integration=await getIntegrationCredentials(userId,'tiendanube');
  if (!integration) throw new Error('Tiendanube no está conectada');
  const encryptionKey=runtime().TOKEN_ENCRYPTION_KEY;
  if (!encryptionKey) throw new Error('Falta la clave de cifrado del servidor');
  const token=await decryptToken(integration.encrypted_access_token,integration.token_iv,encryptionKey);
  return syncCommissionBatch(userId,integration.external_store_id,token,checkedBefore);
}

export async function verifyTiendanubeWebhook(rawBody:string,signature:string|null) {
  const secret=runtime().TIENDANUBE_CLIENT_SECRET;
  if (!secret||!signature||!/^[a-f0-9]{64}$/i.test(signature)) return false;
  const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const signed=await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(rawBody));
  const expected=Array.from(new Uint8Array(signed),byte=>byte.toString(16).padStart(2,'0')).join('');
  if (expected.length!==signature.length) return false;
  let difference=0;
  for (let index=0;index<expected.length;index++) difference|=expected.charCodeAt(index)^signature.toLowerCase().charCodeAt(index);
  return difference===0;
}

// Nombre de la tienda, para completar el registro cuando instalan la app desde la tienda de apps.
export async function tiendanubeStoreName(storeId:string,token:string) {
  const store=record(await fetchResource(storeId,token,'store').catch(()=>({})));
  const name=store.name;
  const value=typeof name==='string'?name:text(record(name).es)||text(record(name).pt)||text(Object.values(record(name))[0]);
  return value.trim().slice(0,80)||null;
}

// Link público de un producto en la tienda y sus precios (el de oferta, si tiene), para usarlo en un anuncio.
// La descripción llega por idioma y con el formato de la tienda: queda solo el texto, recortado.
export function plainDescription(value:unknown) {
  const byLanguage=record(value),html=typeof value==='string'?value:text(byLanguage.es||Object.values(byLanguage).find(Boolean));
  return html.replace(/<(style|script)[\s\S]*?<\/\1>/gi,' ').replace(/<[^>]*>/g,' ').replace(/&nbsp;/g,' ').replace(/&amp;/g,'&').replace(/&[a-z#0-9]+;/gi,' ').replace(/\s+/g,' ').trim().slice(0,1500);
}
export async function tiendanubeProductForAd(userId:string,productId:string):Promise<{link:string;prices:number[];description:string}> {
  const integration=await getIntegrationCredentials(userId,'tiendanube'),config=runtime();
  if(!integration||!config.TOKEN_ENCRYPTION_KEY)return {link:'',prices:[],description:''};
  const token=await decryptToken(integration.encrypted_access_token,integration.token_iv,config.TOKEN_ENCRYPTION_KEY);
  const product=await fetchResource(integration.external_store_id,token,`products/${productId}?fields=id,canonical_url,description,variants`);
  const prices=list(product.variants).map(record).map(variant=>Number(variant.promotional_price)||Number(variant.price)).filter(price=>price>0);
  return {link:text(product.canonical_url).replace(/^http:/,'https:'),prices:[...new Set(prices)],description:plainDescription(product.description)};
}

// Link a la pantalla de aplicaciones del Administrador Nube de la tienda conectada (para desinstalar Rentia).
export async function tiendanubeAppsAdminUrl(userId:string) {
  const integration=await getIntegrationCredentials(userId,'tiendanube');
  const config=runtime();
  if (!integration||!config.TOKEN_ENCRYPTION_KEY) return TIENDANUBE_LOGIN_URL;
  try {
    const token=await decryptToken(integration.encrypted_access_token,integration.token_iv,config.TOKEN_ENCRYPTION_KEY);
    return tiendanubeAppsAdminLink(await fetchResource(integration.external_store_id,token,'store'));
  } catch { return TIENDANUBE_LOGIN_URL; }
}

export function tiendanubeWebhookUrl(requestUrl:string) {
  const origin=(runtime().RENTIA_PUBLIC_ORIGIN||new URL(requestUrl).origin).replace(/\/$/,'');
  return `${origin}/api/webhooks/tiendanube`;
}

export async function ensureTiendanubeWebhooks(userId:string,storeId:string,token:string,callbackUrl:string) {
  try {
    const existing=await fetchCollection(storeId,token,`webhooks?url=${encodeURIComponent(callbackUrl)}`);
    const registered=new Set(existing.map(webhook=>`${text(webhook.event)}|${text(webhook.url)}`));
    let created=0;
    for (const event of automaticEvents) {
      if (registered.has(`${event}|${callbackUrl}`)) continue;
      await apiRequest(storeId,token,'webhooks',{method:'POST',body:JSON.stringify({event,url:callbackUrl})});
      created++;
    }
    await markWebhooksRegistered(userId,'tiendanube');
    return {active:true,created,total:automaticEvents.length};
  } catch (error) {
    const message=error instanceof Error?error.message:'No pudimos activar la actualización automática';
    await markWebhookFailed(userId,'tiendanube',message);
    throw error;
  }
}

export async function ensureTiendanubeWebhooksForUser(userId:string,requestUrl:string) {
  const config=runtime();
  const integration=await getIntegrationCredentials(userId,'tiendanube');
  if (!integration) throw new Error('Tiendanube no está conectada');
  if (!config.TOKEN_ENCRYPTION_KEY) throw new Error('Falta la clave de cifrado del servidor');
  const token=await decryptToken(integration.encrypted_access_token,integration.token_iv,config.TOKEN_ENCRYPTION_KEY);
  return ensureTiendanubeWebhooks(userId,integration.external_store_id,token,tiendanubeWebhookUrl(requestUrl));
}

export async function processTiendanubeWebhook(payload:TiendanubeWebhookPayload) {
  const storeId=text(payload.store_id);
  const event=text(payload.event);
  const resourceId=text(payload.id);
  if (!storeId||!event) throw new Error('Webhook incompleto');
  const integrationUser=await getIntegrationUser('tiendanube',storeId);
  if (!integrationUser) return {ignored:true,reason:'store_not_connected'};
  if (event==='app/uninstalled') {
    await disconnectIntegrationByStore('tiendanube',storeId);
    return {processed:true,event};
  }
  if (!automaticEvents.includes(event as typeof automaticEvents[number])) return {ignored:true,reason:'event_not_used'};
  if (!resourceId) throw new Error('El webhook no incluye el recurso');
  const config=runtime();
  const integration=await getIntegrationCredentials(integrationUser.user_id,'tiendanube');
  if (!integration||!config.TOKEN_ENCRYPTION_KEY) throw new Error('La conexión de Tiendanube no está disponible');
  try {
    const token=await decryptToken(integration.encrypted_access_token,integration.token_iv,config.TOKEN_ENCRYPTION_KEY);
    if (event==='product/deleted') await archiveProduct(integrationUser.user_id,'tiendanube',resourceId);
    else if (event.startsWith('product/')) {
      const product=await fetchResource(storeId,token,`products/${encodeURIComponent(resourceId)}`);
      await upsertProducts(integrationUser.user_id,'tiendanube',normalizeProducts([product]));
    } else if (event.startsWith('order/')) {
      const userId=integrationUser.user_id;
      const [order,costs,known]=await Promise.all([
        fetchResource(storeId,token,`orders/${encodeURIComponent(resourceId)}?aggregates=fulfillment_orders`),
        getVariantStoreCosts(userId,'tiendanube'),
        getKnownPaymentDetails(userId,'tiendanube',[resourceId]),
      ]);
      applyKnownPaymentDetails([order],known);
      await upsertOrders(userId,'tiendanube',normalizeOrders([order],costs));
      // Tiendanube sends several events for one sale (created, paid, updated…), often at the
      // same time. Only the delivery that claims the order asks for its payment, once, with
      // a single call that brings both the charges and the payment details.
      if (order.payment_status==='paid'&&order.status!=='cancelled'&&await claimSourceCommissionCheck(userId,'tiendanube',resourceId,COMMISSION_RECHECK_MS)) {
        let result:OrderTransactionsResult;
        try { result=await fetchOrderTransactions(storeId,token,resourceId); }
        catch { result={transactions:null,source:null,httpStatus:0}; }
        // La misma respuesta dice si es de una suscripción: no hace falta otra consulta.
        const subscription=result.order?subscriptionOf(result.order):null;
        if (subscription!==null) await saveSubscriptions(userId,[{id:resourceId,subscription}]);
        if (needsPaymentDetails(order)) {
          if (result.order) mergePaymentDetails(order,[record(result.order.payment_details)]);
          if (!text(record(order.payment_details).method)) {
            const historyMethod=await paidHistoryMethod(storeId,token,resourceId);
            if (historyMethod) mergePaymentDetails(order,[{method:historyMethod}]);
          }
          await upsertOrders(userId,'tiendanube',normalizeOrders([order],costs));
        }
        await storeOrderCommission(userId,resourceId,text(order.currency)||'ARS',result,true);
      }
    }
    await markWebhookProcessed(integrationUser.user_id,'tiendanube');
    return {processed:true,event,resourceId};
  } catch (error) {
    await markWebhookFailed(integrationUser.user_id,'tiendanube',error instanceof Error?error.message:'Error procesando el webhook');
    throw error;
  }
}

export async function handleTiendanubeWebhook(rawBody:string,payload:TiendanubeWebhookPayload,deliveryId:string|null) {
  const storeId=text(payload.store_id);
  const event=text(payload.event);
  const resourceId=text(payload.id)||null;
  if (!storeId||!event) throw new Error('Webhook incompleto');
  const integrationUser=await getIntegrationUser('tiendanube',storeId);
  const eventKey=`tiendanube:${deliveryId||crypto.randomUUID()}`;
  const registration=await registerWebhookEvent({provider:'tiendanube',eventKey,userId:integrationUser?.user_id||null,storeId,eventType:event,resourceId,payloadJson:rawBody});
  if (!registration.claimed) return {duplicate:true,status:registration.event.status,event,resourceId};
  try {
    const result=await processTiendanubeWebhook(payload);
    await markWebhookEventProcessed(registration.event.id,integrationUser?.user_id||null);
    return {...result,deliveryRecorded:true};
  } catch (error) {
    const message=error instanceof Error?error.message:'Error procesando el webhook';
    await markWebhookEventFailed(registration.event.id,integrationUser?.user_id||null,message);
    throw error;
  }
}

export async function retryFailedTiendanubeWebhooks(userId:string,limit=20) {
  const queued=await getRetryableWebhookEvents('tiendanube',userId,limit);
  let recovered=0;
  let failed=0;
  for (const queuedEvent of queued.results) {
    const event=await claimWebhookEvent(queuedEvent.id);
    if (!event) continue;
    try {
      const payload=JSON.parse(event.payload_json) as TiendanubeWebhookPayload;
      await processTiendanubeWebhook(payload);
      await markWebhookEventProcessed(event.id,userId);
      recovered++;
    } catch (error) {
      failed++;
      await markWebhookEventFailed(event.id,userId,error instanceof Error?error.message:'Error procesando el webhook');
    }
  }
  return {queued:queued.results.length,recovered,failed};
}

export async function reconcileTiendanube(userId:string,requestUrl:string,triggerSource:'manual'|'panel'|'scheduled'='manual') {
  const runId=await startReconciliationRun(userId,'tiendanube',triggerSource);
  try {
    const retry=await retryFailedTiendanubeWebhooks(userId);
    let automatic=true;
    let automaticError:string|null=null;
    // The webhook list is checked at most once a day on automatic runs: asking for it on every
    // run would repeat the same API call. A manual update always checks it.
    const status=triggerSource==='manual'?null:await getSyncStatus(userId,'tiendanube').catch(()=>null);
    const registeredAt=Date.parse(status?.webhooks_registered_at||'');
    const webhooksFresh=status?.webhook_status==='active'&&Number.isFinite(registeredAt)&&Date.now()-registeredAt<WEBHOOK_CHECK_MS;
    if (!webhooksFresh) {
      try { await ensureTiendanubeWebhooksForUser(userId,requestUrl); }
      catch (error) { automatic=false;automaticError=error instanceof Error?error.message:'No pudimos activar los webhooks'; }
    }
    const sync=await syncTiendanube(userId,triggerSource!=='manual');
    // Los carritos no frenan la conciliación: si Tiendanube falla, se reintentan en la próxima vuelta.
    await syncAbandonedCheckouts(userId).catch(()=>undefined);
    const recoveredOrders=await recoverSkippedTiendanubeOrders(userId).catch(()=>0);
    const summary={...sync,retry,automatic,automaticError,recoveredOrders};
    await finishReconciliationRun(runId,sync.pending?'pending':'success',summary);
    return summary;
  } catch (error) {
    const message=error instanceof Error?error.message:'Error desconocido de conciliación';
    await finishReconciliationRun(runId,'failed',{},message);
    throw error;
  }
}

// Valor por origen: busca por dónde llegaron las compras que Rentia leyó antes de guardar las UTM. Va de la
// más nueva a la más vieja, de a 15 días, y solo guarda ese dato: no reimporta ni cambia las ventas.
export async function completeTiendanubeOrigins(userId:string,budgetMs=20_000) {
  const integration=await getIntegrationCredentials(userId,'tiendanube'),config=runtime();
  if(!integration||!config.TOKEN_ENCRYPTION_KEY)throw new Error('tiendanube_not_connected');
  const token=await decryptToken(integration.encrypted_access_token,integration.token_iv,config.TOKEN_ENCRYPTION_KEY);
  const deadline=Date.now()+budgetMs;
  let found=0,days=15;
  for(;;) {
    const newest=await newestPendingOrigin(userId);
    if(!newest||Date.now()>=deadline)break;
    const end=Date.parse(newest),since=new Date(end-days*86_400_000).toISOString();
    if(!Number.isFinite(end))break;
    try {
      for(let page=1;;page++) {
        const query=new URLSearchParams({created_at_min:since,created_at_max:new Date(end+1000).toISOString(),page:String(page),per_page:String(IMPORT_PAGE_SIZE)});
        const orders=await fetchImportPage(integration.external_store_id,token,`orders?${query}`);
        // Si Tiendanube no informa la página de entrada, no se sabe: no es lo mismo que "sin UTM".
        found+=await saveOrderOrigins(userId,orders.filter(order=>order.landing_url!==undefined).map(order=>({id:text(order.id),utm:landingUtm(text(order.landing_url))||''})));
        if(orders.length<IMPORT_PAGE_SIZE)break;
      }
    } catch(error) {
      if(!(error instanceof CollectionWindowTooLarge)||days===1)throw error;
      days=1;continue;
    }
    await markOriginsChecked(userId,since,newest);
  }
  return {found,left:await countPendingOrigins(userId)};
}

// Cuáles son de una suscripción y si es la primera compra o una renovación. Solo lo dice la versión nueva de la API, así que
// se pide aparte y una sola vez por orden: de la más nueva a la más vieja, hasta 13 meses, con pocas consultas por vuelta.
const SUBSCRIPTION_HISTORY_MS=400*86_400_000;
export async function syncSubscriptions(userId:string,storeId:string,token:string,requests=12,now=Date.now()) {
  let days=15,brief=true;
  while(requests>0) {
    const pending=await pendingSubscriptions(userId,new Date(now-SUBSCRIPTION_HISTORY_MS).toISOString());
    if(!pending)return;
    const end=Date.parse(pending.last),start=Math.max(Date.parse(pending.first),end-days*86_400_000);
    if(!Number.isFinite(end)||!Number.isFinite(start))return;
    let complete=false;
    for(let page=1;page<=(days===1?50:5)&&requests>0;page++) {
      requests--;
      const query=new URLSearchParams({created_at_min:new Date(start-1000).toISOString(),created_at_max:new Date(end+1000).toISOString(),page:String(page),per_page:'200',...(brief?{fields:'id,is_subscription,is_subscription_initial'}:{})});
      const orders=list(await apiRequest(storeId,token,`orders?${query}`,{},[],'2025-03')).map(record);
      if(orders.length&&orders.every(order=>subscriptionOf(order)===null)) {
        // Si no lo informa pidiendo solo esos datos, se prueba una vez con la orden entera. Si tampoco, cuentan como comunes y queda anotado.
        if(brief){brief=false;page--;continue;}
        console.warn(JSON.stringify({tag:'tiendanube-subscriptions',message:'flags_missing',orders:orders.length}));
      }
      await saveSubscriptions(userId,orders.map(order=>({id:text(order.id),subscription:subscriptionOf(order)??''})).filter(row=>row.id));
      if(orders.length<200){complete=true;break;}
    }
    if(complete)await closeSubscriptions(userId,start===Date.parse(pending.first)?pending.first:new Date(start).toISOString(),pending.last);
    else if(days===1)return;
    else days=1;
  }
}

export async function syncTiendanube(userId:string,automatic=false) {
  const checkedBefore=new Date(Date.now()-(automatic?6*60*60*1000:0)).toISOString();
  const config=runtime(),integration=await getIntegrationCredentials(userId,'tiendanube');
  if(!integration)throw new Error('Tiendanube no está conectada');
  if(!config.TOKEN_ENCRYPTION_KEY)throw new Error('Falta la clave de cifrado del servidor');
  const job=await claimImportJob(userId,'tiendanube',JSON.stringify(newImportProgress(null)));
  if(!job)return {orders:0,products:0,incremental:true,skipped:true,pending:true};
  try {
    let state=parseImportProgress(job.stateJson);
    if(state.done)state=newImportProgress(state);
    await checkpointImportJob(userId,'tiendanube',job.token,JSON.stringify(state));
    await markSyncStarted(userId,'tiendanube');
    const token=await decryptToken(integration.encrypted_access_token,integration.token_iv,config.TOKEN_ENCRYPTION_KEY);
    if(!state.productsDone) {
      const query=new URLSearchParams({page:String(state.productsPage),per_page:String(IMPORT_PAGE_SIZE)});
      if(state.since&&!state.allProducts)query.set('updated_at_min',state.since);
      query.set('updated_at_max',state.until);
      const raw=await fetchImportPage(integration.external_store_id,token,`products?${query}`);
      await upsertProducts(userId,'tiendanube',normalizeProducts(raw));
      state.products+=raw.length;state.productsPage++;
      state.productsDone=raw.length<IMPORT_PAGE_SIZE;
      if(state.productsPage===2) {
        const store=await fetchResource(integration.external_store_id,token,'store').catch(()=>({}));
        if(text(record(store).plan_name))await saveTiendanubePlan(userId,text(record(store).plan_name));
        const adminHost=tiendanubeAdminHost(record(store));
        if(adminHost)await saveAdminHost(userId,integration.external_store_id,adminHost);
        await syncLocations(userId,integration.external_store_id,token);
      }
      await checkpointImportJob(userId,'tiendanube',job.token,JSON.stringify(state));
    }
    if(!state.productsDone) {
      await markSyncPending(userId,'tiendanube',state.orders,state.products);
      await checkpointImportJob(userId,'tiendanube',job.token,JSON.stringify(state),true);
      return {orders:state.orders,products:state.products,pending:true,incremental:Boolean(state.since),skipped:false};
    }
    const path=importOrdersPath(state);
    if(path) {
      try {
        const raw=await fetchImportPage(integration.external_store_id,token,path);
        const costs=await getVariantStoreCosts(userId,'tiendanube');
        await enrichPaymentDetails(integration.external_store_id,token,raw,await getKnownPaymentDetails(userId,'tiendanube',raw.map(order=>text(order.id)).filter(Boolean)));
        await upsertOrders(userId,'tiendanube',normalizeOrders(raw,costs));
        advanceImportWindow(state,raw.length);
      } catch(error) {
        if(!(error instanceof CollectionWindowTooLarge))throw error;
        splitImportWindow(state);
      }
      await checkpointImportJob(userId,'tiendanube',job.token,JSON.stringify(state));
    }
    state.done=state.productsDone&&state.windows.length===0;
    if(!state.done) {
      await markSyncPending(userId,'tiendanube',state.orders,state.products);
      await checkpointImportJob(userId,'tiendanube',job.token,JSON.stringify(state),true);
      return {orders:state.orders,products:state.products,pending:true,incremental:Boolean(state.since),skipped:false};
    }
    // Si falla, se reintenta en la próxima: mientras tanto cuentan como ventas comunes.
    await syncSubscriptions(userId,integration.external_store_id,token).catch(()=>undefined);
    if(!state.since)await resetSourceCommissionChecks(userId,'tiendanube');
    const commissions=await syncCommissionBatch(userId,integration.external_store_id,token,checkedBefore);
    await markSyncCompleted(userId,'tiendanube',state.orders,state.products,IMPORT_VERSION,state.until);
    await checkpointImportJob(userId,'tiendanube',job.token,JSON.stringify(state),true);
    return {orders:state.orders,products:state.products,commissions,pending:false,incremental:Boolean(state.since),skipped:false};
  } catch(error) {
    const message=error instanceof Error?error.message:'Error desconocido de sincronización';
    await markSyncFailed(userId,'tiendanube',message);
    throw error;
  } finally {
    await releaseImportJob(userId,'tiendanube',job.token);
  }
}

// Recupera órdenes omitidas por el límite del plan cuando la tienda ya tiene lugar (por ejemplo, al pasar a un plan pago).
export async function recoverSkippedTiendanubeOrders(userId:string) {
  const ids=await recoverableSkippedOrders(userId,'tiendanube');
  if(!ids.length)return 0;
  const config=runtime(),integration=await getIntegrationCredentials(userId,'tiendanube');
  if(!integration||!config.TOKEN_ENCRYPTION_KEY)return 0;
  const token=await decryptToken(integration.encrypted_access_token,integration.token_iv,config.TOKEN_ENCRYPTION_KEY);
  const costs=await getVariantStoreCosts(userId,'tiendanube');
  let recovered=0;
  for(const id of ids) {
    // Solo se olvida si Tiendanube confirma que la orden ya no existe; un error temporal se reintenta en la próxima vuelta.
    const raw=await apiRequest(integration.external_store_id,token,`orders/${encodeURIComponent(id)}?aggregates=fulfillment_orders`,{},false);
    if(raw===false){await forgetSkippedOrder(userId,'tiendanube',id);continue;}
    const order=record(raw);
    await enrichPaymentDetails(integration.external_store_id,token,[order],await getKnownPaymentDetails(userId,'tiendanube',[id]),{singleOrder:true});
    await upsertOrders(userId,'tiendanube',normalizeOrders([order],costs));
    recovered++;
  }
  return recovered;
}

// Carritos abandonados de los últimos 30 días (lo que Tiendanube deja consultar), con el
// permiso read_orders que la app ya tiene. El contacto se guarda cifrado y se borra a los 90 días.
export async function syncAbandonedCheckouts(userId:string) {
  const integration=await getIntegrationCredentials(userId,'tiendanube');
  const key=runtime().TOKEN_ENCRYPTION_KEY;
  if(!integration||!key)return 0;
  const token=await decryptToken(integration.encrypted_access_token,integration.token_iv,key);
  const since=new Date(Date.now()-30*24*60*60*1000).toISOString();
  let saved=0;
  for(let page=1;page<=20;page++) {
    const rows=await fetchImportPage(integration.external_store_id,token,`checkouts?${new URLSearchParams({created_at_min:since,per_page:'200',page:String(page)})}`);
    const carts=[];
    for(const row of rows) {
      const cart=normalizeTiendanubeCheckout(row);
      if(!cart)continue;
      // El contacto va cifrado con la misma clave que las credenciales de las integraciones.
      const contact=checkoutContact(row);
      const sealed=contact?await encryptToken(JSON.stringify(contact),key):null;
      carts.push({...cart,contactEncrypted:sealed?.encryptedToken??null,contactIv:sealed?.iv??null});
    }
    await upsertAbandonedCarts(userId,'tiendanube',carts as Array<AbandonedCart&{contactEncrypted:string|null;contactIv:string|null}>);
    saved+=carts.length;
    if(rows.length<200)break;
  }
  await purgeOldCartContacts(userId);
  // Si falla, se reintenta en la próxima vuelta: los carritos ya quedaron guardados.
  await fillOrderContacts(userId,integration.external_store_id,token).catch(()=>undefined);
  return saved;
}

// Completa una sola vez el código seudónimo del comprador en las órdenes viejas que no lo tenían, para saber si quien
// dejó un carrito compró después. El email y el teléfono se usan en el momento y no se guardan.
async function fillOrderContacts(userId:string,storeId:string,token:string) {
  const since=await contactBackfillSince(userId);
  if(!since)return;
  for(let page=1;page<=50;page++) {
    const orders=await fetchImportPage(storeId,token,`orders?${new URLSearchParams({created_at_min:since,fields:'id,contact_email,contact_phone,customer,shipping_address',per_page:'200',page:String(page)})}`);
    await fillContactKeys(userId,orders.map(order=>({externalId:text(order.id),contactKeys:tiendanubeOrderExtras(order).contactKeys||''})).filter(row=>row.externalId&&row.contactKeys));
    if(orders.length<200)break;
  }
  await contactBackfillDone(userId,storeId);
}

// Facturador ARCA: mail del comprador (para mandarle la factura) y si cargó datos de empresa
// (puede necesitar Factura A). Se consulta en el momento y no se guarda en Rentia.
export async function tiendanubeOrderContact(userId:string,orderId:string) {
  if (!/^\d+$/.test(orderId)) return null;
  const integration=await getIntegrationCredentials(userId,'tiendanube');
  if (!integration) return null;
  const config=runtime();
  if (!config.TOKEN_ENCRYPTION_KEY) throw new Error('Falta la clave de cifrado del servidor');
  const token=await decryptToken(integration.encrypted_access_token,integration.token_iv,config.TOKEN_ENCRYPTION_KEY);
  const order=record(await apiRequest(integration.external_store_id,token,`orders/${orderId}?fields=contact_email,contact_identification,billing_business_name,billing_customer_type`,{},null));
  return {
    email:text(order.contact_email).trim()||null,
    identification:text(order.contact_identification).replace(/\D/g,'')||null,
    businessName:text(order.billing_business_name).trim()||null,
  };
}

// Clientes: nombre, teléfono y mail de quienes hicieron esas ventas, para escribirles. Se consulta cuando la persona lo pide
// y no se guarda en Rentia. marketing: false si el comprador no aceptó recibir promociones (null si la tienda no lo informa).
export type BuyerContact={orderId:string;name:string|null;email:string|null;phone:string|null;marketing:boolean|null};
export async function tiendanubeBuyers(userId:string,orderIds:string[]):Promise<BuyerContact[]> {
  const ids=[...new Set(orderIds)].filter(id=>/^\d+$/.test(id)).slice(0,10);
  const integration=ids.length?await getIntegrationCredentials(userId,'tiendanube'):null;
  if(!integration)return [];
  const config=runtime();
  if(!config.TOKEN_ENCRYPTION_KEY)throw new Error('Falta la clave de cifrado del servidor');
  const token=await decryptToken(integration.encrypted_access_token,integration.token_iv,config.TOKEN_ENCRYPTION_KEY);
  const buyers:BuyerContact[]=[];
  // De a cinco, para no pasar el límite de consultas de Tiendanube.
  for(let index=0;index<ids.length;index+=5)buyers.push(...await Promise.all(ids.slice(index,index+5).map(async orderId=>{
    const order=record(await apiRequest(integration.external_store_id,token,`orders/${orderId}?fields=contact_name,contact_email,contact_phone,customer,shipping_address`,{},null));
    const customer=record(order.customer),address=record(order.shipping_address);
    return {orderId,name:text(order.contact_name).trim()||text(customer.name).trim()||null,email:text(order.contact_email).trim()||text(customer.email).trim()||null,phone:text(order.contact_phone).trim()||text(customer.phone).trim()||text(address.phone).trim()||null,marketing:typeof customer.accepts_marketing==='boolean'?customer.accepts_marketing:null};
  })));
  return buyers;
}
