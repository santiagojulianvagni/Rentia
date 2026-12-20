import {DEFAULT_FREE_SHIPPING_THRESHOLD,quoteMeliPrices} from '../../../../lib/meli-price';
import {getMeliShippingRule,saveMeliListingFee} from '../../../../db/mercadolibre';
import {MeliError} from '../../../../lib/mercadolibre-sync';
import {HttpError,route} from '../../../../server/http/route';

export const dynamic='force-dynamic';
const headers={'cache-control':'no-store'};
const price=(value:string|null)=>{const n=Number(value);return value!==null&&value.trim()!==''&&Number.isFinite(n)&&n>0&&n<1e9?Math.round(n*100)/100:null;};

// Simulador de precio: tarifas de Mercado Libre para el precio actual de una publicación propia y
// para otro precio. Solo lectura; no cambia nada en Mercado Libre.
export const GET=route({headers},async({user,request})=>{
  const params=new URL(request.url).searchParams;
  const item=params.get('item')||'';
  if (!/^[A-Z]{3}\d{1,20}$/.test(item)) throw new HttpError(400,'invalid_item');
  const proposed=price(params.get('price'));
  if (params.get('price')!==null&&proposed===null) throw new HttpError(400,'invalid_price');
  // Monto desde el que Mercado Libre obliga a ofrecer envío gratis: regla de Mercado Libre que revisa la
  // tarea diaria (nunca se recibe del navegador). Sin revisión todavía, el valor conocido.
  const rule=await getMeliShippingRule('MLA');
  const threshold=rule?.free_shipping_threshold??DEFAULT_FREE_SHIPPING_THRESHOLD;
  const ruleInfo={threshold,status:rule?.status??'confirmado',checkedAt:rule?.checked_at??null,changedAt:rule?.changed_at??null,previous:rule?.previous_threshold??null,
    // Un cambio de los últimos 30 días se avisa en el simulador.
    recent:Boolean(rule?.changed_at&&Date.now()-Date.parse(rule.changed_at)<30*86400000)};
  const free=params.get('free');
  // type: cotizar el precio propuesto como Clásica o Premium (la publicación no cambia).
  const type=params.get('type');
  if (type!==null&&!['gold_special','gold_pro'].includes(type)) throw new HttpError(400,'invalid_type');
  try {
    const {listing,sides,proposedType}=await quoteMeliPrices(user.id,item,proposed,{threshold,freeShippingBelow:free===null?null:free==='1',listingType:type});
    // La tarifa de hoy queda anotada: así se ve si Mercado Libre la cambia (aviso "Cambió una tarifa").
    await saveMeliListingFee(user.id,{item:listing.id,listingType:listing.listingType,categoryId:listing.categoryId,price:listing.price,percentage:sides[0].percentage}).catch(()=>null);
    return Response.json({connected:true,threshold,rule:ruleInfo,listing,current:sides[0],proposed:sides[1]??sides[0],proposedType},{headers});
  } catch (error) {
    if (error instanceof MeliError) {
      if (error.code==='mercadolibre_reauthorize') return Response.json({connected:false},{headers});
      const status=error.code==='mercadolibre_rate_limit'?429:error.code==='mercadolibre_resource_unavailable'||error.code==='mercadolibre_resource_owner'||error.code==='mercadolibre_invalid_item'?404:502;
      throw new HttpError(status,error.code);
    }
    if (error instanceof Error&&error.message==='mercadolibre_invalid_item') throw new HttpError(404,'mercadolibre_invalid_item');
    throw error;
  }
});
