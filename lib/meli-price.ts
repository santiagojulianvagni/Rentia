// Simulador de precio de Mercado Libre: cuánto te queda de una publicación con su precio actual y
// con otro precio, usando las tarifas oficiales de Mercado Libre para cada precio (comisión y costo
// fijo por unidad, que dependen del precio, la logística y el peso) y lo que cobra por el envío gratis.
// Las consultas a Mercado Libre son de solo lectura; el cálculo (simulateMeliPrice) es puro.

import {getMeliCredentials} from '../db/mercadolibre';
import {meliItemId} from './mercadolibre-data';
import {MeliClient,MeliError} from './mercadolibre-sync';
import {parseSaleFee,parseShippingCost,type MeliListing,type MeliPriceSide} from './meli-price-calc';
export {DEFAULT_FREE_SHIPPING_THRESHOLD,parseSaleFee,parseShippingCost,simulateMeliPrice,type MeliListing,type MeliPriceSide,type MeliPriceCosts} from './meli-price-calc';

type UnknownRecord=Record<string,unknown>;
const record=(value:unknown):UnknownRecord=>value&&typeof value==='object'&&!Array.isArray(value)?value as UnknownRecord:{};
const amount=(value:unknown)=>{const n=typeof value==='string'&&value.trim()!==''?Number(value):value;return typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<1e12?n:null;};
const text=(value:unknown,pattern:RegExp)=>typeof value==='string'&&pattern.test(value)?value:null;

export function parseMeliListing(value:unknown,sellerId:string):MeliListing {
  const item=record(value),id=meliItemId(item.id),shipping=record(item.shipping);
  if (String(item.seller_id)!==sellerId) throw new MeliError('mercadolibre_resource_owner');
  const price=amount(item.price),currency=text(item.currency_id,/^[A-Z]{3}$/),listingType=text(item.listing_type_id,/^[a-z_]{2,40}$/);
  if (price===null||!currency||!listingType||typeof item.title!=='string') throw new MeliError('mercadolibre_invalid_api_response');
  const tags=Array.isArray(shipping.tags)?shipping.tags.map(String):[];
  const thumbnail=text(item.secure_thumbnail,/^https:\/\//)||text(item.thumbnail,/^https:\/\//);
  return {id,title:item.title.slice(0,300),price,currency,site:id.slice(0,3),listingType,categoryId:text(item.category_id,/^[A-Z]{3}\d+$/),
    mode:text(shipping.mode,/^[a-z_0-9]{2,20}$/),logisticType:text(shipping.logistic_type,/^[a-z_]{2,30}$/),
    freeShipping:shipping.free_shipping===true,mandatoryFree:tags.includes('mandatory_free_shipping'),thumbnail};
}

// Para cada precio: si está por encima del umbral, el envío gratis es obligatorio; si no, se respeta
// lo que elija la persona (por defecto, lo que tiene hoy la publicación).
// Cotiza el precio actual de la publicación y, si se pasa, otro precio (proposed).
// listingType: otro tipo de publicación (Clásica o Premium) para el precio propuesto; el actual va siempre
// con el tipo que tiene hoy. Con otro tipo, el precio propuesto se cotiza aunque sea el mismo.
export async function quoteMeliPrices(userId:string,itemId:string,proposed:number|null,options:{threshold:number;freeShippingBelow:boolean|null;listingType?:string|null}) {
  const connection=await getMeliCredentials(userId);
  if (!connection) throw new MeliError('mercadolibre_reauthorize');
  const client=new MeliClient(userId,connection.external_store_id,Date.now()+15_000);
  const listing=parseMeliListing(await client.get(`/items/${meliItemId(itemId)}`),connection.external_store_id);
  const otherType=options.listingType&&options.listingType!==listing.listingType?options.listingType:null;
  const target=proposed??(otherType?listing.price:null);
  const prices=[listing.price,...(target!==null&&(target!==listing.price||otherType)?[target]:[])];
  // Si la publicación hoy está por encima del umbral, Mercado Libre la marca con envío gratis obligatorio:
  // eso no dice qué haría la persona por debajo. En ese caso, por defecto se asume que lo sigue ofreciendo.
  const offerBelow=options.freeShippingBelow??listing.freeShipping;
  const sides=await Promise.all(prices.map(async (price,index):Promise<MeliPriceSide>=>{
    // El precio actual se cotiza como está hoy la publicación en Mercado Libre.
    const mandatoryFree=price>=options.threshold||(index===0&&listing.mandatoryFree);
    const freeShipping=mandatoryFree||(index===0?listing.freeShipping:offerBelow);
    // Primero el envío: su respuesta trae el peso facturable, que Mercado Libre pide para el costo fijo en Argentina.
    let shipping:ReturnType<typeof parseShippingCost>=null;
    if (listing.mode==='me2') {
      const query=new URLSearchParams({item_id:listing.id,item_price:String(price),free_shipping:freeShipping?'true':'false',verbose:'true'});
      if (listing.logisticType) query.set('logistic_type',listing.logisticType);
      shipping=await client.get(`/users/${connection.external_store_id}/shipping_options/free?${query}`).then(parseShippingCost).catch(()=>null);
    }
    const listingType=index>0&&otherType?otherType:listing.listingType;
    const query=new URLSearchParams({price:String(price),currency_id:listing.currency,listing_type_id:listingType});
    if (listing.categoryId) query.set('category_id',listing.categoryId);
    if (listing.logisticType) query.set('logistic_type',listing.logisticType);
    if (listing.mode) query.set('shipping_mode',listing.mode);
    if (shipping?.billableWeight) query.set('billable_weight',String(Math.round(shipping.billableWeight)));
    const fee=parseSaleFee(await client.get(`/sites/${listing.site}/listing_prices?${query}`),listingType);
    if (!fee) throw new MeliError('mercadolibre_invalid_api_response');
    // Sin Mercado Envíos 2, el envío lo maneja el vendedor: no lo podemos cotizar.
    return {price,...fee,freeShipping,mandatoryFree,shipping:freeShipping?shipping?.cost??0:0,shippingKnown:!freeShipping||shipping!==null,billableWeight:shipping?.billableWeight??null};
  }));
  return {listing,sides,proposedType:otherType??listing.listingType};
}

