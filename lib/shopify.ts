import { env } from './env';
import { archiveProduct, checkpointImportJob, claimImportJob, forgetSkippedOrder, recoverableSkippedOrders, claimWebhookEvent, disconnectIntegrationByStore, finishReconciliationRun, getIntegrationCredentials, getIntegrationUser, getRetryableWebhookEvents, getVariantStoreCosts, markSyncCompleted, markSyncFailed, markSyncPending, markSyncStarted, markWebhookEventFailed, markWebhookEventProcessed, markWebhookFailed, markWebhookProcessed, markWebhooksRegistered, registerWebhookEvent, releaseImportJob, saveIntegration, startReconciliationRun, upsertAbandonedCarts, upsertOrders, upsertProducts,markShopifyOrigin } from '../db/database';
import { decryptToken, encryptToken } from './token-crypto';
import { importHistoryStart } from './import-history';
import { CHECKOUTS_QUERY, normalizeShopifyCheckout, newShopifyImport, normalizeShopifyOrder, normalizeShopifyProduct, ORDER_QUERY, ORDERS_QUERY, parseShopifyImport, parseToken, PRODUCT_QUERY, PRODUCTS_QUERY, serializeToken, SHOP_QUERY, SHOPIFY_DEFAULT_API_VERSION, SHOPIFY_DEFAULT_SCOPES, SHOPIFY_IMPORT_VERSION, SHOPIFY_PAGE_SIZE, SHOPIFY_WEBHOOK_TOPICS, shopifySearch, tokenFromResponse, tokenNeedsRefresh, type ShopifyImportState, type ShopifyToken } from './shopify-core';

type UnknownRecord=Record<string,unknown>;
type ShopifyRuntime={SHOPIFY_APP_STORE_URL?:string;SHOPIFY_CLIENT_ID?:string;SHOPIFY_CLIENT_SECRET?:string;SHOPIFY_SCOPES?:string;SHOPIFY_API_VERSION?:string;TOKEN_ENCRYPTION_KEY?:string;RENTIA_PUBLIC_ORIGIN?:string};
const record=(value:unknown):UnknownRecord=>value&&typeof value==='object'&&!Array.isArray(value)?value as UnknownRecord:{};
const list=(value:unknown):unknown[]=>Array.isArray(value)?value:[];
const text=(value:unknown)=>value===null||value===undefined?'':String(value).trim();
const wait=(ms:number)=>new Promise(resolve=>setTimeout(resolve,ms));

export const shopifyRuntime=()=>env as unknown as ShopifyRuntime;
// La conexión se muestra en el panel solo cuando la app de Shopify está configurada.
export const shopifyConfigured=()=>{const config=shopifyRuntime();return Boolean(config.SHOPIFY_CLIENT_ID&&config.SHOPIFY_CLIENT_SECRET&&config.TOKEN_ENCRYPTION_KEY);};
// Ficha de Rentia en la tienda de apps de Shopify. Shopify exige que la instalación arranque en una
// página de Shopify, sin pedirle a la persona que escriba la dirección .myshopify.com. Hasta tener
// la ficha publicada (SHOPIFY_APP_STORE_URL), se usa la búsqueda de Rentia en la tienda de apps.
export const SHOPIFY_APP_STORE_SEARCH='https://apps.shopify.com/search?q=rentia';
export function shopifyInstallUrl() {
  const value=(shopifyRuntime().SHOPIFY_APP_STORE_URL||'').trim();
  try {const url=new URL(value);if(url.protocol==='https:'&&/(^|\.)shopify\.com$/.test(url.hostname))return url.toString();}
  catch {/* sin ficha propia */}
  return SHOPIFY_APP_STORE_SEARCH;
}
export const shopifyScopes=()=>(shopifyRuntime().SHOPIFY_SCOPES||SHOPIFY_DEFAULT_SCOPES).replace(/\s+/g,'');
const apiVersion=()=>shopifyRuntime().SHOPIFY_API_VERSION||SHOPIFY_DEFAULT_API_VERSION;

export function shopifyOrigin(requestUrl:string) {
  return (shopifyRuntime().RENTIA_PUBLIC_ORIGIN||new URL(requestUrl).origin).replace(/\/$/,'');
}
export const shopifyCallbackUrl=(requestUrl:string)=>`${shopifyOrigin(requestUrl)}/api/integrations/shopify/callback`;
export const shopifyWebhookUrl=(requestUrl:string)=>`${shopifyOrigin(requestUrl)}/api/webhooks/shopify`;

