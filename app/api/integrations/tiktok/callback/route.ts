import { NextResponse } from 'next/server';
import { consumeOAuthState, saveIntegration } from '../../../../../db/database';
import { exchangeTiktokCode, syncTiktokAds, tiktokConfigured, TiktokError, tiktokRuntime } from '../../../../../lib/tiktok';
import { encryptToken } from '../../../../../lib/token-crypto';

// TikTok vuelve con auth_code (también manda `code`, igual) y el state que generó Rentia.
export async function GET(request:Request) {
  const url=new URL(request.url);
  const panel=(query:string)=>NextResponse.redirect(new URL(`/panel?section=integraciones&${query}`,request.url));
  const code=url.searchParams.get('auth_code')||url.searchParams.get('code');
  const state=url.searchParams.get('state');
  if (!code) return panel(state?'error=tiktok_denied':'error=tiktok_oauth');
  if (!state) return panel('error=tiktok_oauth');
  const userId=await consumeOAuthState(state,'tiktok');
  if (!userId) return panel('error=tiktok_state');
  const runtime=tiktokRuntime();
  if (!tiktokConfigured()||!runtime.TOKEN_ENCRYPTION_KEY) return panel('error=tiktok_credentials');
  let saved=false;
  try {
    const token=await exchangeTiktokCode(code);
    const encrypted=await encryptToken(token.accessToken,runtime.TOKEN_ENCRYPTION_KEY);
    // TikTok no da un identificador de la persona con estos permisos: una sola conexión por tienda.
    await saveIntegration({userId,provider:'tiktok',storeId:'tiktok',encryptedToken:encrypted.encryptedToken,iv:encrypted.iv,scopes:token.scope.join(',')});
    saved=true;
    // La sincronización guarda las cuentas autorizadas, elige la primera y trae el historial.
    await syncTiktokAds(userId,{full:true});
    return panel('connected=tiktok');
  } catch (error) {
    // El código de TikTok (permisos, app en revisión, código vencido) es lo único que permite
    // diagnosticar una conexión fallida; nunca incluye el token.
    console.error(JSON.stringify({level:'error',route:'integrations/tiktok/callback',code:error instanceof TiktokError?error.code:null,message:error instanceof Error?error.message:String(error)}));
    return panel(saved?'error=tiktok_sync':'error=tiktok_connection');
  }
}
