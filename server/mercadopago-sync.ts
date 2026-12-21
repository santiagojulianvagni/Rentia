// Mercado Pago de la tienda: lee los pagos (solo lectura) y guarda la foto que muestra el panel.
// - A pedido (botón «Actualizar ahora», con espera mínima de 5 minutos) y en la tarea diaria.
// - La tarea diaria también renueva el permiso antes de que venza (dura 180 días).
// - Cada lectura tiene tope de tiempo y de páginas: si no entra todo, la foto queda marcada «parcial».
// Nunca se llama a un endpoint que cambie algo en la cuenta de Mercado Pago.

import { claimMercadoPagoRefresh, getMercadoPagoRow, markMercadoPagoReauthorize, mercadoPagoAccountsToRefresh, mercadoPagoTokensToRenew, saveMercadoPagoError, saveMercadoPagoSummary, saveMercadoPagoTokens, type MercadoPagoRow } from '../db/mercadopago';
import { DAILY_RENEW_BEFORE_DAYS, MercadoPagoError, mercadoPagoConnectConfigured, mercadoPagoOAuthRuntime, refreshMercadoPagoToken, tokenNeedsRefresh } from '../lib/mercadopago-oauth';
import { mpDay, parseBalance, parsePayment, RELEASE_HORIZON_DAYS, summarizeMercadoPago, type MpBalance, type MpPayment } from '../lib/mercadopago-money';
import { decryptToken, encryptToken } from '../lib/token-crypto';

const API='https://api.mercadopago.com';
const DAY=24*60*60*1000;
export const MP_PAGE_SIZE=100;
export const MP_MAX_PAGES=25;

type Fetcher=typeof fetch;

// GET a la API con el token de la tienda. Los errores salen como categoría, sin el texto de Mercado Pago.
export async function mpGet(path:string,token:string,fetcher:Fetcher=fetch,timeout=15000) {
  let response:Response;
  try { response=await fetcher(`${API}${path}`,{headers:{authorization:`Bearer ${token}`,accept:'application/json'},redirect:'manual',signal:AbortSignal.timeout(timeout)}); }
  catch(error) { throw new MercadoPagoError(error instanceof Error&&['TimeoutError','AbortError'].includes(error.name)?'timeout':'network'); }
  if(response.status===401)throw new MercadoPagoError('reauthorize',401);
  if(response.status===403)throw new MercadoPagoError('forbidden',403);
  if(response.status===429)throw new MercadoPagoError('rate_limit',429);
  if(!response.ok)throw new MercadoPagoError('unavailable',response.status);
  return await response.json().catch(()=>{throw new MercadoPagoError('invalid_response',response.status);}) as unknown;
}

// Fecha para la búsqueda: hora argentina con su desfase (−03:00).
export const mpSearchDate=(day:string,end=false)=>`${day}T${end?'23:59:59.999':'00:00:00.000'}-03:00`;

// Todas las páginas de una búsqueda, hasta el tope de páginas o de tiempo.
export async function searchPayments(token:string,params:Record<string,string>,options:{deadline:number;maxPages?:number;fetcher?:Fetcher}) {
  const payments:MpPayment[]=[];
  let offset=0,partial=false;
  for(let page=0;;page++) {
    if(page>=(options.maxPages??MP_MAX_PAGES)||Date.now()>options.deadline-2000){partial=true;break;}
    const query=new URLSearchParams({...params,limit:String(MP_PAGE_SIZE),offset:String(offset)});
    const body=await mpGet(`/v1/payments/search?${query}`,token,options.fetcher) as Record<string,unknown>;
    const results=Array.isArray(body?.results)?body.results:[];
    for(const item of results){const payment=parsePayment(item);if(payment)payments.push(payment);}
    const total=Number((body?.paging as Record<string,unknown>|undefined)?.total);
    offset+=results.length;
    if(results.length<MP_PAGE_SIZE||(Number.isFinite(total)&&offset>=total))break;
  }
  return {payments,partial};
}

// Saldo de la cuenta. Mercado Pago no lo documenta para apps de terceros: si no responde (con cualquier
// error, 401 incluido), queda sin dato. Un 401 acá no quiere decir que el permiso venció: las búsquedas
// de pagos ya funcionaron con el mismo token. Solo un 401 en esas búsquedas pide volver a conectar.
export async function readBalance(token:string,mpUserId:string,fetcher?:Fetcher):Promise<MpBalance|null> {
  try { return parseBalance(await mpGet(`/users/${encodeURIComponent(mpUserId)}/mercadopago_account/balance`,token,fetcher,8000)); }
  catch { return null; }
}

const key=()=>mercadoPagoOAuthRuntime().TOKEN_ENCRYPTION_KEY||'';

// Token de acceso con el refresh token que hay en la tabla en ese momento (guard): las escrituras
// posteriores solo cambian la fila si sigue siendo ese.
type LiveToken={token:string;guard:string};

// Los tokens que hay ahora en la tabla, si la cuenta sigue conectada (otra renovación ganó o la tienda
// volvió a conectar mientras tanto).
async function currentTokens(userId:string):Promise<LiveToken|null> {
  const fresh=await getMercadoPagoRow(userId);
  if(!fresh||fresh.status!=='connected')return null;
  return {token:await decryptToken(fresh.encrypted_access_token,fresh.access_iv,key()),guard:fresh.encrypted_refresh_token};
}