export function shopifyAuthorizeUrl(shop:string,state:string,requestUrl:string) {
  const url=new URL(`https://${shop}/admin/oauth/authorize`);
  url.searchParams.set('client_id',shopifyRuntime().SHOPIFY_CLIENT_ID||'');
  url.searchParams.set('scope',shopifyScopes());
  url.searchParams.set('redirect_uri',shopifyCallbackUrl(requestUrl));
  url.searchParams.set('state',state);
  return url;
}

// Cambia el código del permiso por el token de la tienda. Shopify solo acepta tokens que vencen
// (expiring=1): duran una hora y se renuevan solos con el refresh token.
export async function exchangeShopifyCode(shop:string,code:string) {
  const config=shopifyRuntime();
  const response=await fetch(`https://${shop}/admin/oauth/access_token`,{method:'POST',headers:{'content-type':'application/json',accept:'application/json'},body:JSON.stringify({client_id:config.SHOPIFY_CLIENT_ID,client_secret:config.SHOPIFY_CLIENT_SECRET,code,expiring:1}),signal:AbortSignal.timeout(20000)});
  if(!response.ok){await response.body?.cancel();return null;}
  const body=await response.json().catch(()=>null);
  const token=tokenFromResponse(body);
  return token?{token,scopes:text(record(body).scope)}:null;
}

async function sealToken(token:ShopifyToken) {
  const key=shopifyRuntime().TOKEN_ENCRYPTION_KEY;
  if(!key)throw new Error('Falta la clave de cifrado del servidor');
  return encryptToken(serializeToken(token),key);
}

export async function saveShopifyConnection(userId:string,shop:string,token:ShopifyToken,scopes:string) {
  const sealed=await sealToken(token);
  await saveIntegration({userId,provider:'shopify',storeId:shop,encryptedToken:sealed.encryptedToken,iv:sealed.iv,scopes:scopes||shopifyScopes()});
  await markShopifyOrigin(userId);
}

// Token de la tienda conectada, renovado si venció.
export async function shopifyCredentials(userId:string,store?:string) {
  const config=shopifyRuntime();
  const integration=await getIntegrationCredentials(userId,'shopify',store);
  if(!integration)throw new Error('Shopify no está conectada');
  if(!config.TOKEN_ENCRYPTION_KEY)throw new Error('Falta la clave de cifrado del servidor');
  let token=parseToken(await decryptToken(integration.encrypted_access_token,integration.token_iv,config.TOKEN_ENCRYPTION_KEY));
  const shop=integration.external_store_id;
  if(tokenNeedsRefresh(token)){
    const response=await fetch(`https://${shop}/admin/oauth/access_token`,{method:'POST',headers:{'content-type':'application/json',accept:'application/json'},body:JSON.stringify({client_id:config.SHOPIFY_CLIENT_ID,client_secret:config.SHOPIFY_CLIENT_SECRET,grant_type:'refresh_token',refresh_token:token.refresh}),signal:AbortSignal.timeout(20000)});
    const renewed=response.ok?tokenFromResponse(await response.json().catch(()=>null)):null;
    if(!renewed){
      await response.body?.cancel().catch(()=>undefined);
      // Otra consulta al mismo tiempo pudo haberlo renovado recién (el refresh token se usa una vez).
      const latest=await getIntegrationCredentials(userId,'shopify',shop);
      const current=latest&&latest.encrypted_access_token!==integration.encrypted_access_token?parseToken(await decryptToken(latest.encrypted_access_token,latest.token_iv,config.TOKEN_ENCRYPTION_KEY)):null;
      if(current&&!tokenNeedsRefresh(current))return {shop,token:current.access};
      await disconnectIntegrationByStore('shopify',shop);
      throw new Error('Shopify pidió volver a conectar la tienda');
    }
    token=renewed;
    await saveShopifyConnection(userId,shop,token,integration.scopes);
  }
  return {shop,token:token.access};
}

