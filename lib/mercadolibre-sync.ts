import {claimImportJob,checkpointImportJob,forgetSkippedOrder,getIntegrations,getSyncStatus,markSyncCompleted,markSyncFailed,markSyncPending,markSyncStarted,recordError,recoverableSkippedOrders,releaseImportJob} from '../db/database';
import {claimMeliEvent,completeMeliImport,finishMeliEvent,getMeliCredentials,getMeliProgress,meliCounts,meliOrdersMissingCosts,queueMeliShipmentOrders,replaceMeliCredentials,requireMeliReauthorization,saveMeliOrder,saveMeliProduct,type MeliCredentials,type MeliEvent} from '../db/mercadolibre';
import {mercadoLibreConfigured,mercadoLibreMissingConfig,mercadoLibreRuntime} from './mercadolibre';
import {IMPORT_HISTORY_MONTHS,importHistoryStart} from './import-history';
import {allocateMeliShipment,MELI_IMPORT_VERSION,MELI_PAGE_SIZE,MELI_WINDOW_SIZE,meliAmount,meliFullSlots,meliId,meliItemId,meliList,meliRecord,meliShipmentOrderIds,newMeliProgress,normalizeMeliOrder,normalizeMeliProduct,readMeliProgress,splitMeliWindow,type MeliFullSlot,type MeliProgress} from './mercadolibre-data';
import {FULL_PLACE,OWN_PLACE,meliStockPlaces} from './stock-places';
import {decryptToken,encryptToken} from './token-crypto';
import {getMeliOrderPostSale,getMeliReputation,markMeliShippingChecked,meliShippingToRefresh,saveMeliReputation,saveMeliShipping} from '../db/mercadolibre';
import {meliShipmentLogistic,needsDispatch,readMeliSla,type MeliSla} from './meli-dispatch';
import {readMeliReputation} from './meli-reputation';
import {meliPaymentFacts,normalizeMeliClaims,readMeliPostSale} from './meli-post-sale';

