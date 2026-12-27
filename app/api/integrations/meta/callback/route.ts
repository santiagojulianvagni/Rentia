import { NextResponse } from 'next/server';
import { saveIntegration, upsertMetaAdAccounts } from '../../../../../db/database';
import { fetchMetaAdAccounts, fetchMetaScopes, metaRedirectUri, metaRuntime, syncMetaAds } from '../../../../../lib/meta';
import { META_CONTROL_SCOPE } from '../../../../../lib/ad-control';
import { META_LAUNCH_SCOPES } from '../../../../../lib/ad-launch';
import { encryptToken } from '../../../../../lib/token-crypto';
import { clearOAuthBindingCookie, logOAuthBindingFailure, oauthBindingError, verifyOAuthBinding } from '../../../../../lib/oauth-binding';

type TokenResponse={access_token?:string;token_type?:string;expires_in?:number;error?:{message?:string}};
type ProfileResponse={id?:string;name?:string;error?:{message?:string}};

async function exchange(url:URL) {
  const response=await fetch(url,{headers:{accept:'application/json'}});
  const body=await response.json().catch(()=>({})) as TokenResponse;
  if (!response.ok||!body.access_token) throw new Error(body.error?.message||'Meta no entregó un token de acceso');
  return body.access_token;
}


// La cookie que ata el pedido a este navegador se usa una sola vez: se borra salga como salga.
export async function GET(request:Request) {
  const response=await handle(request);
  response.headers.set('cache-control','no-store');
  response.headers.append('set-cookie',clearOAuthBindingCookie('meta'));
  response.headers.append('set-cookie','__Host-rentia_meta_control=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax');
  return response;
}

async function handle(request:Request) {
  const url=new URL(request.url);
  const code=url.searchParams.get('code');
  const state=url.searchParams.get('state');
  const denied=url.searchParams.get('error');
  if (denied) return NextResponse.redirect(new URL('/panel?section=integraciones&error=meta_denied',request.url));
  if (!code||!state) return NextResponse.redirect(new URL('/panel?section=integraciones&error=meta_oauth',request.url));
  // Solo en el navegador que empezó la conexión, con la misma sesión y permiso para administrar.
  const binding=await verifyOAuthBinding(request,'meta',state);
  if (!binding.ok) { logOAuthBindingFailure('meta',binding.reason); return NextResponse.redirect(new URL(`/panel?section=integraciones&error=${oauthBindingError('meta',binding.reason)}`,request.url)); }
  const userId=binding.user.id;
  const runtime=metaRuntime();
  if (!runtime.META_APP_ID||!runtime.META_APP_SECRET||!runtime.TOKEN_ENCRYPTION_KEY) return NextResponse.redirect(new URL('/panel?section=integraciones&error=meta_credentials',request.url));
  try {
    const tokenUrl=new URL(`https://graph.facebook.com/${runtime.version}/oauth/access_token`);
    tokenUrl.searchParams.set('client_id',runtime.META_APP_ID);
    tokenUrl.searchParams.set('client_secret',runtime.META_APP_SECRET);
    tokenUrl.searchParams.set('redirect_uri',metaRedirectUri(request.url));
    tokenUrl.searchParams.set('code',code);
    const shortToken=await exchange(tokenUrl);
    const longUrl=new URL(`https://graph.facebook.com/${runtime.version}/oauth/access_token`);
    longUrl.searchParams.set('grant_type','fb_exchange_token');
    longUrl.searchParams.set('client_id',runtime.META_APP_ID);
    longUrl.searchParams.set('client_secret',runtime.META_APP_SECRET);
    longUrl.searchParams.set('fb_exchange_token',shortToken);
    const accessToken=await exchange(longUrl).catch(()=>shortToken);
    const profileUrl=new URL(`https://graph.facebook.com/${runtime.version}/me`);
    profileUrl.searchParams.set('fields','id,name');
    profileUrl.searchParams.set('access_token',accessToken);
    const profileResponse=await fetch(profileUrl,{headers:{accept:'application/json'}});
    const profile=await profileResponse.json() as ProfileResponse;
    if (!profileResponse.ok||!profile.id) throw new Error(profile.error?.message||'No pudimos identificar la cuenta de Meta');
    const encrypted=await encryptToken(accessToken,runtime.TOKEN_ENCRYPTION_KEY);
    // Se guardan los permisos que dio de verdad. Si Meta no los informa, quedan los de lectura.
    const granted=await fetchMetaScopes(accessToken).catch(()=>[] as string[]);
    const scopes=['ads_read','business_management',...granted.filter(scope=>META_LAUNCH_SCOPES.includes(scope))].join(',');
    await saveIntegration({userId,provider:'meta',storeId:profile.id,encryptedToken:encrypted.encryptedToken,iv:encrypted.iv,scopes});
    const accounts=await fetchMetaAdAccounts(accessToken);
    await upsertMetaAdAccounts(userId,accounts);
    await syncMetaAds(userId);
    // Vino a dar el permiso para pausar campañas: vuelve a Publicidad, no a Integraciones.
    const asked=/(?:^|;\s*)__Host-rentia_meta_control=(1|launch)(?:;|$)/.exec(request.headers.get('cookie')||'')?.[1];
    if (asked==='launch') return NextResponse.redirect(new URL(`/panel?section=publicidad&meta_launch=${META_LAUNCH_SCOPES.every(scope=>granted.includes(scope))?'ready':'missing'}`,request.url));
    if (asked) return NextResponse.redirect(new URL(`/panel?section=publicidad&meta_control=${granted.includes(META_CONTROL_SCOPE)?'ready':'missing'}`,request.url));
    return NextResponse.redirect(new URL('/panel?section=integraciones&connected=meta',request.url));
  } catch (error) {
    // Meta's own message (permissions, app mode, expired code) is the only way
    // to diagnose a failed connection; it never includes the token.
    console.error(JSON.stringify({level:'error',route:'integrations/meta/callback',message:error instanceof Error?error.message:String(error)}));
    return NextResponse.redirect(new URL('/panel?section=integraciones&error=meta_sync',request.url));
  }
}