// Consulta GraphQL con reintentos cuando Shopify pide esperar (límite de consultas).
// ¿Shopify todavía acepta el permiso guardado de esta tienda? Al desinstalar la app deja de aceptarlo en
// el momento, pero el aviso de la desinstalación puede llegar después de que la persona ya volvió a
// instalar. true: funciona; false: Shopify lo rechazó; null: no se pudo saber (Shopify no contestó).
export async function shopifyPermitWorks(userId:string,shop:string):Promise<boolean|null> {
  const config=shopifyRuntime();
  const integration=await getIntegrationCredentials(userId,'shopify',shop);
  if(!integration)return false;
  if(!config.TOKEN_ENCRYPTION_KEY)return null;
  const rejected=(status:number)=>[400,401,403,404].includes(status);
  try {
    let token=parseToken(await decryptToken(integration.encrypted_access_token,integration.token_iv,config.TOKEN_ENCRYPTION_KEY));
    if(tokenNeedsRefresh(token)){
      const response=await fetch(`https://${shop}/admin/oauth/access_token`,{method:'POST',headers:{'content-type':'application/json',accept:'application/json'},body:JSON.stringify({client_id:config.SHOPIFY_CLIENT_ID,client_secret:config.SHOPIFY_CLIENT_SECRET,grant_type:'refresh_token',refresh_token:token.refresh}),signal:AbortSignal.timeout(8000)});
      if(!response.ok){await response.body?.cancel();return rejected(response.status)?false:null;}
      const renewed=tokenFromResponse(await response.json());
      if(!renewed)return null;
      token=renewed;
      await saveShopifyConnection(userId,shop,token,integration.scopes);
    }
    const response=await fetch(`https://${shop}/admin/api/${apiVersion()}/graphql.json`,{method:'POST',headers:{'content-type':'application/json',accept:'application/json','x-shopify-access-token':token.access},body:JSON.stringify({query:'{shop{id}}'}),signal:AbortSignal.timeout(8000)});
    await response.body?.cancel();
    return response.ok?true:rejected(response.status)?false:null;
  } catch {return null;}
}

export async function shopifyGraphql(shop:string,token:string,query:string,variables:Record<string,unknown>={}):Promise<UnknownRecord> {
  for(let attempt=0;;attempt++){
    const response=await fetch(`https://${shop}/admin/api/${apiVersion()}/graphql.json`,{method:'POST',headers:{'content-type':'application/json',accept:'application/json','x-shopify-access-token':token},body:JSON.stringify({query,variables}),signal:AbortSignal.timeout(30000)});
    if(response.status===401){await response.body?.cancel();await disconnectIntegrationByStore('shopify',shop);throw new Error('Shopify ya no acepta el permiso de Rentia. Volvé a conectar la tienda.');}
    if((response.status===429||response.status>=500)&&attempt<3){await response.body?.cancel();await wait(Number(response.headers.get('retry-after')||2)*1000);continue;}
    // El motivo que da Shopify (sin datos de la tienda ni del permiso) queda en el mensaje para poder corregirlo.
    if(!response.ok){const detail=(await response.text().catch(()=>'')).replace(/\s+/g,' ').slice(0,300);throw new Error(`Shopify respondió ${response.status}${detail?`: ${detail}`:''}`);}
    const body=record(await response.json());
    const errors=list(body.errors).map(record);
    if(errors.some(error=>text(record(error.extensions).code)==='THROTTLED')&&attempt<3){await wait(2000*(attempt+1));continue;}
    // Sin datos no hay nada que guardar; con datos parciales (un campo sin permiso) se sigue.
    if(!body.data){throw new Error(`Shopify no devolvió datos: ${errors.map(error=>text(error.message)).join('; ').slice(0,200)||'respuesta vacía'}`);}
    return record(body.data);
  }
}

export async function shopifyShopName(shop:string,token:string) {
  const data=await shopifyGraphql(shop,token,SHOP_QUERY).catch(()=>({}));
  return text(record(record(data).shop).name).slice(0,80)||null;
}

