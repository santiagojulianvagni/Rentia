import { NextResponse } from 'next/server';
import { consumeOAuthState, getIntegrationUser, getPreviousIntegrationUser } from '../../../../../db/database';
import { encryptToken } from '../../../../../lib/token-crypto';
import { ensureShopifyWebhooks, exchangeShopifyCode, saveShopifyConnection, shopifyRuntime, shopifyShopName, shopifyWebhookUrl } from '../../../../../lib/shopify';
import { normalizeShopDomain, serializeToken, verifyShopifyQuery } from '../../../../../lib/shopify-core';
import { readShopifyStateCookie, shopifyStateCookie } from '../../../../../lib/shopify-oauth';
import { holdTiendanubeInstall, installCookie } from '../../../../../lib/tiendanube-install';
import { createDirectAccount, ownerClerkUser, signInTicket, ticketRedirect } from '../../../../../lib/shopify-direct';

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
    // Si la tienda ya estuvo en Rentia y se desinstaló, al reinstalar vuelve a su misma cuenta.
    const previous=owner||await getPreviousIntegrationUser('shopify',shop);
    if (previous) {
      const owner=previous;
      // La tienda ya tiene cuenta en Rentia: se renueva el permiso y se entra directo a esa cuenta
      // (el permiso de Shopify prueba que quien abre Rentia administra la tienda).
      await saveShopifyConnection(owner.user_id,shop,exchanged.token,exchanged.scopes);
      try { await ensureShopifyWebhooks(owner.user_id,shop,exchanged.token.access,shopifyWebhookUrl(request.url)); } catch { /* se reintenta al actualizar */ }
      const clerkUserId=await ownerClerkUser(owner.user_id).catch(()=>null);
      const ticket=clerkUserId?await signInTicket(clerkUserId).catch(()=>null):null;
      if (ticket) return clearState(ticketRedirect(request.url,ticket,'/panel'));
      return clearState(NextResponse.redirect(new URL('/ingresar?shopify=conectada',request.url)));
    }
    // Tienda nueva: se crea la cuenta con el mail del dueño de la tienda y se entra directo.
    const direct=await createDirectAccount(shop,exchanged.token.access).catch(error=>{
      console.error(JSON.stringify({level:'error',route:'shopify/callback',message:'direct_account_failed',detail:error instanceof Error?error.message:String(error)}));
      return null;
    });
    if (direct?.created) {
      const {storeUserId,clerkUserId}=direct.account;
      await saveShopifyConnection(storeUserId,shop,exchanged.token,exchanged.scopes);
      let automatic=true;
      try { await ensureShopifyWebhooks(storeUserId,shop,exchanged.token.access,shopifyWebhookUrl(request.url)); } catch { automatic=false; }
      const ticket=await signInTicket(clerkUserId).catch(()=>null);
      const next=`/panel?section=integraciones&connected=shopify${automatic?'':'&automation=pending'}`;
      if (ticket) return clearState(ticketRedirect(request.url,ticket,next));
      return clearState(NextResponse.redirect(new URL('/ingresar?shopify=conectada',request.url)));
    }
    // Sin ingreso directo (el mail ya tiene cuenta o Shopify no lo informó): la instalación queda
    // en espera una hora hasta que la persona ingresa o se registra.
    if (!config.TOKEN_ENCRYPTION_KEY) return panel('missing_credentials');
    const sealed=await encryptToken(serializeToken(exchanged.token),config.TOKEN_ENCRYPTION_KEY);
    const hold=await holdTiendanubeInstall({storeId:shop,storeName:await shopifyShopName(shop,exchanged.token.access),encryptedToken:sealed.encryptedToken,iv:sealed.iv,scopes:exchanged.scopes},Date.now(),'shopify');
    // Si el mail ya tiene cuenta, lo lleva a ingresar; si no, a registrarse.
    const redirect=clearState(NextResponse.redirect(new URL(direct&&!direct.created&&direct.reason==='email_in_use'?'/ingresar?origen=shopify':'/registro?origen=shopify',request.url)));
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
