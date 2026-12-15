import { NextResponse } from 'next/server';
import { saveIntegration } from '../../../../../db/database';
import { exchangeGoogleAdsCode, GOOGLE_ADS_SCOPE, GoogleAdsError, googleAdsConfigured, googleAdsRuntime, syncGoogleAds } from '../../../../../lib/google-ads';
import { encryptToken } from '../../../../../lib/token-crypto';
import { clearOAuthBindingCookie, logOAuthBindingFailure, oauthBindingError, verifyOAuthBinding } from '../../../../../lib/oauth-binding';

// Google vuelve con `code` y el state que generó Rentia, o con `error=access_denied` si la persona no aceptó.

// La cookie que ata el pedido a este navegador se usa una sola vez: se borra salga como salga.
export async function GET(request:Request) {
  const response=await handle(request);
  response.headers.set('cache-control','no-store');
  response.headers.append('set-cookie',clearOAuthBindingCookie('google_ads'));
  return response;
}

async function handle(request:Request) {
  const url=new URL(request.url);
  const panel=(query:string)=>NextResponse.redirect(new URL(`/panel?section=integraciones&${query}`,request.url));
  const code=url.searchParams.get('code');
  const state=url.searchParams.get('state');
  if (url.searchParams.get('error')||!code) return panel(state?'error=google_ads_denied':'error=google_ads_oauth');
  if (!state) return panel('error=google_ads_oauth');
  // Solo en el navegador que empezó la conexión, con la misma sesión y permiso para administrar.
  const binding=await verifyOAuthBinding(request,'google_ads',state);
  if (!binding.ok) { logOAuthBindingFailure('google_ads',binding.reason); return panel(`error=${oauthBindingError('google_ads',binding.reason)}`); }
  const userId=binding.user.id;
  const runtime=googleAdsRuntime();
  if (!googleAdsConfigured()||!runtime.TOKEN_ENCRYPTION_KEY) return panel('error=google_ads_credentials');
  let saved=false;
  try {
    const token=await exchangeGoogleAdsCode(code,request.url);
    // Con el consentimiento granular de Google se puede destildar el permiso: sin él no hay nada que leer.
    if (!token.scopes.includes(GOOGLE_ADS_SCOPE)) return panel('error=google_ads_scope');
    // Se guarda solo el refresh token, cifrado. Una sola conexión de Google Ads por tienda.
    const encrypted=await encryptToken(token.refreshToken,runtime.TOKEN_ENCRYPTION_KEY);
    await saveIntegration({userId,provider:'google_ads',storeId:'google_ads',encryptedToken:encrypted.encryptedToken,iv:encrypted.iv,scopes:token.scopes.join(' ')});
    saved=true;
    // La sincronización guarda las cuentas que se pueden medir, elige la primera y trae el historial.
    await syncGoogleAds(userId,{full:true,accessToken:token.accessToken});
    return panel('connected=google_ads');
  } catch (error) {
    // El código de Google es lo único que permite diagnosticar una conexión fallida; nunca incluye el token.
    console.error(JSON.stringify({level:'error',route:'integrations/google/callback',status:error instanceof GoogleAdsError?error.status:null,code:error instanceof GoogleAdsError?error.code:null,message:error instanceof Error?error.message:String(error)}));
    return panel(saved?'error=google_ads_sync':'error=google_ads_connection');
  }
}
