import { NextResponse } from 'next/server';
import { googleAdsAuthorizeUrl, googleAdsOpenFor } from '../../../../../lib/google-ads';
import { getRentiaUser } from '../../../../../lib/session';
import { canEditArea } from '../../../../../server/team-permissions';
import { startOAuthBinding } from '../../../../../lib/oauth-binding';

export async function GET(request:Request) {
  const user=await getRentiaUser();
  if (!user) return NextResponse.redirect(new URL('/ingresar',request.url));
  if (!await canEditArea(user,'configuracion')) return NextResponse.redirect(new URL('/panel?section=integraciones&error=forbidden',request.url));
  if (!googleAdsOpenFor(user.email)) return NextResponse.redirect(new URL('/panel?section=integraciones&error=google_ads_not_configured',request.url));
  // El estado queda atado a este navegador y a esta sesión (cookie): la vuelta solo se acepta acá.
  const binding=await startOAuthBinding(user,'google_ads');
  if (!binding) return NextResponse.redirect(new URL('/panel?section=integraciones&error=google_ads_credentials',request.url));
  const response=NextResponse.redirect(googleAdsAuthorizeUrl(binding.state,request.url));
  response.headers.set('cache-control','no-store');
  response.headers.append('set-cookie',binding.cookie);
  return response;
}