// Renueva el permiso y guarda los dos tokens nuevos. El refresh token de Mercado Pago se usa una sola vez:
// si dos renovaciones se cruzan (la tarea diaria y «Actualizar ahora») o la tienda vuelve a conectar en el
// medio, la que llega tarde no pisa los tokens buenos ni marca «volver a conectar»: usa los de la tabla.
export async function renewMercadoPagoToken(row:MercadoPagoRow,now=new Date(),fetcher?:Fetcher):Promise<LiveToken> {
  const refreshToken=await decryptToken(row.encrypted_refresh_token,row.refresh_iv,key());
  let tokens;
  try { tokens=await refreshMercadoPagoToken(refreshToken,fetcher); }
  catch(error) {
    if(error instanceof MercadoPagoError&&['invalid_grant','reauthorize'].includes(error.code)) {
      if(!await markMercadoPagoReauthorize(row.user_id,now,row.encrypted_refresh_token)) {
        const current=await currentTokens(row.user_id);
        if(current)return current;
      }
    }
    throw error;
  }
  const [access,refresh]=await Promise.all([encryptToken(tokens.accessToken,key()),encryptToken(tokens.refreshToken,key())]);
  if(await saveMercadoPagoTokens(row.user_id,{access,refresh,expiresAt:tokens.expiresAt},now,row.encrypted_refresh_token))return {token:tokens.accessToken,guard:refresh.encryptedToken};
  const current=await currentTokens(row.user_id);
  if(current)return current;
  throw new MercadoPagoError('not_connected');
}

async function accessToken(row:MercadoPagoRow,now:Date,renewDays:number,fetcher?:Fetcher):Promise<LiveToken> {
  if(tokenNeedsRefresh(row.expires_at,now.getTime(),renewDays))return renewMercadoPagoToken(row,now,fetcher);
  return {token:await decryptToken(row.encrypted_access_token,row.access_iv,key()),guard:row.encrypted_refresh_token};
}

// Lee Mercado Pago y guarda la foto. Dos búsquedas:
// 1) por fecha de liberación, del 1 del mes a dentro de 30 días (a liberar y liberado);
// 2) por última actualización desde el 1 del mes (cobros, comisiones, devoluciones, contracargos y reclamos).
export async function refreshMercadoPagoSummary(userId:string,options:{now?:Date;deadline?:number;fetcher?:Fetcher;renewDays?:number}={}) {
  const now=options.now||new Date();
  const deadline=options.deadline??Date.now()+40_000;
  const row=await getMercadoPagoRow(userId);
  if(!row||row.status!=='connected')return {ok:false as const,error:'not_connected'};
  let guard=row.encrypted_refresh_token;
  try {
    const live=await accessToken(row,now,options.renewDays??1,options.fetcher);
    const token=live.token;guard=live.guard;
    const today=mpDay(now.getTime()),monthStart=`${today.slice(0,7)}-01`;
    const until=mpDay(now.getTime()+RELEASE_HORIZON_DAYS*DAY);
    const base={'collector.id':row.mp_user_id,sort:'date_last_updated',criteria:'desc'};
    const releases=await searchPayments(token,{...base,sort:'money_release_date',criteria:'asc',range:'money_release_date',begin_date:mpSearchDate(monthStart),end_date:mpSearchDate(until,true)},{deadline,fetcher:options.fetcher});
    const activity=await searchPayments(token,{...base,range:'date_last_updated',begin_date:mpSearchDate(monthStart),end_date:'NOW'},{deadline,fetcher:options.fetcher});
    const balance=Date.now()<deadline-3000?await readBalance(token,row.mp_user_id,options.fetcher):null;
    const summary=summarizeMercadoPago({payments:[...releases.payments,...activity.payments],now,balance,partial:releases.partial||activity.partial});
    await saveMercadoPagoSummary(userId,summary,now);
    return {ok:true as const,summary};
  } catch(error) {
    const code=error instanceof MercadoPagoError?error.code:'unavailable';
    // Solo marca «volver a conectar» si los tokens que fallaron siguen en la tabla.
    if(code==='reauthorize')await markMercadoPagoReauthorize(userId,now,guard);
    else if(code!=='not_connected')await saveMercadoPagoError(userId,code,now);
    return {ok:false as const,error:code};
  }
}

// «Actualizar ahora»: con espera mínima entre pedidos (la marca se pone en un solo paso).
export async function refreshMercadoPagoOnDemand(userId:string,now=new Date()) {
  if(!await claimMercadoPagoRefresh(userId,now)) {
    const row=await getMercadoPagoRow(userId);
    return {ok:false as const,error:row?.status==='connected'?'too_soon':'not_connected'};
  }
  return refreshMercadoPagoSummary(userId,{now,deadline:Date.now()+25_000});
}

// Tarea diaria, con su propio tope de tiempo: primero renueva permisos que vencen en 30 días o menos,
// después actualiza las fotos de más de 20 horas.
export async function dailyMercadoPagoRefresh(options:{now?:Date;budgetMs?:number}={}) {
  if(!mercadoPagoConnectConfigured())return {skipped:'not_configured'};
  const now=options.now||new Date();
  const deadline=Date.now()+(options.budgetMs??30_000);
  let renewed=0,refreshed=0,failed=0;
  for(const userId of await mercadoPagoTokensToRenew(new Date(now.getTime()+DAILY_RENEW_BEFORE_DAYS*DAY).toISOString())) {
    if(Date.now()>deadline-5000)break;
    const row=await getMercadoPagoRow(userId);
    if(!row)continue;
    try{await renewMercadoPagoToken(row,now);renewed++;}catch{failed++;}
  }
  for(const userId of await mercadoPagoAccountsToRefresh(new Date(now.getTime()-20*60*60*1000).toISOString())) {
    if(Date.now()>deadline-8000)break;
    const result=await refreshMercadoPagoSummary(userId,{now,deadline:Math.min(deadline,Date.now()+20_000),renewDays:DAILY_RENEW_BEFORE_DAYS});
    if(result.ok)refreshed++;else failed++;
  }
  return {renewed,refreshed,failed};
}
