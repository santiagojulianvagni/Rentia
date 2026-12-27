import { consumeOAuthState, createOAuthState, OAUTH_STATE_SECONDS } from '../db/database';
import { env } from './env';
import { getRentiaUser, type RentiaUser } from './session';
import { canEditArea } from '../server/team-permissions';

// Ata cada pedido de permiso (OAuth) de Tiendanube, Meta, Google Ads y TikTok al navegador y a la
// sesión de Rentia que lo empezó, como Mercado Libre. Al empezar se guarda una cookie HttpOnly
// (una por proveedor, así dos conexiones no se pisan) con una firma del estado, la cuenta y la
// persona. La vuelta solo se acepta en ese mismo navegador, con la misma sesión y si esa persona
// puede administrar la cuenta. Así nadie puede mandar su link de permiso a otra persona para
// quedarse con la tienda o las campañas de ella.

export type OAuthProvider='tiendanube'|'meta'|'google_ads'|'tiktok'|'mercadopago';
export const OAUTH_BINDING_SECONDS=OAUTH_STATE_SECONDS;
const COOKIE_PREFIX='__Host-rentia_oauth_';

export const oauthBindingCookieName=(provider:OAuthProvider)=>`${COOKIE_PREFIX}${provider}`;
const actorOf=(user:RentiaUser)=>user.clerkUserId||user.id;
const bindingKey=()=>(env.TOKEN_ENCRYPTION_KEY||'').trim();

const toHex=(bytes:ArrayBuffer)=>Array.from(new Uint8Array(bytes),byte=>byte.toString(16).padStart(2,'0')).join('');

// Firma (HMAC-SHA256) de proveedor, estado, cuenta y persona. Sin la clave del servidor no se
// puede fabricar, y no deja ver el estado ni los identificadores.
export async function oauthBindingValue(provider:OAuthProvider,state:string,userId:string,actorId:string,key=bindingKey()) {
  if (!key) throw new Error('oauth_binding_key_missing');
  const cryptoKey=await crypto.subtle.importKey('raw',new TextEncoder().encode(`rentia-oauth-binding:${key}`),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  return toHex(await crypto.subtle.sign('HMAC',cryptoKey,new TextEncoder().encode(JSON.stringify([provider,state,userId,actorId]))));
}

export function oauthBindingCookie(provider:OAuthProvider,value:string,maxAge=OAUTH_BINDING_SECONDS) {
  return `${oauthBindingCookieName(provider)}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`;
}
export const clearOAuthBindingCookie=(provider:OAuthProvider)=>oauthBindingCookie(provider,'',0);

export function readOAuthBindingCookie(request:Request,provider:OAuthProvider) {
  const name=oauthBindingCookieName(provider);
  for (const part of (request.headers.get('cookie')||'').split(';')) {
    const [cookie,...rest]=part.trim().split('=');
    if (cookie===name) { const value=rest.join('='); return /^[a-f0-9]{64}$/.test(value)?value:null; }
  }
  return null;
}

function sameValue(a:string,b:string) {
  if (a.length!==b.length) return false;
  let diff=0;
  for (let index=0;index<a.length;index++) diff|=a.charCodeAt(index)^b.charCodeAt(index);
  return diff===0;
}

// Empieza el pedido de permiso: crea el estado de un solo uso y la cookie que lo ata a este navegador.
// Devuelve null si falta la clave del servidor (TOKEN_ENCRYPTION_KEY).
export async function startOAuthBinding(user:RentiaUser,provider:OAuthProvider) {
  if (!bindingKey()) return null;
  const state=crypto.randomUUID().replaceAll('-','');
  const value=await oauthBindingValue(provider,state,user.id,actorOf(user));
  await createOAuthState(user.id,provider,state);
  return {state,cookie:oauthBindingCookie(provider,value)};
}

export type OAuthBindingFailure='state_missing'|'cookie_missing'|'credentials_missing'|'session_missing'|'role_revoked'|'binding_mismatch'|'state_expired_or_used';
export type OAuthBindingResult={ok:true;user:RentiaUser}|{ok:false;reason:OAuthBindingFailure};

// Controla la vuelta: cookie de este navegador, sesión actual de quien empezó, que pueda administrar
// la cuenta y que el estado no se haya usado. Recién ahí consume el estado (en un solo paso).
export async function verifyOAuthBinding(request:Request,provider:OAuthProvider,state:string|null):Promise<OAuthBindingResult> {
  if (!state||!/^[a-f0-9]{32}$/.test(state)) return {ok:false,reason:'state_missing'};
  const cookie=readOAuthBindingCookie(request,provider);
  if (!cookie) return {ok:false,reason:'cookie_missing'};
  if (!bindingKey()) return {ok:false,reason:'credentials_missing'};
  const user=await getRentiaUser();
  if (!user) return {ok:false,reason:'session_missing'};
  if (!await canEditArea(user,'configuracion')) return {ok:false,reason:'role_revoked'};
  if (!sameValue(cookie,await oauthBindingValue(provider,state,user.id,actorOf(user)))) return {ok:false,reason:'binding_mismatch'};
  if (!await consumeOAuthState(state,provider,user.id)) return {ok:false,reason:'state_expired_or_used'};
  return {ok:true,user};
}

// Motivo fijo en los registros: nunca el estado, la cookie ni el código.
export function logOAuthBindingFailure(provider:OAuthProvider,reason:OAuthBindingFailure) {
  console.warn(JSON.stringify({level:'warn',route:`integrations/${provider}/callback`,reason}));
}

// Código de error para el panel: problemas de sesión piden volver a ingresar; el resto, empezar de nuevo.
export function oauthBindingError(provider:'tiendanube'|'meta'|'google_ads'|'tiktok',reason:OAuthBindingFailure) {
  if (reason==='session_missing'||reason==='role_revoked') return 'oauth_session';
  return `${provider}_state`;
}
