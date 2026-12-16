import { NextResponse } from 'next/server';
import { metaRedirectUri, metaRuntime } from '../../../../../lib/meta';
import { getRentiaUser } from '../../../../../lib/session';
import { canEditArea } from '../../../../../server/team-permissions';
import { startOAuthBinding } from '../../../../../lib/oauth-binding';

export async function GET(request:Request) {
  const user=await getRentiaUser();
  if (!user) return NextResponse.redirect(new URL('/ingresar',request.url));
  if (!await canEditArea(user,'configuracion')) return NextResponse.redirect(new URL('/panel?section=integraciones&error=forbidden',request.url));
  const runtime=metaRuntime();
  if (!runtime.META_APP_ID||!runtime.META_APP_SECRET) return NextResponse.redirect(new URL('/panel?section=integraciones&setup=meta',request.url));
  // El estado queda atado a este navegador y a esta sesión (cookie): la vuelta solo se acepta acá.
  const binding=await startOAuthBinding(user,'meta');
  if (!binding) return NextResponse.redirect(new URL('/panel?section=integraciones&error=meta_credentials',request.url));
  const authorize=new URL(`https://www.facebook.com/${runtime.version}/dialog/oauth`);
  authorize.searchParams.set('client_id',runtime.META_APP_ID);
  authorize.searchParams.set('redirect_uri',metaRedirectUri(request.url));
  authorize.searchParams.set('state',binding.state);
  authorize.searchParams.set('scope','ads_read,business_management');
  authorize.searchParams.set('response_type','code');
  if (runtime.META_LOGIN_CONFIG_ID) {
    authorize.searchParams.set('config_id',runtime.META_LOGIN_CONFIG_ID);
    authorize.searchParams.set('override_default_response_type','true');
  }
  const response=NextResponse.redirect(authorize);
  response.headers.set('cache-control','no-store');
  response.headers.append('set-cookie',binding.cookie);
  return response;
}
