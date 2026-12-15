import { decryptToken, encryptToken } from './token-crypto';

// Cookie con el código de un solo uso que acompaña el pedido de permiso a Shopify: la vuelta
// solo se acepta en el mismo navegador que lo empezó.
export const SHOPIFY_STATE_COOKIE='__Host-rentia_sh_state';
export const SHOPIFY_STATE_SECONDS=10*60;

export function shopifyStateCookie(value:string,maxAge=SHOPIFY_STATE_SECONDS) {
  return `${SHOPIFY_STATE_COOKIE}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`;
}

function readCookie(request:Request,name:string) {
  for (const part of (request.headers.get('cookie')||'').split(';')) {
    const [cookie,...rest]=part.trim().split('=');
    if (cookie===name) return rest.join('=');
  }
  return null;
}

export function readShopifyStateCookie(request:Request) {
  const value=readCookie(request,SHOPIFY_STATE_COOKIE);
  return value&&/^[a-f0-9]{32}$/.test(value)?value:null;
}

// Ingreso directo desde Shopify: el pase de un solo uso de Clerk no viaja en la dirección (cualquiera
// podría mandar ese link a otra persona y meterla en su cuenta). Va cifrado en una cookie HttpOnly que
// la vuelta de Shopify deja solo en el navegador que empezó el pedido de permiso (el que tenía la
// cookie del estado). La página /ingresar/shopify la pide una vez con POST y se borra.
export const SHOPIFY_SIGNIN_COOKIE='__Host-rentia_sh_signin';
export const SHOPIFY_SIGNIN_SECONDS=5*60;
export type ShopifySignIn={ticket:string;next:string;clerkUserId:string;account:string;shop:string;expiresAt:number};

export const safeShopifyNext=(value:unknown)=>typeof value==='string'&&/^\/panel(\?|$)/.test(value)&&value.length<=200?value:'/panel';

export async function shopifySignInCookie(pass:Omit<ShopifySignIn,'expiresAt'>,key:string,now=Date.now()) {
  const sealed=await encryptToken(JSON.stringify({...pass,next:safeShopifyNext(pass.next),expiresAt:now+SHOPIFY_SIGNIN_SECONDS*1000}),key);
  return `${SHOPIFY_SIGNIN_COOKIE}=${sealed.iv}.${sealed.encryptedToken}; Path=/; Max-Age=${SHOPIFY_SIGNIN_SECONDS}; HttpOnly; Secure; SameSite=Lax`;
}
export const clearShopifySignInCookie=()=>`${SHOPIFY_SIGNIN_COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`;

export async function readShopifySignIn(request:Request,key:string|undefined,now=Date.now()):Promise<ShopifySignIn|null> {
  const value=readCookie(request,SHOPIFY_SIGNIN_COOKIE);
  if (!value||!key||value.length>4096) return null;
  try {
    const [iv,encrypted,...rest]=value.split('.');
    if (!iv||!encrypted||rest.length) return null;
    const pass=JSON.parse(await decryptToken(encrypted,iv,key)) as Partial<ShopifySignIn>;
    if (typeof pass.ticket!=='string'||!pass.ticket||typeof pass.clerkUserId!=='string'||!pass.clerkUserId||!Number.isFinite(pass.expiresAt)||pass.expiresAt!<=now) return null;
    return {ticket:pass.ticket,next:safeShopifyNext(pass.next),clerkUserId:pass.clerkUserId,account:typeof pass.account==='string'?pass.account.slice(0,120):'',shop:typeof pass.shop==='string'?pass.shop.slice(0,120):'',expiresAt:pass.expiresAt!};
  } catch { return null; }
}
