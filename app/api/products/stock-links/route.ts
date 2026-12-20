import { z } from 'zod';
import { deleteStockLink, listStockLinks, saveStockLink, stockPairBelongsToUser } from '../../../../db/inventory-cash';
import { HttpError, route } from '../../../../server/http/route';

// Inventario: la respuesta a "¿esta publicación de Mercado Libre y este producto de tu tienda son el
// mismo stock?". Sí = se cuenta una sola vez; no = no se vuelve a preguntar.
const Pair=z.object({meliVariantId:z.number().int().positive(),storeVariantId:z.number().int().positive()});
const LinkBody=Pair.extend({same:z.boolean()});

export const GET=route({},async({user})=>({links:await listStockLinks(user.id)}));

export const POST=route({access:'manager',origin:'same',body:LinkBody,invalidBody:'invalid_link'},async({user,body})=>{
  if(!await stockPairBelongsToUser(user.id,body.meliVariantId,body.storeVariantId)) throw new HttpError(400,'unknown_product');
  const link=await saveStockLink(user.id,body);
  if(!link) throw new HttpError(409,'too_many_links');
  return {link};
});

export const DELETE=route({access:'manager',origin:'same',body:Pair,invalidBody:'invalid_link'},async({user,body})=>{
  if(!await deleteStockLink(user.id,body.meliVariantId,body.storeVariantId)) throw new HttpError(404,'link_not_found');
  return {ok:true};
});
