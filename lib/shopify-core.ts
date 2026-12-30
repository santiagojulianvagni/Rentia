import { createHmac, timingSafeEqual } from 'node:crypto';
import { customerKey, landingUtm } from './order-customer';
import type { AbandonedCart } from './abandoned-carts';
import type { SyncedOrder, SyncedProduct } from '../db/database';

// Piezas de la conexión con Shopify que no hablan con la red: validar la tienda y las firmas,
// y pasar las órdenes y productos de Shopify al formato de Rentia. Se prueban sin conexión.

type UnknownRecord=Record<string,unknown>;
const record=(value:unknown):UnknownRecord=>value&&typeof value==='object'&&!Array.isArray(value)?value as UnknownRecord:{};
const list=(value:unknown):unknown[]=>Array.isArray(value)?value:[];
const text=(value:unknown)=>value===null||value===undefined?'':String(value).trim();
const number=(value:unknown)=>{const parsed=Number(value);return Number.isFinite(parsed)?parsed:0;};
const nullableNumber=(value:unknown)=>{if(value===null||value===undefined||value==='')return null;const parsed=Number(value);return Number.isFinite(parsed)?parsed:null;};
const money=(value:unknown)=>number(record(record(value).shopMoney).amount);

// Permisos de solo lectura que pide Rentia. read_all_orders (historial de más de 60 días) lo aprobó
// Shopify para la app el 2026-12-13.
export const SHOPIFY_DEFAULT_SCOPES='read_orders,read_all_orders,read_products,read_inventory';
// ¿El permiso guardado de una tienda incluye todo lo que hoy pide Rentia?
export const hasShopifyScopes=(granted:string|null|undefined,required:string)=>{const have=new Set(String(granted||'').split(',').map(x=>x.trim()).filter(Boolean));return required.split(',').map(x=>x.trim()).filter(Boolean).every(x=>have.has(x));};
export const SHOPIFY_DEFAULT_API_VERSION='2026-10';

