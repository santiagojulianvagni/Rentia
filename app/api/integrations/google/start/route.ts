import { NextResponse } from 'next/server';
import { createOAuthState } from '../../../../../db/database';
import { googleAdsAuthorizeUrl, googleAdsOpenFor } from '../../../../../lib/google-ads';
import { canManageRentia, getRentiaUser } from '../../../../../lib/session';

export async function GET(request:Request) {
  const user=await getRentiaUser();
  if (!user) return NextResponse.redirect(new URL('/ingresar',request.url));
  if (!canManageRentia(user)) return NextResponse.redirect(new URL('/panel?section=integraciones&error=forbidden',request.url));
  if (!googleAdsOpenFor(user.email)) return NextResponse.redirect(new URL('/panel?section=integraciones&error=google_ads_not_configured',request.url));
  const state=crypto.randomUUID().replaceAll('-','');
  await createOAuthState(user.id,'google_ads',state);
  return NextResponse.redirect(googleAdsAuthorizeUrl(state,request.url));
}
