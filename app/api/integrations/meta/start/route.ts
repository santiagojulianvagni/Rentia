import { NextResponse } from 'next/server';
import { metaRedirectUri, metaRuntime } from '../../../../../lib/meta';
import { getRentiaUser } from '../../../../../lib/session';
import { canEditArea } from '../../../../../server/team-permissions';
import { OAUTH_BINDING_SECONDS, startOAuthBinding } from '../../../../../lib/oauth-binding';
import { META_CONTROL_SCOPE } from '../../../../../lib/ad-control';
import { META_LAUNCH_SCOPES } from '../../../../../lib/ad-launch';
import { adControlAllowed } from '../../../../../server/ad-control';

const metaControlCookie=(kind:string)=>`__Host-rentia_meta_control=${kind}; Path=/; Max-Age=${kind?OAUTH_BINDING_SECONDS:0}; HttpOnly; Secure; SameSite=Lax`;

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
  // Para pausar campañas hace falta un permiso más, y para crear anuncios, tres. Solo se piden si la persona tocó «Dar permiso».
  const asked=new URL(request.url).searchParams.get('control')||'',control=['1','launch'].includes(asked)&&adControlAllowed(user);
  authorize.searchParams.set('scope',['ads_read','business_management',...(!control?[]:asked==='launch'?META_LAUNCH_SCOPES:[META_CONTROL_SCOPE])].join(','));
  // Si antes lo rechazó, Meta no lo vuelve a preguntar salvo que se lo pidamos.
  if (control) authorize.searchParams.set('auth_type','rerequest');
  authorize.searchParams.set('response_type','code');
  // La configuración guardada en Meta fija sus propios permisos (los de lectura).
  if (runtime.META_LOGIN_CONFIG_ID&&!control) {
    authorize.searchParams.set('config_id',runtime.META_LOGIN_CONFIG_ID);
    authorize.searchParams.set('override_default_response_type','true');
  }
  const response=NextResponse.redirect(authorize);
  response.headers.set('cache-control','no-store');
  response.headers.append('set-cookie',binding.cookie);
  response.headers.append('set-cookie',metaControlCookie(control?asked:''));
  return response;
}
