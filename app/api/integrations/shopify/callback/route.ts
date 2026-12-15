import { NextResponse } from 'next/server';
import { consumeOAuthState, getAccount, getIntegrationUser, getPreviousIntegrationUser } from '../../../../../db/database';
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

  // Sin ingreso directo: la instalación queda en espera una hora en este navegador, hasta que la
  // persona ingresa (o se registra) y confirma que esa tienda va a su cuenta.
  const holdInstall=async(destination:string)=>{
    if (!config.TOKEN_ENCRYPTION_KEY) return clearState(panel('missing_credentials'));
    const sealed=await encryptToken(serializeToken(exchanged.token),config.TOKEN_ENCRYPTION_KEY);
    const hold=await holdTiendanubeInstall({storeId:shop,storeName:await shopifyShopName(shop,exchanged.token.access),encryptedToken:sealed.encryptedToken,iv:sealed.iv,scopes:exchanged.scopes},Date.now(),'shopify');
    const redirect=clearState(NextResponse.redirect(new URL(destination,request.url)));
    redirect.headers.append('set-cookie',installCookie(hold));
    return redirect;
  };
  // Ingreso directo a la cuenta de la tienda, solo en este navegador (el pase va en una cookie, no en
  // la dirección). Si este navegador tiene abierta otra cuenta, /ingresar/shopify pregunta antes de cambiar.
  const enter=async(storeUserId:string,clerkUserId:string|null,next:string)=>{
    const ticket=clerkUserId&&config.TOKEN_ENCRYPTION_KEY?await signInTicket(clerkUserId).catch(()=>null):null;
    const account=ticket?(await getAccount(storeUserId).catch(()=>null))?.store_name||'':'';
    const redirect=ticket&&clerkUserId?await ticketRedirect(request.url,{ticket,next,clerkUserId,account,shop},config.TOKEN_ENCRYPTION_KEY):null;
    return clearState(redirect||NextResponse.redirect(new URL('/ingresar?shopify=conectada',request.url)));
  };

  if (!userId) {
    if (owner) {
      // La tienda está conectada a una cuenta de Rentia (por ejemplo, al abrir Rentia desde el
      // administrador de Shopify): se renueva el permiso y se entra a esa cuenta.
      await saveShopifyConnection(owner.user_id,shop,exchanged.token,exchanged.scopes);
      try { await ensureShopifyWebhooks(owner.user_id,shop,exchanged.token.access,shopifyWebhookUrl(request.url)); } catch { /* se reintenta al actualizar */ }
      return enter(owner.user_id,await ownerClerkUser(owner.user_id).catch(()=>null),'/panel');
    }
    // La tienda estuvo en una cuenta de Rentia y se desconectó (desde el panel o al desinstalar): no se
    // vuelve a conectar sola ni se entra solo a esa cuenta con el permiso de Shopify. Queda en espera:
    // la persona ingresa con su cuenta de Rentia y confirma la tienda.
    if (await getPreviousIntegrationUser('shopify',shop)) return holdInstall('/ingresar?origen=shopify');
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
      return enter(storeUserId,clerkUserId,`/panel?section=integraciones&connected=shopify${automatic?'':'&automation=pending'}`);
    }
    // El mail ya tiene cuenta (lo lleva a ingresar) o Shopify no lo informó (a registrarse).
    return holdInstall(direct&&!direct.created&&direct.reason==='email_in_use'?'/ingresar?origen=shopify':'/registro?origen=shopify');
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
