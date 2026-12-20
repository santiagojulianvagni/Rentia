import {z} from 'zod';
import {countMeliListingWatches,getMeliCredentials,getMeliListingFees,MAX_MELI_LISTING_WATCHES,meliItemBelongsToUser,setMeliListingNotify} from '../../../../../db/mercadolibre';
import {feeChangePerSale,listingTypeShort,recentFeeChange} from '../../../../../lib/meli-listing-fees';
import {refreshMeliListingFees} from '../../../../../server/meli-listing-watch';
import {mercadoLibreConfigured} from '../../../../../lib/mercadolibre';
import {HttpError,route} from '../../../../../server/http/route';

export const dynamic='force-dynamic';
const headers={'cache-control':'no-store'};

// Publicaciones que pierden plata: tipo de cada publicación (Clásica o Premium), la tarifa de hoy,
// si Mercado Libre la cambió en los últimos 30 días y el "Avisame". Con refresh=1 consulta antes en
// Mercado Libre las que no se revisaron en las últimas 20 horas (la tarea diaria hace lo mismo).
export const GET=route({headers},async({user,url})=>{
  if(url.searchParams.get('refresh')==='1'&&mercadoLibreConfigured()&&await getMeliCredentials(user.id))
    await refreshMeliListingFees(user.id,{limit:12,deadline:Date.now()+12_000}).catch(()=>null);
  const rows=await getMeliListingFees(user.id),now=Date.now();
  const items=rows.filter(row=>row.item_id!=='*').map(row=>({item:row.item_id,type:row.listing_type,typeLabel:listingTypeShort(row.listing_type),feeRate:row.fee_rate,checkedAt:row.fee_checked_at,price:row.price,notify:row.notify,
    change:recentFeeChange(row,now)?{from:row.previous_fee_rate,to:row.fee_rate,at:row.fee_changed_at,perSale:feeChangePerSale(row)}:null}));
  const checkedAt=rows.reduce<string|null>((latest,row)=>row.fee_checked_at&&(!latest||row.fee_checked_at>latest)?row.fee_checked_at:latest,null);
  return Response.json({all:rows.some(row=>row.item_id==='*'&&row.notify),checkedAt,items},{headers});
});

const Body=z.object({item:z.string().regex(/^(\*|[A-Z]{3}\d{1,20})$/),notify:z.boolean()});
// "Avisame": de una publicación o de todas ('*'). Prenderlo solo para publicaciones de la tienda y con un
// tope (cada una se consulta todos los días en Mercado Libre); apagarlo siempre se puede.
export const POST=route({access:'manager',origin:'same',body:Body,invalidBody:'invalid_data'},async({user,body})=>{
  if(body.notify&&body.item!=='*'){
    if(!await meliItemBelongsToUser(user.id,body.item)) throw new HttpError(400,'unknown_listing');
    if(await countMeliListingWatches(user.id)>=MAX_MELI_LISTING_WATCHES) throw new HttpError(409,'too_many_watches');
  }
  await setMeliListingNotify(user.id,body.item,body.notify);
  return {ok:true};
});
