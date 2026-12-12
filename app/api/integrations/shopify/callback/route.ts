import { NextResponse } from 'next/server';
import { consumeOAuthState, getIntegrationUser } from '../../../../../db/database';
import { encryptToken } from '../../../../../lib/token-crypto';
import { ensureShopifyWebhooks, exchangeShopifyCode, saveShopifyConnection, shopifyRuntime, shopifyShopName, shopifyWebhookUrl } from '../../../../../lib/shopify';
import { normalizeShopDomain, serializeToken, verifyShopifyQuery } from '../../../../../lib/shopify-core';
import { readShopifyStateCookie, shopifyStateCookie } from '../../../../../lib/shopify-oauth';
import { holdTiendanubeInstall, installCookie } from '../../../../../lib/tiendanube-install';

// Vuelta de Shopify con el permiso. Se controla la firma, que sea el mismo navegador que empezó
// y la tienda; después se guarda el token cifrado y se activan los avisos de ventas.
export async function GET(request:Request) {
  const url=new URL(request.url);
  const config=shopifyRuntime();
  const shop=normalizeShopDomain(url.searchParams.get('shop'));
  const state=url.searchParams.get('state')||'';
  const code=url.searchParams.get('code');
  const panel=(error:string)=>NextResponse.redirect(new URL(`/panel?section=integraciones&error=${error}`,request.url));
  if (!verifyShopifyQuery(url.searchParams,config.SHOPIFY_CLIENT_SECRET)||!shop||!code) return panel('invalid_oauth');
  if (!state||readShopifyStateCookie(request)!==state) return panel('invalid_oauth');
  const userId=await consumeOAuthState(state,'shopify');
  const exchanged=await exchangeShopifyCode(shop,code);
  if (!exchanged) return panel('token_exchange');
  const owner=await getIntegrationUser('shopify',shop);
  const clearState=(response:NextResponse)=>{response.headers.append('set-cookie',shopifyStateCookie('',0));return response;};

  if (!userId) {
    if (owner) {
      // La tienda ya tiene cuenta en Rentia: se renueva el permiso y se la manda a ingresar.
      await saveShopifyConnection(owner.user_id,shop,exchanged.token,exchanged.scopes);
      try { await ensureShopifyWebhooks(owner.user_id,shop,exchanged.token.access,shopifyWebhookUrl(request.url)); } catch { /* se reintenta al actualizar */ }
      return clearState(NextResponse.redirect(new URL('/ingresar?shopify=conectada',request.url)));
    }
    // Instalación desde la tienda de apps sin cuenta: queda en espera una hora hasta que se registra.
    if (!config.TOKEN_ENCRYPTION_KEY) return panel('missing_credentials');
    const sealed=await encryptToken(serializeToken(exchanged.token),config.TOKEN_ENCRYPTION_KEY);
    const hold=await holdTiendanubeInstall({storeId:shop,storeName:await shopifyShopName(shop,exchanged.token.access),encryptedToken:sealed.encryptedToken,iv:sealed.iv,scopes:exchanged.scopes},Date.now(),'shopify');
    const redirect=clearState(NextResponse.redirect(new URL('/registro?origen=shopify',request.url)));
    redirect.headers.append('set-cookie',installCookie(hold));
    return redirect;
  }

  if (owner&&owner.user_id!==userId) return clearState(panel('store_already_connected'));
  await saveShopifyConnection(userId,shop,exchanged.token,exchanged.scopes);
  let automatic=true;
  try { await ensureShopifyWebhooks(userId,shop,exchanged.token.access,shopifyWebhookUrl(request.url)); }
  catch { automatic=false; }
  const destination=new URL('/panel?section=integraciones&connected=shopify',request.url);
  if (!automatic) destination.searchParams.set('automation','pending');
  return clearState(NextResponse.redirect(destination));
}
