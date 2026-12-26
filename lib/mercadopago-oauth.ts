import { env } from './env';

// Conexión de Mercado Pago de cada tienda (OAuth, solo lectura). Es otra cosa que el cobro de la
// suscripción de Rentia (lib/mercadopago.ts usa MERCADOPAGO_ACCESS_TOKEN, la cuenta de Rentia):
// acá cada tienda autoriza su propia cuenta y Rentia guarda SU token, cifrado.
// Docs: https://www.mercadopago.com.ar/developers/es/docs/security/oauth/creation y /renewal
// - Autorización: auth.mercadopago.com.ar/authorization?client_id&response_type=code&platform_id=mp&state&redirect_uri
// - Token: POST https://api.mercadopago.com/oauth/token (JSON) con grant_type authorization_code o
//   refresh_token. El access token dura 180 días; al renovarlo también cambia el refresh token.

export const MP_AUTHORIZE_URL='https://auth.mercadopago.com.ar/authorization';
export const MP_TOKEN_URL='https://api.mercadopago.com/oauth/token';
export const MP_CALLBACK_PATH='/api/integrations/mercadopago/callback';
const DEFAULT_TOKEN_SECONDS=180*24*60*60;

type Runtime={MP_OAUTH_CLIENT_ID?:string;MP_OAUTH_CLIENT_SECRET?:string;TOKEN_ENCRYPTION_KEY?:string;RENTIA_PUBLIC_ORIGIN?:string};
export const mercadoPagoOAuthRuntime=(source:Record<string,string|undefined>=env)=>source as Runtime;

// Sin las credenciales de la app de Mercado Pago en el servidor, la función se ve como "Próximamente".
export function mercadoPagoConnectConfigured(source:Record<string,string|undefined>=env) {
  const runtime=mercadoPagoOAuthRuntime(source);
  return Boolean(runtime.MP_OAUTH_CLIENT_ID?.trim()&&runtime.MP_OAUTH_CLIENT_SECRET?.trim()&&runtime.TOKEN_ENCRYPTION_KEY?.trim());
}

// Tiene que ser idéntica a la que está cargada en la app de Mercado Pago.
export function mercadoPagoRedirectUri(requestUrl:string,source:Record<string,string|undefined>=env) {
  const origin=(mercadoPagoOAuthRuntime(source).RENTIA_PUBLIC_ORIGIN||new URL(requestUrl).origin).replace(/\/$/,'');
  return `${origin}${MP_CALLBACK_PATH}`;
}

export function mercadoPagoAuthorizeUrl(state:string,redirectUri:string,source:Record<string,string|undefined>=env) {
  const url=new URL(MP_AUTHORIZE_URL);
  url.searchParams.set('client_id',mercadoPagoOAuthRuntime(source).MP_OAUTH_CLIENT_ID?.trim()||'');
  url.searchParams.set('response_type','code');
  url.searchParams.set('platform_id','mp');
  url.searchParams.set('state',state);
  url.searchParams.set('redirect_uri',redirectUri);
  return url;
}

export type MercadoPagoTokens={accessToken:string;refreshToken:string;expiresAt:string;userId:string;scope:string;liveMode:boolean};

// Errores sin texto de Mercado Pago (puede traer datos de la cuenta): solo una categoría.
export type MpErrorCode='invalid_grant'|'invalid_client'|'reauthorize'|'forbidden'|'rate_limit'|'invalid_response'|'network'|'timeout'|'unavailable'|'not_connected';
export class MercadoPagoError extends Error {
  readonly code:MpErrorCode;
  readonly status:number|null;
  constructor(code:MpErrorCode,status:number|null=null) { super(`mercadopago_${code}`); this.name='MercadoPagoError'; this.code=code; this.status=status; }
}

// Respuesta del token → tokens validados. Sin access o refresh token, o sin user_id numérico, no sirve.
export function parseTokenResponse(value:unknown,now=Date.now()):MercadoPagoTokens {
  const body=value&&typeof value==='object'?value as Record<string,unknown>:{};
  const accessToken=typeof body.access_token==='string'?body.access_token:'';
  const refreshToken=typeof body.refresh_token==='string'?body.refresh_token:'';
  const userId=String(body.user_id??'');
  if(!accessToken||!refreshToken||!/^\d{1,20}$/.test(userId))throw new MercadoPagoError('invalid_response');
  const seconds=Number(body.expires_in);
  const life=Number.isFinite(seconds)&&seconds>0?seconds:DEFAULT_TOKEN_SECONDS;
  return {accessToken,refreshToken,userId,expiresAt:new Date(now+life*1000).toISOString(),scope:typeof body.scope==='string'?body.scope:'',liveMode:body.live_mode!==false};
}

export function tokenErrorCode(status:number,body:unknown):MpErrorCode {
  const error=body&&typeof body==='object'?String((body as Record<string,unknown>).error||''):'';
  if(error==='invalid_grant')return 'invalid_grant';
  if(error==='invalid_client'||status===401)return 'invalid_client';
  if(status===403)return 'forbidden';
  if(status===429)return 'rate_limit';
  return 'unavailable';
}

async function postToken(body:Record<string,string>,fetcher:typeof fetch=fetch) {
  let response:Response;
  try {
    response=await fetcher(MP_TOKEN_URL,{method:'POST',headers:{accept:'application/json','content-type':'application/json'},body:JSON.stringify(body),redirect:'manual',signal:AbortSignal.timeout(15000)});
  } catch(error) {
    throw new MercadoPagoError(error instanceof Error&&['TimeoutError','AbortError'].includes(error.name)?'timeout':'network');
  }
  const json=await response.json().catch(()=>null) as unknown;
  if(!response.ok)throw new MercadoPagoError(tokenErrorCode(response.status,json),response.status);
  return parseTokenResponse(json);
}

export function exchangeMercadoPagoCode(code:string,redirectUri:string,fetcher?:typeof fetch) {
  const runtime=mercadoPagoOAuthRuntime();
  if(!mercadoPagoConnectConfigured())throw new MercadoPagoError('invalid_client');
  return postToken({client_id:runtime.MP_OAUTH_CLIENT_ID!.trim(),client_secret:runtime.MP_OAUTH_CLIENT_SECRET!.trim(),grant_type:'authorization_code',code,redirect_uri:redirectUri},fetcher);
}

export function refreshMercadoPagoToken(refreshToken:string,fetcher?:typeof fetch) {
  const runtime=mercadoPagoOAuthRuntime();
  if(!mercadoPagoConnectConfigured())throw new MercadoPagoError('invalid_client');
  return postToken({client_id:runtime.MP_OAUTH_CLIENT_ID!.trim(),client_secret:runtime.MP_OAUTH_CLIENT_SECRET!.trim(),grant_type:'refresh_token',refresh_token:refreshToken},fetcher);
}

// Se renueva antes de que venza: en la tarea diaria, si faltan 30 días o menos; a pedido, si falta 1.
export const DAILY_RENEW_BEFORE_DAYS=30;
export function tokenNeedsRefresh(expiresAt:string,now:number,days:number) {
  const time=Date.parse(expiresAt);
  return !Number.isFinite(time)||time-now<=days*24*60*60*1000;
}