// Avisos de ventas y productos: se registran en cada tienda. Si ya existían, Shopify avisa que la
// dirección está tomada y se cuenta como activo.
export async function ensureShopifyWebhooks(userId:string,shop:string,token:string,callbackUrl:string) {
  try {
    let created=0;
    for(const topic of SHOPIFY_WEBHOOK_TOPICS){
      const attempt=async(field:'uri'|'callbackUrl')=>{
        const data=await shopifyGraphql(shop,token,`mutation RentiaWebhook($topic:WebhookSubscriptionTopic!,$subscription:WebhookSubscriptionInput!){webhookSubscriptionCreate(topic:$topic,webhookSubscription:$subscription){webhookSubscription{id} userErrors{message}}}`,{topic,subscription:{[field]:callbackUrl,format:'JSON'}});
        return record(data.webhookSubscriptionCreate);
      };
      // Las versiones nuevas de la API usan "uri"; las anteriores, "callbackUrl".
      let result:UnknownRecord;
      try{result=await attempt('uri');}catch(error){if(!/uri|InputObject|argument/i.test(error instanceof Error?error.message:''))throw error;result=await attempt('callbackUrl');}
      const problems=list(result.userErrors).map(error=>text(record(error).message)).filter(message=>message&&!/taken|already|existe/i.test(message));
      if(problems.length)throw new Error(`Shopify no aceptó el aviso ${topic}: ${problems.join('; ')}`);
      if(record(result.webhookSubscription).id)created++;
    }
    await markWebhooksRegistered(userId,'shopify');
    return {active:true,created,total:SHOPIFY_WEBHOOK_TOPICS.length};
  } catch(error) {
    await markWebhookFailed(userId,'shopify',error instanceof Error?error.message:'No pudimos activar la actualización automática');
    throw error;
  }
}

export async function ensureShopifyWebhooksForUser(userId:string,requestUrl:string) {
  const {shop,token}=await shopifyCredentials(userId);
  return ensureShopifyWebhooks(userId,shop,token,shopifyWebhookUrl(requestUrl));
}

// Importación por partes: cada llamada trae algunas páginas y guarda por dónde iba, para no
// pasar el tiempo máximo de una función. El panel y la conciliación la siguen hasta terminar.
const SYNC_BUDGET_MS=25000;
export async function syncShopify(userId:string) {
  const job=await claimImportJob(userId,'shopify',JSON.stringify(newShopifyImport(null)));
  if(!job)return {orders:0,products:0,pending:true,skipped:true,incremental:true};
  const started=Date.now();
  try {
    let state:ShopifyImportState=parseShopifyImport(job.stateJson);
    if(state.done)state=newShopifyImport(state);
    await markSyncStarted(userId,'shopify');
    const {shop,token}=await shopifyCredentials(userId);
    const search=shopifySearch(state.since,importHistoryStart(new Date(state.until)),state.until);
    while(!state.productsDone&&Date.now()-started<SYNC_BUDGET_MS){
      const page=record(record(await shopifyGraphql(shop,token,PRODUCTS_QUERY,{first:SHOPIFY_PAGE_SIZE,after:state.productsCursor,query:state.since?search:null})).products);
      const products=list(page.nodes).map(node=>normalizeShopifyProduct(record(node))).filter(product=>product!==null);
      await upsertProducts(userId,'shopify',products);
      state.products+=products.length;
      const info=record(page.pageInfo);
      state.productsCursor=text(info.endCursor)||null;
      state.productsDone=info.hasNextPage!==true;
      await checkpointImportJob(userId,'shopify',job.token,JSON.stringify(state));
    }
    if(state.productsDone){
      const costs=await getVariantStoreCosts(userId,'shopify');
      while(!state.ordersDone&&Date.now()-started<SYNC_BUDGET_MS){
        const page=record(record(await shopifyGraphql(shop,token,ORDERS_QUERY,{first:SHOPIFY_PAGE_SIZE,after:state.ordersCursor,query:search})).orders);
        const orders=list(page.nodes).map(node=>normalizeShopifyOrder(record(node),costs)).filter(order=>order!==null);
        await upsertOrders(userId,'shopify',orders);
        state.orders+=orders.length;
        const info=record(page.pageInfo);
        state.ordersCursor=text(info.endCursor)||null;
        state.ordersDone=info.hasNextPage!==true;
        await checkpointImportJob(userId,'shopify',job.token,JSON.stringify(state));
      }
    }
    state.done=state.productsDone&&state.ordersDone;
    if(!state.done){
      await markSyncPending(userId,'shopify',state.orders,state.products);
      await checkpointImportJob(userId,'shopify',job.token,JSON.stringify(state),true);
      return {orders:state.orders,products:state.products,pending:true,skipped:false,incremental:Boolean(state.since)};
    }
    await markSyncCompleted(userId,'shopify',state.orders,state.products,SHOPIFY_IMPORT_VERSION,state.until);
    await checkpointImportJob(userId,'shopify',job.token,JSON.stringify(state),true);
    return {orders:state.orders,products:state.products,pending:false,skipped:false,incremental:Boolean(state.since)};
  } catch(error) {
    await markSyncFailed(userId,'shopify',error instanceof Error?error.message:'Error desconocido de sincronización');
    throw error;
  } finally {
    await releaseImportJob(userId,'shopify',job.token);
  }
}