// La tienda se identifica por su dirección de Shopify (mitienda.myshopify.com). Se acepta lo que
// la persona suele copiar: el nombre solo, la dirección o el link del administrador.
export function normalizeShopDomain(input:string|null|undefined) {
  let value=text(input).toLowerCase();
  if(!value)return null;
  const admin=value.match(/admin\.shopify\.com\/store\/([a-z0-9][a-z0-9-]*)/);
  if(admin)value=admin[1];
  value=value.replace(/^https?:\/\//,'').split(/[/?#]/)[0].replace(/:\d+$/,'');
  if(!value.includes('.'))value=`${value}.myshopify.com`;
  return /^[a-z0-9][a-z0-9-]{0,99}\.myshopify\.com$/.test(value)?value:null;
}

function sameText(left:string,right:string) {
  const a=Buffer.from(left),b=Buffer.from(right);
  return a.length===b.length&&timingSafeEqual(a,b);
}

// Firma de los parámetros con que Shopify vuelve a Rentia (instalación y permiso): todos menos
// hmac, ordenados, como "clave=valor&…", firmados con el secreto de la app.
export function verifyShopifyQuery(params:URLSearchParams,secret:string|undefined) {
  const hmac=params.get('hmac')||'';
  if(!secret||!/^[a-f0-9]{64}$/i.test(hmac))return false;
  const message=[...params.entries()].filter(([key])=>key!=='hmac'&&key!=='signature').sort(([a],[b])=>a<b?-1:a>b?1:0).map(([key,value])=>`${key}=${value}`).join('&');
  return sameText(createHmac('sha256',secret).update(message).digest('hex'),hmac.toLowerCase());
}

// Firma de los avisos (webhooks): base64 del HMAC del cuerpo tal como llegó.
export function verifyShopifyWebhook(rawBody:string,signature:string|null,secret:string|undefined) {
  if(!secret||!signature)return false;
  return sameText(createHmac('sha256',secret).update(rawBody,'utf8').digest('base64'),signature.trim());
}

// El permiso puede venir con vencimiento (refresh token) o sin él. Se guarda todo junto, cifrado.
export type ShopifyToken={access:string;refresh?:string|null;expiresAt?:string|null;refreshExpiresAt?:string|null};
export function tokenFromResponse(body:unknown,now=Date.now()):ShopifyToken|null {
  const value=record(body);
  const access=text(value.access_token);
  if(!access)return null;
  const expiresIn=nullableNumber(value.expires_in),refreshIn=nullableNumber(value.refresh_token_expires_in);
  return {access,refresh:text(value.refresh_token)||null,expiresAt:expiresIn?new Date(now+expiresIn*1000).toISOString():null,refreshExpiresAt:refreshIn?new Date(now+refreshIn*1000).toISOString():null};
}
export const serializeToken=(token:ShopifyToken)=>JSON.stringify(token);
export function parseToken(value:string):ShopifyToken {
  if(value.startsWith('{')){const parsed=record(JSON.parse(value));return {access:text(parsed.access),refresh:text(parsed.refresh)||null,expiresAt:text(parsed.expiresAt)||null,refreshExpiresAt:text(parsed.refreshExpiresAt)||null};}
  return {access:value};
}
// Se renueva un minuto antes de que venza.
export const tokenNeedsRefresh=(token:ShopifyToken,now=Date.now())=>Boolean(token.refresh&&token.expiresAt&&Date.parse(token.expiresAt)-60000<now);

// Estado del pago de Shopify → el de Rentia. Un reembolso parcial sigue siendo una venta: el
// total ya viene neto de lo devuelto.
export function shopifyPaymentStatus(status:string) {
  switch(status.toUpperCase()){
    case 'PAID':case 'PARTIALLY_REFUNDED':return 'paid';
    case 'REFUNDED':return 'refunded';
    case 'VOIDED':case 'EXPIRED':return 'voided';
    case 'AUTHORIZED':return 'authorized';
    default:return 'pending';
  }
}

const idOf=(node:UnknownRecord)=>text(node.legacyResourceId)||text(node.id).split('/').pop()||'';

export function normalizeShopifyOrder(order:UnknownRecord,costs:Map<string,number>):SyncedOrder|null {
  const externalId=idOf(order);
  if(!externalId)return null;
  const customer=record(order.customer);
  const customerId=idOf(customer);
  const gateway=list(order.paymentGatewayNames).map(text).filter(Boolean)[0]||null;
  const items=list(record(order.lineItems).nodes).map((value,index)=>{
    const item=record(value),variant=record(item.variant),product=record(item.product);
    const variantId=idOf(variant)||null;
    const quantity=nullableNumber(item.currentQuantity)??number(item.quantity);
    return {externalLineId:idOf(item)||`${externalId}-${index}`,productId:idOf(product)||null,variantId,name:text(item.name)||'Producto',sku:text(item.sku)||null,quantity:Math.max(0,Math.round(quantity)),unitPrice:money(item.originalUnitPriceSet),unitCost:variantId?costs.get(variantId)||0:0};
  }).filter(item=>item.quantity>0);
  return {
    externalId,number:text(order.name).replace(/^#/,'')||null,currency:text(order.currencyCode)||'ARS',
    status:text(order.cancelledAt)?'cancelled':order.closed===true?'closed':'open',
    paymentStatus:shopifyPaymentStatus(text(order.displayFinancialStatus)),
    paymentMethod:gateway,paymentType:null,paymentInstallments:null,
    shippingStatus:text(order.displayFulfillmentStatus).toLowerCase()||null,
    // Shopify no informa lo que le cuesta el envío a la tienda: se usa el costo de envío configurado.
    shippingCost:null,
    total:money(order.currentTotalPriceSet??order.totalPriceSet),subtotal:money(order.currentSubtotalPriceSet??order.subtotalPriceSet),discount:money(order.currentTotalDiscountsSet??order.totalDiscountsSet),
    // La fecha de la venta es processedAt: en ventas traídas de otra plataforma, createdAt es el día de la importación.
    createdAt:text(order.processedAt)||text(order.createdAt)||new Date().toISOString(),updatedAt:text(order.updatedAt)||null,
    customerKey:customerId?customerKey('shopify',customerId):null,
    // La dirección es un dato protegido de nivel 2 en Shopify: por ahora no se pide, así que no hay provincia ni ciudad.
    province:null,city:null,
    shippingMethod:text(record(order.shippingLine).title)||null,storefront:text(order.sourceName)||null,
    landingUtm:shopifyLandingUtm(order),
    items,
  };
}

// Campaña de origen de la venta: las UTM de la última visita antes de comprar (si no hay, de la primera),
// en el mismo formato que Tiendanube para cruzarlas con los anuncios de Meta.
export function shopifyLandingUtm(order:UnknownRecord) {
  const journey=record(order.customerJourneySummary);
  for (const visit of [record(journey.lastVisit),record(journey.firstVisit)]) {
    const fromUrl=text(visit.landingPage)?landingUtm(text(visit.landingPage)):null;
    if (fromUrl) return fromUrl;
    const utm=record(visit.utmParameters),params=new URLSearchParams();
    for (const key of ['source','medium','campaign','term','content']) { const value=text(utm[key]); if (value) params.set(`utm_${key}`,value.slice(0,200)); }
    if ([...params.keys()].length) return params.toString().slice(0,1200);
  }
  return null;
}

// Carrito abandonado de Shopify. Shopify no pasa el contacto del comprador sin un permiso aparte,
// así que se guardan el monto y los productos (sin datos para escribirle).
export function normalizeShopifyCheckout(checkout:UnknownRecord):AbandonedCart|null {
  const id=idOf(checkout),createdAt=text(checkout.createdAt);
  if (!id||!createdAt) return null;
  const items=list(record(checkout.lineItems).nodes).map(value=>{
    const item=record(value);
    return {name:text(item.title)||'Producto',quantity:Math.max(0,Math.round(number(item.quantity))),price:money(item.originalUnitPriceSet),productId:idOf(record(item.product))||null,variantId:idOf(record(item.variant))||null};
  });
  const total=record(record(checkout.totalPriceSet).shopMoney);
  // Prefijo para que no se cruce con un carrito de Tiendanube con el mismo número.
  return {externalId:`sh${id}`,createdAt,completedAt:text(checkout.completedAt)||null,total:number(total.amount),currency:text(total.currencyCode)||'ARS',units:items.reduce((sum,item)=>sum+item.quantity,0),items};
}

export function normalizeShopifyProduct(product:UnknownRecord):SyncedProduct|null {
  const externalId=idOf(product);
  if(!externalId)return null;
  const type=text(product.productType);
  return {
    externalId,name:text(product.title)||'Producto sin nombre',
    imageUrl:text(record(record(record(product.featuredMedia).preview).image).url)||null,
    published:text(product.status).toUpperCase()!=='ARCHIVED'&&text(product.status).toUpperCase()!=='DRAFT',
    createdAt:text(product.createdAt)||null,updatedAt:text(product.updatedAt)||null,
    categories:type?[type]:null,
    variants:list(record(product.variants).nodes).map(value=>{
      const variant=record(value),inventory=record(variant.inventoryItem);
      const name=text(variant.title);
      return {externalId:idOf(variant),name:name&&name!=='Default Title'?name.slice(0,120):null,sku:text(variant.sku)||null,price:number(variant.price),cost:number(record(inventory.unitCost).amount),stock:nullableNumber(variant.inventoryQuantity),stockManagement:inventory.tracked===true};
    }).filter(variant=>Boolean(variant.externalId)),
  };
}

// Consultas a la API de Shopify (GraphQL). Se piden 20 por página y hasta 40 líneas o variantes
// para quedar debajo del costo máximo por consulta. El cliente de cada venta no se pide: necesita el
// permiso de clientes (read_customers), que Rentia no tiene, y Shopify respondería con un error.
export const SHOPIFY_PAGE_SIZE=20;
const ORDER_FIELDS=`id legacyResourceId name createdAt processedAt updatedAt cancelledAt closed displayFinancialStatus displayFulfillmentStatus currencyCode paymentGatewayNames sourceName
  currentTotalPriceSet{shopMoney{amount}} currentSubtotalPriceSet{shopMoney{amount}} currentTotalDiscountsSet{shopMoney{amount}}
  shippingLine{title}
  customerJourneySummary{lastVisit{landingPage utmParameters{source medium campaign content term}} firstVisit{landingPage utmParameters{source medium campaign content term}}}
  lineItems(first:40){nodes{id name sku quantity currentQuantity variant{id legacyResourceId} product{id legacyResourceId} originalUnitPriceSet{shopMoney{amount}}}}`;
const PRODUCT_FIELDS=`id legacyResourceId title status productType createdAt updatedAt featuredMedia{preview{image{url}}}
  variants(first:40){nodes{id legacyResourceId title sku price inventoryQuantity inventoryItem{tracked unitCost{amount}}}}`;
export const ORDERS_QUERY=`query RentiaOrders($first:Int!,$after:String,$query:String){orders(first:$first,after:$after,query:$query,sortKey:UPDATED_AT){pageInfo{hasNextPage endCursor} nodes{${ORDER_FIELDS}}}}`;
export const PRODUCTS_QUERY=`query RentiaProducts($first:Int!,$after:String,$query:String){products(first:$first,after:$after,query:$query,sortKey:UPDATED_AT){pageInfo{hasNextPage endCursor} nodes{${PRODUCT_FIELDS}}}}`;
export const ORDER_QUERY=`query RentiaOrder($id:ID!){order(id:$id){${ORDER_FIELDS}}}`;
export const PRODUCT_QUERY=`query RentiaProduct($id:ID!){product(id:$id){${PRODUCT_FIELDS}}}`;
// Sin abandonedCheckoutUrl ni contacto: Shopify los niega sin el permiso de datos de clientes completos y anula toda la respuesta.
export const CHECKOUTS_QUERY=`query RentiaCheckouts($first:Int!,$after:String,$query:String){abandonedCheckouts(first:$first,after:$after,query:$query,sortKey:CREATED_AT){pageInfo{hasNextPage endCursor} nodes{id createdAt completedAt totalPriceSet{shopMoney{amount currencyCode}} lineItems(first:20){nodes{title quantity variant{id legacyResourceId} product{id legacyResourceId} originalUnitPriceSet{shopMoney{amount}}}}}}}`;
export const SHOP_QUERY=`query RentiaShop{shop{name currencyCode myshopifyDomain}}`;

// Filtro de búsqueda de Shopify: la primera importación trae lo creado desde el inicio del
// historial; las siguientes, lo que cambió desde la última vuelta.
export function shopifySearch(since:string|null,historyStart:string,until:string) {
  return since?`updated_at:>='${since}' AND updated_at:<='${until}'`:`created_at:>='${historyStart}' AND created_at:<='${until}'`;
}

export type ShopifyImportState={version:number;since:string|null;until:string;productsCursor:string|null;productsDone:boolean;ordersCursor:string|null;ordersDone:boolean;orders:number;products:number;done:boolean};
export const SHOPIFY_IMPORT_VERSION=1;
export function newShopifyImport(previous:ShopifyImportState|null,now=new Date()):ShopifyImportState {
  // Cinco minutos de margen para no perder cambios que llegan justo en el corte.
  const since=previous?.done&&previous.version===SHOPIFY_IMPORT_VERSION?new Date(Date.parse(previous.until)-5*60*1000).toISOString():null;
  return {version:SHOPIFY_IMPORT_VERSION,since,until:now.toISOString(),productsCursor:null,productsDone:false,ordersCursor:null,ordersDone:false,orders:0,products:0,done:false};
}
export function parseShopifyImport(value:string):ShopifyImportState {
  const state=record(JSON.parse(value||'{}'));
  if(state.version!==SHOPIFY_IMPORT_VERSION||!Number.isFinite(Date.parse(text(state.until))))return newShopifyImport(null);
  return state as unknown as ShopifyImportState;
}

// Temas de los avisos que registra Rentia en cada tienda.
export const SHOPIFY_WEBHOOK_TOPICS=['ORDERS_CREATE','ORDERS_UPDATED','ORDERS_CANCELLED','PRODUCTS_CREATE','PRODUCTS_UPDATE','PRODUCTS_DELETE','APP_UNINSTALLED','APP_SUBSCRIPTIONS_UPDATE'] as const;
// Avisos de privacidad obligatorios (se configuran en la app de Shopify, no por API).
export const SHOPIFY_PRIVACY_TOPICS={'customers/data_request':'customers-data-request','customers/redact':'customers-redact','shop/redact':'store-redact'} as const;
