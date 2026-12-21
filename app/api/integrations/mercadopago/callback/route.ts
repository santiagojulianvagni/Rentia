import { NextResponse } from 'next/server';
import { saveMercadoPagoConnection } from '../../../../../db/mercadopago';
import { exchangeMercadoPagoCode, MercadoPagoError, mercadoPagoConnectConfigured, mercadoPagoOAuthRuntime, mercadoPagoRedirectUri } from '../../../../../lib/mercadopago-oauth';
import { encryptToken } from '../../../../../lib/token-crypto';
import { clearOAuthBindingCookie, logOAuthBindingFailure, verifyOAuthBinding } from '../../../../../lib/oauth-binding';
import { refreshMercadoPagoSummary } from '../../../../../server/mercadopago-sync';

// Mercado Pago vuelve con `code` y el `state` que generó Rentia. La cookie que ata el pedido a este
// navegador se usa una sola vez: se borra salga como salga.
export async function GET(request:Request) {
  const response=await handle(request);
  response.headers.set('cache-control','no-store');
  response.headers.append('set-cookie',clearOAuthBindingCookie('mercadopago'));
  return response;
}

async function handle(request:Request) {
  const url=new URL(request.url);
  const panel=(query:string)=>NextResponse.redirect(new URL(`/panel?section=mercado-pago&${query}`,request.url));
  const code=url.searchParams.get('code');
  const state=url.searchParams.get('state');
  if (!code) return panel(state?'mp_error=denied':'mp_error=oauth');
  if (!/^[A-Za-z0-9_-]{1,512}$/.test(code)) return panel('mp_error=oauth');
  // Solo en el navegador que empezó la conexión, con la misma sesión y permiso para administrar.
  const binding=await verifyOAuthBinding(request,'mercadopago',state);
  if (!binding.ok) { logOAuthBindingFailure('mercadopago',binding.reason); return panel(binding.reason==='session_missing'||binding.reason==='role_revoked'?'mp_error=session':'mp_error=state'); }
  const key=mercadoPagoOAuthRuntime().TOKEN_ENCRYPTION_KEY;
  if (!mercadoPagoConnectConfigured()||!key) return panel('mp_error=not_configured');
  try {
    const tokens=await exchangeMercadoPagoCode(code,mercadoPagoRedirectUri(request.url));
    const [access,refresh]=await Promise.all([encryptToken(tokens.accessToken,key),encryptToken(tokens.refreshToken,key)]);
    await saveMercadoPagoConnection({userId:binding.user.id,mpUserId:tokens.userId,access,refresh,scopes:tokens.scope,liveMode:tokens.liveMode,expiresAt:tokens.expiresAt});
  } catch (error) {
    // Solo la categoría del error: nunca el código, el token ni la respuesta de Mercado Pago.
    console.error(JSON.stringify({level:'error',route:'integrations/mercadopago/callback',code:error instanceof MercadoPagoError?error.code:'unknown',status:error instanceof MercadoPagoError?error.status:null}));
    return panel('mp_error=connection');
  }
  // Primera lectura con tope de tiempo; si no llega, la hace el botón o la tarea diaria.
  await refreshMercadoPagoSummary(binding.user.id,{deadline:Date.now()+20_000}).catch(()=>null);
  return panel('mp=connected');
}