// Un aviso trae el recurso en el formato viejo de Shopify; se vuelve a pedir por GraphQL para
// guardarlo igual que en la importación.
export async function processShopifyWebhook(shop:string,topic:string,payload:UnknownRecord) {
  const owner=await getIntegrationUser('shopify',shop);
  if(!owner)return {ignored:true,reason:'store_not_connected'};
  if(topic==='app/uninstalled'){
    const billing=await import('./shopify-billing');
    // Aviso atrasado: la tienda ya volvió a instalar Rentia y el permiso nuevo funciona. No se corta la
    // conexión; solo se da de baja el cobro viejo si Shopify lo canceló al desinstalar.
    if(await shopifyPermitWorks(owner.user_id,shop)===true){
      if(!await billing.shopifyChargeActive(owner.user_id,shop))await billing.shopifyUninstalledBilling(owner.user_id);
      return {processed:true,topic,reinstalled:true};
    }
    await disconnectIntegrationByStore('shopify',shop);
    await billing.shopifyUninstalledBilling(owner.user_id);
    return {processed:true,topic};
  }
  // Cambió el estado del cobro de Rentia en Shopify (aprobado, congelado, cancelado).
  if(topic==='app_subscriptions/update'){
    const chargeId=text(record(payload.app_subscription).admin_graphql_api_id);
    if(chargeId)await (await import('./shopify-billing')).syncShopifyCharge(owner.user_id,chargeId);
    return {processed:true,topic};
  }
  const resourceId=text(payload.id);
  if(!resourceId)throw new Error('El aviso no incluye el recurso');
  const userId=owner.user_id;
  try {
    const {token}=await shopifyCredentials(userId);
    if(topic==='products/delete')await archiveProduct(userId,'shopify',resourceId);
    else if(topic.startsWith('products/')){
      const product=normalizeShopifyProduct(record(record(await shopifyGraphql(shop,token,PRODUCT_QUERY,{id:`gid://shopify/Product/${resourceId}`})).product));
      if(product)await upsertProducts(userId,'shopify',[product]);
    } else if(topic.startsWith('orders/')){
      const [data,costs]=await Promise.all([shopifyGraphql(shop,token,ORDER_QUERY,{id:`gid://shopify/Order/${resourceId}`}),getVariantStoreCosts(userId,'shopify')]);
      const order=normalizeShopifyOrder(record(data.order),costs);
      if(order)await upsertOrders(userId,'shopify',[order]);
    } else return {ignored:true,reason:'topic_not_used'};
    await markWebhookProcessed(userId,'shopify');
    return {processed:true,topic,resourceId};
  } catch(error) {
    await markWebhookFailed(userId,'shopify',error instanceof Error?error.message:'Error procesando el aviso');
    throw error;
  }
}

// Lo único que se guarda de un aviso: lo que lee el reintento (la tienda, el tema, el número de la
// orden o del producto y el cobro de Rentia). Los datos del comprador que trae el aviso no se guardan.
export function storedShopifyNotice(shop:string,topic:string,payload:UnknownRecord) {
  const kept:UnknownRecord={};
  if(payload.id!==undefined&&payload.id!==null)kept.id=payload.id;
  const chargeId=record(payload.app_subscription).admin_graphql_api_id;
  if(topic==='app_subscriptions/update'&&chargeId!==undefined&&chargeId!==null)kept.app_subscription={admin_graphql_api_id:chargeId};
  return JSON.stringify({shop,topic,payload:kept});
}

export async function handleShopifyWebhook(rawBody:string,shop:string,topic:string,deliveryId:string|null) {
  const payload=record(JSON.parse(rawBody));
  const owner=await getIntegrationUser('shopify',shop);
  const registration=await registerWebhookEvent({provider:'shopify',eventKey:`shopify:${deliveryId||crypto.randomUUID()}`,userId:owner?.user_id||null,storeId:shop,eventType:topic,resourceId:text(payload.id)||null,payloadJson:storedShopifyNotice(shop,topic,payload)});
  if(!registration.claimed)return {duplicate:true,topic};
  try {
    const result=await processShopifyWebhook(shop,topic,payload);
    await markWebhookEventProcessed(registration.event.id,owner?.user_id||null);
    return result;
  } catch(error) {
    await markWebhookEventFailed(registration.event.id,owner?.user_id||null,error instanceof Error?error.message:'Error procesando el aviso');
    throw error;
  }
}

