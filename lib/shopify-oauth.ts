// Cookie con el código de un solo uso que acompaña el pedido de permiso a Shopify: la vuelta
// solo se acepta en el mismo navegador que lo empezó.
export const SHOPIFY_STATE_COOKIE='__Host-rentia_sh_state';
export const SHOPIFY_STATE_SECONDS=10*60;

export function shopifyStateCookie(value:string,maxAge=SHOPIFY_STATE_SECONDS) {
  return `${SHOPIFY_STATE_COOKIE}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`;
}

export function readShopifyStateCookie(request:Request) {
  for (const part of (request.headers.get('cookie')||'').split(';')) {
    const [name,...rest]=part.trim().split('=');
    if (name===SHOPIFY_STATE_COOKIE) { const value=rest.join('='); return /^[a-f0-9]{32}$/.test(value)?value:null; }
  }
  return null;
}
