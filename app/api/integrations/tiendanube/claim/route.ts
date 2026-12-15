import { NextResponse } from 'next/server';
import { getPendingInstall, takePendingInstall } from '../../../../../db/database';
import { env } from '../../../../../lib/env';
import { ensureTiendanubeWebhooks, tiendanubeWebhookUrl } from '../../../../../lib/tiendanube';
import { ensureShopifyWebhooks, shopifyWebhookUrl } from '../../../../../lib/shopify';
import { parseToken } from '../../../../../lib/shopify-core';
import { claimTiendanubeInstall, hashInstallToken, installCookie, readInstallCookie } from '../../../../../lib/tiendanube-install';
import { route } from '../../../../../server/http/route';

// GET: si este navegador tiene una instalación de Tiendanube en espera, el nombre de la tienda
// (para completar el registro). No requiere sesión: solo responde a quien tiene la cookie.
export async function GET(request:Request) {
  const token=readInstallCookie(request);
  const pending=token?await getPendingInstall(hashInstallToken(token)):null;
  return NextResponse.json(pending?{pending:true,storeName:pending.store_name,provider:pending.provider}:{pending:false},{headers:{'cache-control':'no-store'}});
}

// DELETE: la persona dijo que esa tienda no va a su cuenta ("Ahora no"): se descarta la espera.
export const DELETE=route({access:'member',origin:'same'},async({request})=>{
  const token=readInstallCookie(request);
  if (token) await takePendingInstall(hashInstallToken(token));
  const response=NextResponse.json({discarded:Boolean(token)},{headers:{'cache-control':'no-store'}});
  response.headers.append('set-cookie',installCookie('',0));
  return response;
});

// POST: conecta la tienda en espera a la cuenta de Rentia con la que se ingresó. Solo se llama
// cuando la persona vio el nombre de la tienda y tocó "Conectar esta tienda" (onboarding o panel).
export const POST=route({access:'manager',origin:'same'},async({user,request})=>{
  const runtime=env as unknown as {TOKEN_ENCRYPTION_KEY?:string};
  const result=await claimTiendanubeInstall(user.id,readInstallCookie(request),{encryptionKey:runtime.TOKEN_ENCRYPTION_KEY,registerWebhooks:(userId,storeId,accessToken,provider)=>provider==='shopify'?ensureShopifyWebhooks(userId,storeId,parseToken(accessToken).access,shopifyWebhookUrl(request.url)):ensureTiendanubeWebhooks(userId,storeId,accessToken,tiendanubeWebhookUrl(request.url))});
  const response=NextResponse.json(result,{headers:{'cache-control':'no-store'}});
  // La espera se usa una sola vez: se borra la cookie salga como salga.
  if (readInstallCookie(request)) response.headers.append('set-cookie',installCookie('',0));
  return response;
});
