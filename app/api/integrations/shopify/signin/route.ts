import { NextResponse } from 'next/server';
import { shopifyRuntime } from '../../../../../lib/shopify';
import { clearShopifySignInCookie, readShopifySignIn } from '../../../../../lib/shopify-oauth';

// Entrega una sola vez el pase de ingreso directo que dejó la vuelta de Shopify en la cookie de este
// navegador. Solo lo pide la página /ingresar/shopify del mismo sitio; la cookie se borra al leerla.
export async function POST(request:Request) {
  const headers={'cache-control':'no-store','referrer-policy':'no-referrer'};
  if (request.headers.get('origin')!==new URL(request.url).origin) return NextResponse.json({error:'invalid_origin'},{status:403,headers});
  const pass=await readShopifySignIn(request,shopifyRuntime().TOKEN_ENCRYPTION_KEY);
  const response=NextResponse.json(pass?{pass:{ticket:pass.ticket,next:pass.next,clerkUserId:pass.clerkUserId,account:pass.account,shop:pass.shop}}:{pass:null},{status:pass?200:404,headers});
  response.headers.append('set-cookie',clearShopifySignInCookie());
  return response;
}
