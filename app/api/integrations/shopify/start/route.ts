import { NextResponse } from 'next/server';
import { createOAuthState, getIntegrationCredentials, getIntegrationUser } from '../../../../../db/database';
import { getRentiaUser } from '../../../../../lib/session';
import { canEditArea } from '../../../../../server/team-permissions';
import { shopifyAuthorizeUrl, shopifyConfigured, shopifyInstallUrl, shopifyPermitWorks, shopifyRuntime, shopifyScopes } from '../../../../../lib/shopify';
import { hasShopifyScopes, normalizeShopDomain, verifyShopifyQuery } from '../../../../../lib/shopify-core';
import { shopifyStateCookie } from '../../../../../lib/shopify-oauth';

// Empieza la conexión con Shopify. Solo llega desde Shopify, firmado (?shop=…&hmac=…): al instalar
// Rentia desde la tienda de apps o al abrirla desde el administrador, quizá sin cuenta en Rentia.
export async function GET(request:Request) {
  const url=new URL(request.url);
  const panel=(error:string)=>NextResponse.redirect(new URL(`/panel?section=integraciones&error=${error}`,request.url));
  if (!shopifyConfigured()) return panel('shopify_not_configured');
  // La instalación arranca siempre en Shopify (lo exige la Shopify App Store): sin la firma de
  // Shopify no se acepta una dirección escrita a mano y se manda a la tienda de apps.
  if (!url.searchParams.has('hmac')) return NextResponse.redirect(shopifyInstallUrl());
  if (!verifyShopifyQuery(url.searchParams,shopifyRuntime().SHOPIFY_CLIENT_SECRET)) return NextResponse.json({error:'invalid_signature'},{status:401});
  const shop=normalizeShopDomain(url.searchParams.get('shop'));
  if (!shop) return NextResponse.json({error:'invalid_shop'},{status:400});
  const user=await getRentiaUser();
  // Abrir Rentia desde Shopify con la tienda ya conectada: si ya hay sesión en esa cuenta, directo
  // al panel; si no, se pasa por el permiso de Shopify (sin pantalla, ya está aprobado) y la vuelta
  // abre la cuenta de la tienda.
  const connected=await getIntegrationUser('shopify',shop);
  // Si a la tienda le falta un permiso que Rentia pide ahora (por ejemplo, todo el historial de
  // pedidos), se vuelve a pasar por Shopify para sumarlo; si no, directo al panel.
  const sameOwner=Boolean(connected&&user?.id===connected.user_id);
  // Quien no administra la cuenta (por ejemplo, un integrante con permiso de consulta) va directo a
  // su panel: no puede renovar el permiso y la vuelta no debe abrir otra sesión.
  // Y si recién se desinstaló y se volvió a instalar, el permiso guardado ya no sirve aunque todavía
  // no haya llegado el aviso: también se pide de nuevo.
  if (sameOwner&&(!await canEditArea(user!,'configuracion')||(hasShopifyScopes((await getIntegrationCredentials(user!.id,'shopify',shop))?.scopes,shopifyScopes())&&await shopifyPermitWorks(user!.id,shop)!==false))) return NextResponse.redirect(new URL('/panel',request.url));
  const state=crypto.randomUUID().replaceAll('-','');
  if (user&&await canEditArea(user,'configuracion')&&(!connected||sameOwner)) await createOAuthState(user.id,'shopify',state);
  const response=NextResponse.redirect(shopifyAuthorizeUrl(shop,state,request.url));
  response.headers.append('set-cookie',shopifyStateCookie(state));
  return response;
}