export class MeliError extends Error {
  constructor(public code:string,public retrySeconds=30){super(code);}
}
type StoredTokens={version:1;accessToken:string;refreshToken:string;expiresAt:number;sellerId:string};
async function readTokens(row:MeliCredentials):Promise<StoredTokens> {
  try {
    const value=JSON.parse(await decryptToken(row.encrypted_access_token,row.token_iv,mercadoLibreRuntime().TOKEN_ENCRYPTION_KEY!)) as StoredTokens;
    if(value.version!==1||!value.accessToken||!value.refreshToken||!Number.isFinite(value.expiresAt)||value.sellerId!==row.external_store_id)throw new Error();
    return value;
  }catch{await requireMeliReauthorization(row);throw new MeliError('mercadolibre_reauthorize');}
}
// What to do with a notice whose processing failed. 'ignored' is final; 'failed' retries later
// without stopping the batch; 'pause' also retries, but the error concerns the whole connection.
export const MELI_EVENT_MAX_ATTEMPTS=6;
const MELI_EVENT_FINAL=new Set(['mercadolibre_resource_owner','mercadolibre_order_owner','mercadolibre_shipment_owner','mercadolibre_invalid_resource','mercadolibre_resource_unavailable','mercadolibre_permission_missing','mercadolibre_invalid_api_request']);
const MELI_CONNECTION_WIDE=new Set(['mercadolibre_rate_limit','mercadolibre_batch_yield','mercadolibre_reauthorize','mercadolibre_connection_changed','mercadolibre_refresh_busy','mercadolibre_not_configured']);
export function meliEventOutcome(code:string,attempts:number):'ignored'|'failed'|'pause' {
  if(MELI_CONNECTION_WIDE.has(code))return code==='mercadolibre_batch_yield'||attempts<MELI_EVENT_MAX_ATTEMPTS*2?'pause':'ignored';
  if(MELI_EVENT_FINAL.has(code)||attempts>=MELI_EVENT_MAX_ATTEMPTS)return 'ignored';
  return 'failed';
}
function safeError(error:unknown) {
  const code=error instanceof MeliError?error.code:error instanceof Error&&/^mercadolibre_[a-z_]+$/.test(error.message)?error.message:'mercadolibre_sync_failed';
  return {code,retrySeconds:error instanceof MeliError?error.retrySeconds:30};
}
function timeout(deadline:number,longest=6000) {
  const remaining=deadline-Date.now();
  if(remaining<1200)throw new MeliError('mercadolibre_batch_yield',0);
  return AbortSignal.timeout(Math.min(longest,remaining));
}
async function accessToken(userId:string,deadline:number,rejectedToken?:string) {
  let row=await getMeliCredentials(userId);
  if(!row)throw new MeliError('mercadolibre_reauthorize');
  let value=await readTokens(row);
  if(value.expiresAt>Date.now()+60_000&&(!rejectedToken||value.accessToken!==rejectedToken))return {row,value};
  // Refresh tokens are single-use. The dedicated database lease serializes renewal
  // across function instances; compare-and-swap prevents clobbering a fresh OAuth login.
  const lease=await claimImportJob(userId,'mercadolibre_token','{}');
  if(!lease)throw new MeliError('mercadolibre_refresh_busy',8);
  try {
    row=await getMeliCredentials(userId);
    if(!row)throw new MeliError('mercadolibre_reauthorize');
    value=await readTokens(row);
    if(value.expiresAt>Date.now()+60_000&&(!rejectedToken||value.accessToken!==rejectedToken))return {row,value};
    const runtime=mercadoLibreRuntime();
    // Check budget before transmitting the one-use token.
    const signal=timeout(deadline);
    let response:Response;
    try {response=await fetch('https://api.mercadolibre.com/oauth/token',{method:'POST',headers:{accept:'application/json','content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'refresh_token',client_id:runtime.MELI_APP_ID!,client_secret:runtime.MELI_APP_SECRET!,refresh_token:value.refreshToken}),signal,redirect:'manual'});}
    catch {
      // The server may have consumed it before a timeout. Never blindly reuse.
      await requireMeliReauthorization(row);throw new MeliError('mercadolibre_reauthorize');
    }
    if(response.status===429)throw new MeliError('mercadolibre_rate_limit',retryAfter(response));
    if(response.status>=500)throw new MeliError('mercadolibre_api_unavailable',60);
    const body=meliRecord(await response.json().catch(()=>null));
    if(!response.ok||typeof body.access_token!=='string'||!body.access_token||typeof body.refresh_token!=='string'||!body.refresh_token||!Number.isFinite(Number(body.expires_in))||Number(body.expires_in)<=0||String(body.user_id)!==row.external_store_id) {
      await requireMeliReauthorization(row);throw new MeliError('mercadolibre_reauthorize');
    }
    const next:StoredTokens={version:1,accessToken:body.access_token,refreshToken:body.refresh_token,expiresAt:Date.now()+Number(body.expires_in)*1000,sellerId:row.external_store_id};
    const encrypted=await encryptToken(JSON.stringify(next),runtime.TOKEN_ENCRYPTION_KEY!);
    if(!await replaceMeliCredentials(row,encrypted.encryptedToken,encrypted.iv))throw new MeliError('mercadolibre_connection_changed',8);
    return {row,value:next};
  }finally{await releaseImportJob(userId,'mercadolibre_token',lease.token);}
}
function retryAfter(response:Response) {
  const raw=response.headers.get('retry-after'),seconds=Number(raw);
  const time=raw?Date.parse(raw):NaN;
  return Math.max(5,Math.min(3600,Number.isFinite(seconds)&&seconds>0?seconds:Number.isFinite(time)?Math.ceil((time-Date.now())/1000):60));
}
export const rejectionReason=(body:string)=>body.replace(/[^\s"']+@[^\s"']+/g,'[mail]').replace(/\d{5,}/g,'[n]').slice(0,300);
// Facturación a veces corta con un 400 que por dentro es un límite («Http status error with code 429»), y a veces tarda
// más de 6 segundos: se deja un respiro entre pedidos, se repite una vez y se espera más la respuesta. Los tests lo ponen en cero.
export const billingPace={gapMs:1200,waitsMs:[5000],timeoutMs:15_000};
export const billingLimited=(status:number,body:string)=>status===429||status===400&&/\bcode 429\b/.test(body);
let billingAt=0;
export class MeliClient {
  constructor(public userId:string,public sellerId:string,public deadline:number){}
  private async rest(ms:number,late:MeliError) {
    if(ms<=0)return;
    if(Date.now()+ms>this.deadline-1200)throw late;
    await new Promise(resolve=>setTimeout(resolve,ms));
  }
  async get(path:string,extra:Record<string,string>={}):Promise<unknown> {
    // Notification payloads never supply hosts, arbitrary URLs or credentials.
    const url=new URL(path,'https://api.mercadolibre.com');
    const allowed=/^\/orders\/(?:search|\d+)$/.test(url.pathname)||/^\/items\/[A-Z]{3}\d+$/.test(url.pathname)||/^\/user-products\/[A-Z]{3}U\d+\/stock$/.test(url.pathname)||/^\/inventories\/[A-Z0-9]{4,30}\/stock\/fulfillment$/.test(url.pathname)||/^\/shipments\/\d+(?:\/(?:costs|orders|sla))?$/.test(url.pathname)||url.pathname===`/users/${this.sellerId}/items/search`||url.pathname===`/users/${this.sellerId}`||/^\/billing\/integration\/(?:monthly\/periods|periods\/key\/\d{4}-\d{2}-01\/(?:group\/(?:ML|MP)\/details|summary\/details|perceptions\/summary))$/.test(url.pathname)||/^\/post-purchase\/v1\/claims\/\d+$/.test(url.pathname)||(url.pathname==='/post-purchase/v1/claims/search'&&/^\d+$/.test(url.searchParams.get('order_id')||'')&&url.searchParams.get('players.user_id')===this.sellerId&&url.searchParams.get('players.role')==='respondent');
    // Simulador de precio: tarifas oficiales de venta y costo del envío gratis de una publicación propia. Solo lectura.
    const pricingAllowed=/^\/sites\/[A-Z]{3}\/listing_prices$/.test(url.pathname)||(url.pathname===`/users/${this.sellerId}/shipping_options/free`&&/^[A-Z]{3}\d+$/.test(url.searchParams.get('item_id')||''));
    // Facturador: solo consulta si la venta ya tiene una factura cargada (no sube ni borra nada).
    const fiscalAllowed=/^\/packs\/\d+\/fiscal_documents$/.test(url.pathname)||url.pathname.startsWith(`/users/${this.sellerId}/invoices/orders/`)&&/^\/users\/\d+\/invoices\/orders\/\d+$/.test(url.pathname);
    const adsAllowed=(url.pathname==='/advertising/advertisers'&&url.searchParams.get('product_id')==='PADS')||/^\/advertising\/[A-Z]{3}\/advertisers\/\d+\/product_ads\/campaigns\/search$/.test(url.pathname)||/^\/advertising\/[A-Z]{3}\/product_ads\/campaigns\/\d+$/.test(url.pathname);
    if(url.origin!=='https://api.mercadolibre.com'||!path.startsWith('/')||path.startsWith('//')||url.username||url.password||url.hash||!(allowed||adsAllowed||pricingAllowed||fiscalAllowed))throw new MeliError('mercadolibre_invalid_resource');
    let credentials=await accessToken(this.userId,this.deadline);
    if(credentials.row.external_store_id!==this.sellerId)throw new MeliError('mercadolibre_connection_changed');
    const billing=url.pathname.startsWith('/billing/');let waits=0;
    for(let attempt=0;attempt<2;attempt++) {
      let response:Response;
      if(billing){await this.rest(billingAt+billingPace.gapMs-Date.now(),new MeliError('mercadolibre_batch_yield',0));billingAt=Date.now();}
      const signal=timeout(this.deadline,billing?billingPace.timeoutMs:undefined);
      // Workerd supports manual/follow, not error. Manual preserves the no-
      // redirect policy; !ok below rejects 3xx without sending tokens elsewhere.
      try {response=await fetch(url,{headers:{...extra,accept:'application/json',authorization:`Bearer ${credentials.value.accessToken}`},signal,redirect:'manual'});}
      catch{
        if(billing)console.warn('[mercadolibre-billing] no answer',{path:url.pathname,ms:Date.now()-billingAt});
        throw new MeliError(Date.now()>=this.deadline-100?'mercadolibre_batch_yield':'mercadolibre_api_unavailable',30);
      }
      if(response.status===401&&attempt===0) {credentials=await accessToken(this.userId,this.deadline,credentials.value.accessToken);continue;}
      if(billing&&([400,429].includes(response.status)||response.status>=500)) {
        const body=await response.text().catch(()=>'');
        // El motivo solo lo da el mensaje: se anota sin números largos ni mails.
        console.warn('[mercadolibre-billing] rejected',{path:url.pathname,status:response.status,reason:rejectionReason(body)});
        if(!billingLimited(response.status,body))throw new MeliError(response.status===400?'mercadolibre_invalid_api_request':'mercadolibre_api_unavailable',60);
        const limited=new MeliError('mercadolibre_rate_limit',retryAfter(response));
        if(waits>=billingPace.waitsMs.length)throw limited;
        await this.rest(billingPace.waitsMs[waits++],limited);attempt--;continue;
      }
      if(response.status===429)throw new MeliError('mercadolibre_rate_limit',retryAfter(response));
      if(response.status===403)throw new MeliError('mercadolibre_permission_missing',300);
      if(response.status===404)throw new MeliError('mercadolibre_resource_unavailable',300);
      // Partial financial/post-sale responses cannot confirm missing facts.
      if(response.status===206&&(url.pathname.startsWith('/billing/')||url.pathname.startsWith('/post-purchase/')||adsAllowed))throw new MeliError('mercadolibre_partial_report',300);
      if(!response.ok)throw new MeliError(response.status===400?'mercadolibre_invalid_api_request':'mercadolibre_api_unavailable',60);
      try{return await response.json();}catch{throw new MeliError('mercadolibre_invalid_api_response');}
    }
    throw new MeliError('mercadolibre_reauthorize');
  }
}
// Facturador ARCA. Antes de facturar una venta de Mercado Libre se revisa si ya tiene factura:
// la del facturador de Mercado Libre (/users/{vendedor}/invoices/orders/{venta}) o un PDF que subió
// otro sistema (/packs/{pack}/fiscal_documents). Una compra de carrito ("pack" con varias ventas)
// admite un solo PDF: por ahora queda para facturar a mano.
export type MeliInvoiceCheck='invoiced'|'clear'|'cart'|'unknown';
const countFiscalDocuments=(body:unknown):number=>Array.isArray(body)?body.length:body&&typeof body==='object'?Object.values(body as Record<string,unknown>).reduce<number>((total,value)=>total+(Array.isArray(value)?value.length:0),0):0;
async function meliClientFor(userId:string,seconds=15) {
  const connection=await getMeliCredentials(userId);if(!connection)throw new MeliError('mercadolibre_reauthorize');
  return new MeliClient(userId,connection.external_store_id,Date.now()+seconds*1000);
}
export async function meliInvoiceCheck(userId:string,orderId:string):Promise<MeliInvoiceCheck> {
  if(!/^\d+$/.test(orderId))throw new MeliError('mercadolibre_invalid_resource');
  const client=await meliClientFor(userId);
  const order=meliRecord(await client.get(`/orders/${orderId}`));
  const pack=/^\d+$/.test(String(order.pack_id??''))?String(order.pack_id):null;
  const missing=(error:unknown)=>error instanceof MeliError&&error.code==='mercadolibre_resource_unavailable';
  const forbidden=(error:unknown)=>error instanceof MeliError&&error.code==='mercadolibre_permission_missing';
  try {
    const issued=meliRecord(await client.get(`/users/${client.sellerId}/invoices/orders/${orderId}`));
    if(issued.id||String(issued.status||'').toLowerCase()==='authorized')return 'invoiced';
  } catch(error) { if(forbidden(error))return 'unknown'; if(!missing(error))throw error; }
  try { if(countFiscalDocuments(await client.get(`/packs/${pack??orderId}/fiscal_documents`))>0)return 'invoiced'; }
  catch(error) { if(forbidden(error))return 'unknown'; if(!missing(error))throw error; }
  return pack?'cart':'clear';
}

// Sube el PDF de la factura a la venta. Mercado Libre le avisa al comprador por notificación y mail.
export type MeliUpload={ok:true;ids:string[]}|{ok:false;reason:'already_uploaded'|'forbidden'|'too_large'|'rejected'|'unavailable'};
export async function meliUploadFiscalDocument(userId:string,orderId:string,pdf:Uint8Array,filename:string):Promise<MeliUpload> {
  if(!/^\d+$/.test(orderId))return {ok:false,reason:'rejected'};
  if(pdf.byteLength>1_000_000)return {ok:false,reason:'too_large'};
  const client=await meliClientFor(userId,25);
  const order=meliRecord(await client.get(`/orders/${orderId}`));
  const pack=/^\d+$/.test(String(order.pack_id??''))?String(order.pack_id):orderId;
  const {value}=await accessToken(userId,client.deadline);
  const form=new FormData();
  form.append('fiscal_document',new Blob([new Uint8Array(pdf)],{type:'application/pdf'}),filename);
  let response:Response;
  try{response=await fetch(`https://api.mercadolibre.com/packs/${pack}/fiscal_documents`,{method:'POST',headers:{accept:'application/json',authorization:`Bearer ${value.accessToken}`},body:form,signal:timeout(client.deadline),redirect:'manual'});}
  catch{return {ok:false,reason:'unavailable'};}
  const body=meliRecord(await response.json().catch(()=>null));
  if(response.ok)return {ok:true,ids:Array.isArray(body.ids)?body.ids.map(String):[]};
  if(response.status===409)return {ok:false,reason:'already_uploaded'};
  if(response.status===403)return {ok:false,reason:'forbidden'};
  if(response.status===429||response.status>=500)return {ok:false,reason:'unavailable'};
  return {ok:false,reason:/maximum size/i.test(String(body.message||''))?'too_large':'rejected'};
}
type Shipping={allocations:Map<string,number>|null;status:string|null;substatus:string|null;pending:boolean;sla:MeliSla|null};
async function shipping(client:MeliClient,id:string):Promise<Shipping> {
  const shipment=meliRecord(await client.get(`/shipments/${id}`,{'x-format-new':'true'}));
  if(meliId(shipment.id)!==id)throw new MeliError('mercadolibre_invalid_api_response');
  // Ownership must be proven independently of the public notification.
  const costs=await client.get(`/shipments/${id}/costs`,{'x-format-new':'true'});
  const orders=await client.get(`/shipments/${id}/orders`,{'X-New-Domain':'true','x-format-new':'true'});
  const allocations=allocateMeliShipment(costs,orders,client.sellerId);
  if(String(shipment.sender_id)!==client.sellerId&&!meliShipmentOrderIds(orders,client.sellerId)?.size)throw new MeliError('mercadolibre_shipment_owner');
  const status=typeof shipment.status==='string'?shipment.status:null,substatus=typeof shipment.substatus==='string'?shipment.substatus:null;
  // Plazo para despachar: solo se consulta si el paquete sigue en manos del vendedor (no para
  // cancelados ni Full, como pide la documentación). Sin plazo, la venta igual se guarda.
  const pending=needsDispatch(status,substatus,meliShipmentLogistic(shipment));
  let sla:MeliSla|null=null;
  if(pending) {
    try {sla=readMeliSla(await client.get(`/shipments/${id}/sla`));}
    catch(error) {if(!['mercadolibre_resource_unavailable','mercadolibre_permission_missing','mercadolibre_invalid_api_request','mercadolibre_invalid_api_response'].includes(safeError(error).code))throw error;}
  }
  return {allocations,status,substatus,pending,sla};
}
async function importOrder(client:MeliClient,lease:string,id:string,shippingCache:Map<string,Shipping>,inspectClaims=false) {
  const value=meliRecord(await client.get(`/orders/${id}`));
  if(meliId(value.id)!==id||meliId(meliRecord(value.seller).id)!==client.sellerId)throw new MeliError('mercadolibre_order_owner');
  const shipmentId=meliRecord(value.shipping).id;
  let cost:number|null=null,status:string|null=null,shipment:Shipping|undefined,shipmentKey:string|null=null;
  if(shipmentId!==null&&shipmentId!==undefined) {
    const key=meliId(shipmentId);shipmentKey=key;
    let result=shippingCache.get(key);
    if(!result) {
      try {result=await shipping(client,key);shippingCache.set(key,result);}
      catch(error) {
        const safe=safeError(error);
        // Missing permissions/details must not prevent saving the order, but
        // the seller cost remains NULL (never buyer cost or an invented zero).
        // The order itself has already passed its seller check. Unverifiable
        // shipping contributes neither status nor cost, but cannot block saving
        // that verified order. Foreign order/webhook data is still rejected.
        if(!['mercadolibre_resource_unavailable','mercadolibre_permission_missing','mercadolibre_shipment_owner'].includes(safe.code))throw error;
      }
    }
    if(result){cost=result.allocations?.get(id)??null;status=result.status;shipment=result;}
  }
  const previous=readMeliPostSale((await getMeliOrderPostSale(client.userId,id))?.meli_post_sale_json);
  const facts=meliPaymentFacts(value,client.sellerId);
  if(previous){facts.claims=previous.claims;facts.claimsChecked=previous.claimsChecked;facts.claimsError=previous.claimsError;}
  if(inspectClaims||meliList(value.mediations).length||previous?.claims.length) {
    try {
      const params=new URLSearchParams({order_id:id,'players.user_id':client.sellerId,'players.role':'respondent',limit:'100'});
      facts.claims=normalizeMeliClaims(await client.get(`/post-purchase/v1/claims/search?${params}`),id,client.sellerId);facts.claimsChecked=true;facts.claimsError=null;
    // The order already passed its seller check: claims that cannot be verified are left out
    // (claimsError) instead of blocking the whole synchronization.
    }catch(error){const safe=safeError(error);if(!['mercadolibre_permission_missing','mercadolibre_resource_unavailable','mercadolibre_resource_owner','mercadolibre_incomplete_claims'].includes(safe.code))throw error;facts.claimsChecked=false;facts.claimsError=safe.code;}
  }
  if(facts.refundStatus==='none'&&facts.claims.some(claim=>claim.status==='closed'&&claim.resolution==='payment_refunded'))facts.refundStatus='reported';
  const order=normalizeMeliOrder(value,client.sellerId,cost,status);order.postSale=facts;
  if(facts.refundStatus!=='none')order.paymentStatus=facts.refundStatus==='partial'?'partially_refunded':facts.refundStatus==='charged_back'?'charged_back':'refunded';
  await saveMeliOrder(client.userId,client.sellerId,lease,order);
  if(shipmentKey)await saveMeliShipping(client.userId,client.sellerId,lease,id,{shipmentId:shipmentKey,substatus:shipment?.substatus??null,shipBy:shipment?.sla?.expectedDate??null,sla:shipment?.sla?.status??null,pending:Boolean(shipment?.pending)&&order.status!=='cancelled'});
}

// Reputación: como mucho cada 6 horas (Mercado Libre la recalcula una vez por día). Un error
// queda anotado y no frena la sincronización.
const REPUTATION_HOURS=6;
async function refreshReputation(client:MeliClient,lease:string) {
  const previous=await getMeliReputation(client.userId);
  if(previous&&previous.seller_id===client.sellerId&&Date.now()-Date.parse(previous.checked_at)<REPUTATION_HOURS*3600000)return;
  try {
    const user=meliRecord(await client.get(`/users/${client.sellerId}`));
    if(meliId(user.id)!==client.sellerId)throw new MeliError('mercadolibre_invalid_api_response');
    const stored=readMeliReputation(user);
    await saveMeliReputation(client.userId,client.sellerId,lease,{siteId:typeof user.site_id==='string'?user.site_id:null,reputationJson:stored?JSON.stringify(stored):null,error:null});
  }catch(error) {
    const code=safeError(error).code;
    if(code==='mercadolibre_batch_yield')return;
    await saveMeliReputation(client.userId,client.sellerId,lease,{siteId:null,reputationJson:null,error:code});
  }
}
// Una publicación con su stock separado: lo que está en Full (depósito de Mercado Libre) y lo propio. Solo las
// que están o estuvieron en Full (tienen inventory_id) hacen una consulta más por variante.
async function loadMeliProduct(client:MeliClient,id:string) {
  const item=meliRecord(await client.get(`/items/${id}`)),product=normalizeMeliProduct(item,client.sellerId);
  const slots=meliFullSlots(item);
  for(let start=0;start<slots.length;start+=5)await Promise.all(slots.slice(start,start+5).map(async (slot,index)=>{
    const variant=product.variants[slot.index];
    if(!variant||variant.stock===null)return;
    // Con muchísimas variantes no se consulta una por una: alcanza con lo que dice la publicación.
    const places=start+index<100?await meliPlaces(client,slot,variant.stock):null;
    variant.places=places||(slot.shippedByFull?[{id:FULL_PLACE,units:variant.stock,ref:slot.ref}]:null);
    if(places)variant.stock=places.reduce((sum,place)=>sum+place.units,0);
  }));
  return product;
}
async function meliPlaces(client:MeliClient,slot:MeliFullSlot,stock:number) {
  // Un dato que falta no frena la sincronización; un corte de toda la conexión, sí.
  const ask=async (path:string)=>{try{return await client.get(path);}catch(error){if(['mercadolibre_permission_missing','mercadolibre_resource_unavailable','mercadolibre_invalid_api_request','mercadolibre_invalid_api_response','mercadolibre_api_unavailable'].includes(safeError(error).code))return null;throw error;}};
  const split=slot.userProductId?meliStockPlaces(await ask(`/user-products/${slot.userProductId}/stock`),slot.ref):null;
  if(split)return split;
  const full=meliAmount(meliRecord(await ask(`/inventories/${slot.inventoryId}/stock/fulfillment`)).available_quantity);
  if(full===null)return null;
  const own=Math.max(0,stock-full);
  return [{id:FULL_PLACE,units:full,ref:slot.ref},...(own?[{id:OWN_PLACE,units:own,ref:slot.ref}]:[])];
}
async function consumeEvent(client:MeliClient,lease:string,event:MeliEvent,cache:Map<string,Shipping>) {
  if(event.external_store_id!==client.sellerId)throw new MeliError('mercadolibre_resource_owner');
  if(event.event_type==='orders_v2'&&/^\/orders\/\d+$/.test(event.resource_id))await importOrder(client,lease,event.resource_id.split('/')[2],cache);
  else if(event.event_type==='items'&&/^\/items\/[A-Z]{3}\d+$/.test(event.resource_id))await saveMeliProduct(client.userId,client.sellerId,lease,await loadMeliProduct(client,event.resource_id.split('/')[2]));
  else if(event.event_type==='shipments'&&/^\/shipments\/\d+$/.test(event.resource_id)) {
    const id=event.resource_id.split('/')[2],result=await shipping(client,id);cache.set(id,result);
    if(!result.allocations)throw new MeliError('mercadolibre_shipping_pending',300);
    await queueMeliShipmentOrders(client.userId,client.sellerId,lease,event.id,[...result.allocations.keys()]);
  }else if(event.event_type==='claims'&&/^\/post-purchase\/v1\/claims\/\d+$/.test(event.resource_id)) {
    const claim=meliRecord(await client.get(event.resource_id));
    if(String(claim.id)!==event.resource_id.split('/').pop()||!meliList(claim.players).some(raw=>{const player=meliRecord(raw);return player.role==='respondent'&&String(player.user_id)===client.sellerId;}))throw new MeliError('mercadolibre_resource_owner');
    if(claim.resource!=='order')throw new MeliError('mercadolibre_invalid_resource');
    await importOrder(client,lease,meliId(claim.resource_id),cache,true);
  }else throw new MeliError('mercadolibre_invalid_resource');
}

export async function inspectMeliOrder(userId:string,id:string) {
  // Never turn an arbitrary client-supplied order id into an upstream lookup.
  if(!await getMeliOrderPostSale(userId,id))throw new MeliError('mercadolibre_order_not_found');
  const connection=await getMeliCredentials(userId);if(!connection)throw new MeliError('mercadolibre_reauthorize');
  const lease=await claimImportJob(userId,'mercadolibre',JSON.stringify(newMeliProgress(connection.external_store_id)),60_000);
  if(!lease)throw new MeliError('mercadolibre_import_busy',8);
  try {
    await importOrder(new MeliClient(userId,connection.external_store_id,Date.now()+18_000),lease.token,id,new Map(),true);
    const row=await getMeliOrderPostSale(userId,id);return {ok:true,postSale:readMeliPostSale(row?.meli_post_sale_json)};
  }finally{await releaseImportJob(userId,'mercadolibre',lease.token);}
}

// Después de cada tanda (ya sin el turno de importación) se revisan los despachos atrasados para
// avisar por mail. Solo lee la base; el mismo atraso nunca se avisa dos veces.
export async function reconcileMercadoLibre(userId:string,force=false,options:{notices?:boolean}={}) {
  const result=await reconcileMercadoLibreBatch(userId,force);
  // Se carga recién acá: los mails (plantillas y traducciones) no son parte de la importación.
  if(!result.busy&&options.notices!==false)try{const {dispatchNotices}=await import('./dispatch-notices');await dispatchNotices(userId);}catch{/* un aviso nunca frena la sincronización */}
  return result;
}

async function reconcileMercadoLibreBatch(userId:string,force:boolean) {
  if(!mercadoLibreConfigured())throw new MeliError('mercadolibre_not_configured');
  const connection=await getMeliCredentials(userId);
  if(!connection)throw new MeliError('mercadolibre_reauthorize');
  // The batch's upstream budget is 18s. Renew a fenced 60s lease at every
  // checkpoint; an interrupted request must not block recovery for ten minutes.
  // Token-renewal and other providers retain their independent longer leases.
  const leaseMs=60_000;
  const claimed=await claimImportJob(userId,'mercadolibre',JSON.stringify(newMeliProgress(connection.external_store_id)),leaseMs);
  if(!claimed)return {busy:true,pending:true,...await meliCounts(userId)};
  const checkpoint=(state:MeliProgress)=>checkpointImportJob(userId,'mercadolibre',claimed.token,JSON.stringify(state),false,leaseMs);
  const client=new MeliClient(userId,connection.external_store_id,Date.now()+18_000),cache=new Map<string,Shipping>();
  let state:MeliProgress|null=null;
  try {
    state=readMeliProgress(claimed.stateJson,connection.external_store_id);
    if(state.retryAt>Date.now())return {busy:false,pending:true,retryAt:state.retryAt,...await meliCounts(userId)};
    await markSyncStarted(userId,'mercadolibre');
    // Bounded event work shares the same tenant lease as historical import.
    for(let count=0;count<3&&Date.now()<client.deadline-1500;count++) {
      const event=await claimMeliEvent(userId,client.sellerId);if(!event)break;
      try {await consumeEvent(client,claimed.token,event,cache);await finishMeliEvent(userId,event,'processed');}
      catch(error) {
        // One notice never pauses the whole store: a resource that does not exist or is not the
        // seller's is dropped, other failures retry with backoff a few times and then are dropped.
        // Only problems with the whole connection (rate limit, token, time budget) pause the batch.
        const safe=safeError(error),outcome=meliEventOutcome(safe.code,event.attempts);
        await finishMeliEvent(userId,event,outcome==='ignored'?'ignored':'failed',safe.code,Math.max(safe.retrySeconds,Math.min(3600,30*2**Math.min(event.attempts,7))));
        if(outcome==='pause')throw error;
      }
    }
    for(const id of await recoverableSkippedOrders(userId,'mercadolibre',5)) {
      if(Date.now()>=client.deadline-3000)break;
      try{await importOrder(client,claimed.token,id,cache);}
      catch(error){const safe=safeError(error);if(['mercadolibre_resource_unavailable','mercadolibre_order_owner','mercadolibre_invalid_resource'].includes(safe.code))await forgetSkippedOrder(userId,'mercadolibre',id);else throw error;}
    }
    if(state.phase==='done'&&(force||Date.now()-Date.parse(state.through)>20*60*1000)) {
      const now=new Date();
      const from=new Date(Math.max(Date.parse(importHistoryStart(now)),Date.parse(state.through)-10*60*1000)).toISOString();
      state=newMeliProgress(client.sellerId,from,now.toISOString());
      await checkpoint(state);
    }
    for(let units=0;units<20&&state.phase!=='done'&&Date.now()<client.deadline-1500;units++) {
      if(state.phase==='orders') {
        if(state.pendingOrders.length) {
          try {await importOrder(client,claimed.token,state.pendingOrders[0],cache);}
          catch(error) {
            // An operation whose seller cannot be verified is never saved, but it must not stop
            // the rest of the store's sales: it is skipped and logged with its ID to review it.
            const code=safeError(error).code;
            if(code!=='mercadolibre_resource_owner'&&code!=='mercadolibre_order_owner')throw error;
            await recordError({source:'server',message:'Mercado Libre: operación salteada (no se pudo verificar el vendedor)',path:'mercadolibre-sync/orders',detail:`${code} · orden ${state.pendingOrders[0]}`,userId}).catch(()=>undefined);
          }
          state.pendingOrders.shift();
          if(!state.pendingOrders.length) {
            const window=state.windows[0];window.offset+=state.pageCount;
            if(window.offset>=state.pageTotal)state.windows.shift();
          }
        }else if(!state.windows.length)state.phase='products';
        else {
          const window=state.windows[0],params=new URLSearchParams({seller:client.sellerId,limit:String(MELI_PAGE_SIZE),offset:String(window.offset),sort:'date_asc'});
          const field=state.mode==='history'?'order.date_created':'order.date_last_updated';
          params.set(`${field}.from`,window.from);params.set(`${field}.to`,window.to);
          if(window.cancelled)params.set('order.status','cancelled');
          const page=meliRecord(await client.get(`/orders/search?${params}`)),paging=meliRecord(page.paging),total=Number(paging.total);
          if(!Number.isSafeInteger(total)||total<0||!Array.isArray(page.results))throw new MeliError('mercadolibre_invalid_api_response');
          if(total>MELI_WINDOW_SIZE)splitMeliWindow(state);
          else {
            const ids=meliList(page.results).map(value=>meliId(meliRecord(value).id));
            if(!ids.length&&window.offset<total)throw new MeliError('mercadolibre_incomplete_page');
            if(ids.length>0&&window.offset+ids.length>=MELI_WINDOW_SIZE&&window.offset+ids.length<total)splitMeliWindow(state);
            else {state.pendingOrders=ids;state.pageCount=ids.length;state.pageTotal=total;if(!ids.length)state.windows.shift();}
          }
        }
      }else if(state.pendingItems.length) {
        const id=state.pendingItems[0],product=await loadMeliProduct(client,id);
        if(product.externalId!==id)throw new MeliError('mercadolibre_invalid_api_response');
        await saveMeliProduct(userId,client.sellerId,claimed.token,product);state.pendingItems.shift();
      }else {
        if(state.scanInFlight||state.scrollId&&state.scrollExpires<Date.now()){state.scrollId=null;state.scrollExpires=0;}
        const params=new URLSearchParams({search_type:'scan',limit:String(MELI_PAGE_SIZE)});
        if(state.scrollId)params.set('scroll_id',state.scrollId);
        // Provider scrolls are stateful. Persist intent before advancing it; if
        // a crash loses the response, restart the scan rather than skip a page.
        state.scanInFlight=true;
        await checkpoint(state);
        let value:unknown;
        try {value=await client.get(`/users/${client.sellerId}/items/search?${params}`);}
        catch(error) {
          if(state.scrollId&&safeError(error).code==='mercadolibre_invalid_api_request'){state.scrollId=null;state.scrollExpires=0;state.scanInFlight=false;await checkpoint(state);continue;}
          throw error;
        }
        const page=meliRecord(value);
        state.scanInFlight=false;
        if(value===null||page.results===null||Array.isArray(page.results)&&!page.results.length)state.phase='done';
        else {
          if(!Array.isArray(page.results)||typeof page.scroll_id!=='string'||!page.scroll_id)throw new MeliError('mercadolibre_invalid_api_response');
          state.pendingItems=page.results.map(meliItemId);state.scrollId=page.scroll_id;state.scrollExpires=Date.now()+4*60*1000;
        }
      }
      await checkpoint(state);
    }
    state.retryAt=0;
    await checkpoint(state);
    if(state.phase==='done')for(const id of await meliOrdersMissingCosts(userId)) {
      if(Date.now()>=client.deadline-1500)break;
      await importOrder(client,claimed.token,id,cache,true);
    }
    if(state.phase==='done') {
      // Plazos de despacho que faltan o que pueden haber cambiado, de a poco en cada tanda.
      for(const id of await meliShippingToRefresh(userId,3)) {
        if(Date.now()>=client.deadline-3000)break;
        try{await importOrder(client,claimed.token,id,cache);}
        catch(error){const code=safeError(error).code;if(['mercadolibre_resource_unavailable','mercadolibre_order_owner','mercadolibre_invalid_resource'].includes(code))await markMeliShippingChecked(userId,id);else throw error;}
      }
      if(Date.now()<client.deadline-3000)await refreshReputation(client,claimed.token);
    }
    const counts=await meliCounts(userId);
    if(state.phase==='done') {await completeMeliImport(userId,client.sellerId,claimed.token);await markSyncCompleted(userId,'mercadolibre',counts.orders,counts.products,MELI_IMPORT_VERSION,state.through);}
    else await markSyncPending(userId,'mercadolibre',counts.orders,counts.products);
    return {busy:false,pending:state.phase!=='done'||counts.pendingEvents>0,...counts};
  }catch(error) {
    const safe=safeError(error);
    if(safe.code!=='mercadolibre_batch_yield')console.warn('[mercadolibre-sync] paused',{category:safe.code,phase:state?.phase??'uninitialized'});
    if(state) {
      state.retryAt=safe.code==='mercadolibre_batch_yield'?0:Date.now()+safe.retrySeconds*1000;
      await checkpoint(state);
    }
    const counts=await meliCounts(userId);
    if(safe.code==='mercadolibre_batch_yield')await markSyncPending(userId,'mercadolibre',counts.orders,counts.products);
    else await markSyncFailed(userId,'mercadolibre',safe.code);
    return {busy:false,pending:true,error:safe.code,retryAt:state?.retryAt||0,...counts};
  }finally {await releaseImportJob(userId,'mercadolibre',claimed.token);}
}

export async function getMeliSyncView(userId:string) {
  const [integrations,status,progress,counts]=await Promise.all([getIntegrations(userId),getSyncStatus(userId,'mercadolibre'),getMeliProgress(userId),meliCounts(userId)]);
  const connection=integrations.results.find(row=>row.provider==='mercadolibre'&&row.status!=='disconnected');
  let state:MeliProgress|null=null;
  try {if(progress&&connection)state=readMeliProgress(progress.state_json,String(connection.external_store_id));}catch{/* Surface a recoverable error, never the raw state or encrypted tokens. */}
  const missingConfig=mercadoLibreMissingConfig();
  return {available:missingConfig.length===0,missingConfig,connection:connection?{status:connection.status,sellerId:connection.external_store_id}:null,phase:state?.phase||null,pending:!!connection&&(state?.phase!=='done'||counts.pendingEvents>0),retryAt:state?.retryAt||0,leaseExpiresAt:progress?.lease_expires_at||0,batchUpdatedAt:progress?.updated_at||null,status,historyMonths:IMPORT_HISTORY_MONTHS,...counts};
}

// Request-lifetime background work only. A durable scheduled invocation of the
// existing authenticated reconciliation route is still needed when nobody is
// using the panel or when provider delivery/Worker execution fails.
export async function runMeliBackground(userId:string) {
  try {await reconcileMercadoLibre(userId);}catch{await markSyncFailed(userId,'mercadolibre','mercadolibre_background_pending');}
}