export async function retryFailedShopifyWebhooks(userId:string,limit=20) {
  const queued=await getRetryableWebhookEvents('shopify',userId,limit);
  let recovered=0,failed=0;
  for(const queuedEvent of queued.results){
    const event=await claimWebhookEvent(queuedEvent.id);
    if(!event)continue;
    try {
      const stored=record(JSON.parse(event.payload_json));
      await processShopifyWebhook(text(stored.shop),text(stored.topic),record(stored.payload));
      await markWebhookEventProcessed(event.id,userId);recovered++;
    } catch(error) {
      failed++;await markWebhookEventFailed(event.id,userId,error instanceof Error?error.message:'Error procesando el aviso');
    }
  }
  return {queued:queued.results.length,recovered,failed};
}

// Carritos abandonados de los últimos 30 días, como con Tiendanube. Sin contacto del comprador.
export async function syncShopifyCheckouts(userId:string) {
  const {shop,token}=await shopifyCredentials(userId);
  const since=new Date(Date.now()-30*24*60*60*1000).toISOString();
  let after:string|null=null,saved=0;
  for (let page=0;page<10;page++) {
    const result=record(record(await shopifyGraphql(shop,token,CHECKOUTS_QUERY,{first:40,after,query:`created_at:>='${since}'`})).abandonedCheckouts);
    const carts=list(result.nodes).map(node=>normalizeShopifyCheckout(record(node))).filter(cart=>cart!==null);
    await upsertAbandonedCarts(userId,'shopify',carts);
    saved+=carts.length;
    const info=record(result.pageInfo);
    if (info.hasNextPage!==true) break;
    after=text(info.endCursor)||null;
  }
  return saved;
}

// Recupera las órdenes que quedaron afuera por el límite del plan cuando ya hay lugar (por
// ejemplo, al pasar a un plan mayor). Una orden que Shopify ya no tiene se olvida; un error
// temporal se reintenta en la próxima vuelta.
export async function recoverSkippedShopifyOrders(userId:string) {
  const ids=await recoverableSkippedOrders(userId,'shopify');
  if(!ids.length)return 0;
  const {shop,token}=await shopifyCredentials(userId);
  const costs=await getVariantStoreCosts(userId,'shopify');
  let recovered=0;
  for(const id of ids){
    const data=await shopifyGraphql(shop,token,ORDER_QUERY,{id:`gid://shopify/Order/${id}`});
    const order=normalizeShopifyOrder(record(data.order),costs);
    if(!order){await forgetSkippedOrder(userId,'shopify',id);continue;}
    await upsertOrders(userId,'shopify',[order]);
    recovered++;
  }
  return recovered;
}

export async function reconcileShopify(userId:string,requestUrl:string,triggerSource:'manual'|'panel'|'scheduled'='manual') {
  const runId=await startReconciliationRun(userId,'shopify',triggerSource);
  try {
    const retry=await retryFailedShopifyWebhooks(userId);
    let automatic=true,automaticError:string|null=null;
    if(triggerSource==='manual'){
      try{await ensureShopifyWebhooksForUser(userId,requestUrl);}
      catch(error){automatic=false;automaticError=error instanceof Error?error.message:'No pudimos activar los avisos';}
    }
    const sync=await syncShopify(userId);
    // Los carritos no frenan la actualización: si fallan, se reintentan en la próxima vuelta.
    let carts:number|null=null,cartsError:string|null=null;
    if (!sync.pending) { try { carts=await syncShopifyCheckouts(userId); } catch (error) { cartsError=error instanceof Error?error.message.slice(0,300):'carts_failed'; } }
    const recoveredOrders=sync.pending?0:await recoverSkippedShopifyOrders(userId).catch(()=>0);
    const summary={...sync,retry,automatic,automaticError,carts,cartsError,recoveredOrders};
    await finishReconciliationRun(runId,sync.pending?'pending':'success',summary);
    return summary;
  } catch(error) {
    await finishReconciliationRun(runId,'failed',{},error instanceof Error?error.message:'Error desconocido de conciliación');
    throw error;
  }
}
