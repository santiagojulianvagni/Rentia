// De dónde vino una venta: las marcas del link por el que entró a la tienda (Tiendanube y Shopify), el canal
// (Mercado Libre, punto de venta) o, si no hay nada, "sin marca". Cálculo puro: sin base de datos.

export const ORIGIN_KEYS=['meta_ads','google_ads','tiktok_ads','social','email','other_utm','untagged','manual','mercadolibre','unknown'] as const;
export type OriginKey=typeof ORIGIN_KEYS[number];
export type AdChannel='meta'|'google'|'tiktok';
// Orígenes que la tienda puede elegir para una utm_source que Rentia no reconoce.
export const MAPPABLE_ORIGINS=['meta_ads','google_ads','tiktok_ads','social','email','other_utm'] as const;
export type MappableOrigin=typeof MAPPABLE_ORIGINS[number];
export type SourceMap=Record<string,MappableOrigin>;

// Rentia empezó a guardar las UTM de la página de entrada el 30/11/2026 (migración 0025). Una venta
// sincronizada antes de esa fecha y sin UTM no dice nada: puede haber venido con UTM.
export const UTM_CAPTURE_SINCE='2026-11-30T12:00:00.000Z';
// Desde acá también guarda las marcas de los anuncios de Google y TikTok (gclid, ttclid) y de Google Shopping
// sin pagar (srsltid). Las ventas sin marca leídas antes se pueden volver a mirar una vez.
export const CLICK_CAPTURE_SINCE='2027-01-02T12:00:00.000Z';

const META_SOURCE=/facebook|instagram|^fb$|^ig$|^meta$|^an$|^msg$|threads|messenger/;
const GOOGLE_SOURCE=/google|adwords|youtube|^yt$|^gads$/;
const TIKTOK_SOURCE=/tiktok|^tt$/;
const SOCIAL_SOURCE=/pinterest|twitter|^x$|linkedin|bing|yahoo|duckduckgo|ecosia|reddit|linktr/;
const EMAIL_SOURCE=/mail|newsletter|klaviyo|perfit|doppler|mailchimp|brevo|sendinblue|whatsapp|^wa$|^wsp$|sms/;
const EMAIL_MEDIUM=/^(e-?mail|newsletter|whatsapp|wa|wsp|sms|push|mensaje|mensajes)$/;
const PAID_TOKENS=new Set(['paid','cpc','ppc','cpm','cpa','cpv','ad','ads','display','retargeting','remarketing','sponsored','pago','pagado','pauta','paidsocial','paidsearch','pmax','shopping']);
const ORGANIC_TOKENS=new Set(['social','organic','organico','orgánico','bio','linkinbio','referral','post','posteo','story','stories','historia','perfil','profile','reel','reels','feed']);
const tokens=(medium:string)=>medium.split(/[^a-z0-9áéíóúñ]+/).filter(Boolean);
const isPaid=(medium:string)=>tokens(medium).some(token=>PAID_TOKENS.has(token))||/paid/.test(medium);
const isOrganic=(medium:string)=>tokens(medium).some(token=>ORGANIC_TOKENS.has(token));

// La utm_source tal como la guardamos para el mapeo: minúsculas, sin espacios de más, corta.
export const sourceKey=(value:string|null|undefined)=>String(value||'').normalize('NFKC').trim().toLowerCase().replace(/\s+/g,' ').slice(0,60);

export type OriginInput={provider:string;storefront:string|null;landingUtm:string|null;syncedAt:string|null;subscription?:string|null};

// Origen de una venta. Reglas, en orden:
// 1. Mercado Libre (o una venta de Mercado Libre que entró por Tiendanube) → Mercado Libre.
// 2. Venta directa de Rentia, punto de venta, borrador o formulario → Local y ventas a mano.
// 3. Con marca: la elección de la tienda para esa utm_source; si no, por la fuente y el medio.
// 4. Sin marca: "untagged" si la venta se leyó cuando Rentia ya guardaba UTM o si se volvió a
//    consultar y no tenía (landingUtm vacío, no null); si no, sin dato.
export function classifyOrigin(order:OriginInput,options:{sourceMap?:SourceMap;captureSince?:string}={}):{key:OriginKey;source:string|null} {
  const provider=String(order.provider||'').toLowerCase(),storefront=String(order.storefront||'').toLowerCase();
  if(provider==='mercadolibre'||storefront==='meli')return {key:'mercadolibre',source:null};
  if(provider.startsWith('directa_')||['pos','form','shopify_draft_order'].includes(storefront))return {key:'manual',source:null};
  const utm=String(order.landingUtm||'').trim();
  if(!utm){
    if(order.landingUtm==='')return {key:'untagged',source:null};
    const capture=Date.parse(options.captureSince||UTM_CAPTURE_SINCE),synced=order.syncedAt?Date.parse(order.syncedAt):NaN;
    return {key:!Number.isNaN(synced)&&synced>=capture?'untagged':'unknown',source:null};
  }
  const params=new URLSearchParams(utm);
  const source=sourceKey(params.get('utm_source')),medium=sourceKey(params.get('utm_medium'));
  const mapped=source?options.sourceMap?.[source]:undefined;
  if(mapped&&(MAPPABLE_ORIGINS as readonly string[]).includes(mapped))return {key:mapped,source};
  if(params.has('gclid'))return {key:'google_ads',source:source||null};
  if(params.has('ttclid'))return {key:'tiktok_ads',source:source||null};
  if(EMAIL_MEDIUM.test(medium)||(source&&EMAIL_SOURCE.test(source)))return {key:'email',source:source||null};
  const paid=isPaid(medium),organic=!paid&&isOrganic(medium);
  if(source&&META_SOURCE.test(source))return {key:paid||(!organic&&params.has('fbclid'))?'meta_ads':'social',source};
  if(source&&GOOGLE_SOURCE.test(source))return {key:paid?'google_ads':'social',source};
  if(source&&TIKTOK_SOURCE.test(source))return {key:paid?'tiktok_ads':'social',source};
  if(!source&&params.has('fbclid'))return {key:'meta_ads',source:null};
  if(!source&&params.has('srsltid'))return {key:'social',source:null};
  if(source&&SOCIAL_SOURCE.test(source)&&!paid)return {key:'social',source};
  return {key:'other_utm',source:source||null};
}

// Lee y limpia el mapeo de utm_source que guarda la tienda.
export function normalizeSourceMap(value:unknown):SourceMap {
  const out:SourceMap={};
  if(!value||typeof value!=='object'||Array.isArray(value))return out;
  for(const [raw,origin] of Object.entries(value as Record<string,unknown>).slice(0,50)){
    const key=sourceKey(raw);
    if(key&&typeof origin==='string'&&(MAPPABLE_ORIGINS as readonly string[]).includes(origin))out[key]=origin as MappableOrigin;
  }
  return out;
}
