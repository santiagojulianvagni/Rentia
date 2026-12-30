import { z } from 'zod';
import { deleteStockLink, listStockLinks, saveComboParts, saveStockLinks, variantsBelongToUser } from '../../../../db/inventory-cash';
import { fillLinkedCosts } from '../../../../db/product-costs';
import { MAX_STOCK_LINKS, type StockLink } from '../../../../lib/inventory-plan';
import { MAX_COMBO_PARTS, MAX_PACK_UNITS, makesLoop } from '../../../../lib/stock-packs';
import { HttpError, route } from '../../../../server/http/route';

// Inventario · Combos y packs: qué productos salen del stock de otro. Sí = se cuenta una sola vez (y se
// guarda cuántas unidades usa); no = no se vuelve a preguntar (un producto con él mismo y "no" = no es un combo). PUT arma o cambia un combo entero.
const Id=z.number().int().positive();
const Units=z.number().int().min(1).max(MAX_PACK_UNITS);
const Pair=z.object({meliVariantId:Id,storeVariantId:Id});
const Link=Pair.extend({same:z.boolean(),units:Units.default(1)});
const Answers=z.union([z.object({links:z.array(Link).min(1).max(200)}),Link.transform(link=>({links:[link]}))]);
const Combo=z.object({variantId:Id,parts:z.array(z.object({variantId:Id,units:Units})).max(MAX_COMBO_PARTS)});

const pairKey=(link:Pick<StockLink,'meliVariantId'|'storeVariantId'>)=>`${link.meliVariantId}:${link.storeVariantId}`;
async function check(userId:string,current:StockLink[],next:StockLink[],changed:StockLink[]) {
  if(changed.some(link=>link.same&&link.meliVariantId===link.storeVariantId)||new Set(changed.map(pairKey)).size!==changed.length) throw new HttpError(400,'invalid_link');
  if(!await variantsBelongToUser(userId,changed.flatMap(link=>[link.meliVariantId,link.storeVariantId]))) throw new HttpError(400,'unknown_product');
  if(next.length>MAX_STOCK_LINKS&&next.length>current.length) throw new HttpError(409,'too_many_links');
  if(changed.some(link=>link.same&&makesLoop(next,link.meliVariantId,next.filter(item=>item.same&&item.meliVariantId===link.meliVariantId).map(item=>item.storeVariantId)))) throw new HttpError(409,'stock_loop');
}

export const GET=route({},async({user})=>({links:await listStockLinks(user.id)}));

export const POST=route({access:'manager',origin:'same',body:Answers,invalidBody:'invalid_link'},async({user,body})=>{
  const current=await listStockLinks(user.id),changed=new Set(body.links.map(pairKey));
  await check(user.id,current,[...current.filter(link=>!changed.has(pairKey(link))),...body.links],body.links);
  await saveStockLinks(user.id,body.links);
  // Si un pack no tenía costo, toma el de lo que lleva. Si falla, se completa la próxima vez que se guarden costos.
  await fillLinkedCosts(user.id).catch(error=>console.error('linked costs',error));
  return {links:await listStockLinks(user.id)};
});

export const PUT=route({access:'manager',origin:'same',body:Combo,invalidBody:'invalid_combo'},async({user,body})=>{
  const parts:StockLink[]=body.parts.map(part=>({meliVariantId:body.variantId,storeVariantId:part.variantId,same:true,units:part.units}));
  if(parts.length) {
    const current=await listStockLinks(user.id),changed=new Set(parts.map(pairKey));
    await check(user.id,current,[...current.filter(link=>!(link.meliVariantId===body.variantId&&link.same)&&!changed.has(pairKey(link))),...parts],parts);
  }
  await saveComboParts(user.id,body.variantId,body.parts);
  await fillLinkedCosts(user.id).catch(error=>console.error('linked costs',error));
  return {links:await listStockLinks(user.id)};
});

export const DELETE=route({access:'manager',origin:'same',body:Pair,invalidBody:'invalid_link'},async({user,body})=>{
  if(!await deleteStockLink(user.id,body.meliVariantId,body.storeVariantId)) throw new HttpError(404,'link_not_found');
  return {ok:true};
});
