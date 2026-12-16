import { env } from '../../../../../lib/env';
import { NextResponse } from 'next/server';
import { getRentiaUser } from '../../../../../lib/session';
import { canEditArea } from '../../../../../server/team-permissions';
import { startOAuthBinding } from '../../../../../lib/oauth-binding';

export async function GET(request:Request) {
  const user = await getRentiaUser();
  if (!user) return NextResponse.redirect(new URL('/ingresar',request.url));
  if (!await canEditArea(user,'configuracion')) return NextResponse.redirect(new URL('/panel?section=integraciones&error=forbidden',request.url));
  const runtime = env as unknown as {TIENDANUBE_CLIENT_ID?:string};
  if (!runtime.TIENDANUBE_CLIENT_ID) return NextResponse.redirect(new URL('/panel?setup=tiendanube',request.url));
  // El estado queda atado a este navegador y a esta sesión (cookie): la vuelta solo se acepta acá.
  const binding = await startOAuthBinding(user,'tiendanube');
  if (!binding) return NextResponse.redirect(new URL('/panel?section=integraciones&error=missing_credentials',request.url));
  const authorize = new URL('https://www.tiendanube.com/apps/'+runtime.TIENDANUBE_CLIENT_ID+'/authorize');
  authorize.searchParams.set('state',binding.state);
  const response = NextResponse.redirect(authorize);
  response.headers.set('cache-control','no-store');
  response.headers.append('set-cookie',binding.cookie);
  return response;
}
