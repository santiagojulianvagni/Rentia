import { NextResponse } from 'next/server';
import { getRentiaUser } from '../../../../../lib/session';
import { canEditArea } from '../../../../../server/team-permissions';
import { startOAuthBinding } from '../../../../../lib/oauth-binding';
import { mercadoPagoAuthorizeUrl, mercadoPagoConnectConfigured, mercadoPagoRedirectUri } from '../../../../../lib/mercadopago-oauth';

// Conectar el Mercado Pago de la tienda (solo lectura). El estado queda atado a este navegador y a
// esta sesión (cookie), igual que TikTok y Google Ads: la vuelta solo se acepta acá.
export async function GET(request:Request) {
  const panel=(query:string)=>NextResponse.redirect(new URL(`/panel?section=mercado-pago&${query}`,request.url));
  const user=await getRentiaUser();
  if (!user) return NextResponse.redirect(new URL('/ingresar',request.url));
  if (!await canEditArea(user,'configuracion')) return panel('mp_error=forbidden');
  if (!mercadoPagoConnectConfigured()) return panel('mp_error=not_configured');
  const binding=await startOAuthBinding(user,'mercadopago');
  if (!binding) return panel('mp_error=not_configured');
  const response=NextResponse.redirect(mercadoPagoAuthorizeUrl(binding.state,mercadoPagoRedirectUri(request.url)));
  response.headers.set('cache-control','no-store');
  response.headers.set('referrer-policy','no-referrer');
  response.headers.append('set-cookie',binding.cookie);
  return response;
}
