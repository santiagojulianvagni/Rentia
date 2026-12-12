import { NextResponse } from 'next/server';
import { createOAuthState, getIntegrationUser } from '../../../../../db/database';
import { canManageRentia, getRentiaUser } from '../../../../../lib/session';
import { shopifyAuthorizeUrl, shopifyConfigured, shopifyRuntime } from '../../../../../lib/shopify';
import { normalizeShopDomain, verifyShopifyQuery } from '../../../../../lib/shopify-core';
import { shopifyStateCookie } from '../../../../../lib/shopify-oauth';

// Empieza la conexión con Shopify. Llega de dos lugares:
// - el panel, con la tienda que escribió la persona (?shop=mitienda);
// - Shopify, cuando instalan Rentia desde su tienda de apps (?shop=…&hmac=…), quizá sin cuenta en Rentia.
export async function GET(request:Request) {
  const url=new URL(request.url);
  const panel=(error:string)=>NextResponse.redirect(new URL(`/panel?section=integraciones&error=${error}`,request.url));
  if (!shopifyConfigured()) return panel('shopify_not_configured');
  const shop=normalizeShopDomain(url.searchParams.get('shop'));
  const fromShopify=url.searchParams.has('hmac');
  if (fromShopify&&!verifyShopifyQuery(url.searchParams,shopifyRuntime().SHOPIFY_CLIENT_SECRET)) return NextResponse.json({error:'invalid_signature'},{status:401});
  if (!shop) return fromShopify?NextResponse.json({error:'invalid_shop'},{status:400}):panel('shopify_invalid_shop');
  const user=await getRentiaUser();
  if (!fromShopify) {
    if (!user) return NextResponse.redirect(new URL('/ingresar',request.url));
    if (!canManageRentia(user)) return panel('forbidden');
  } else if (await getIntegrationUser('shopify',shop)) {
    // La tienda ya está conectada: abrir Rentia desde Shopify lleva directo al panel.
    return NextResponse.redirect(new URL('/panel',request.url));
  }
  const state=crypto.randomUUID().replaceAll('-','');
  if (user&&canManageRentia(user)) await createOAuthState(user.id,'shopify',state);
  const response=NextResponse.redirect(shopifyAuthorizeUrl(shop,state,request.url));
  response.headers.append('set-cookie',shopifyStateCookie(state));
  return response;
}
