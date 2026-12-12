// Revisión diaria de la regla de envío gratis obligatorio de Mercado Libre (ver meli-shipping-rule.ts).
// Usa la cuenta de una tienda conectada para consultar tarifas oficiales y algunas de sus publicaciones.
// Solo lectura: no cambia nada en Mercado Libre.

import {getMeliCredentials,getMeliShippingRule,meliConnectedUsers,meliItemsNearPrice,saveMeliShippingRule} from '../db/mercadolibre';
import {parseSaleFee} from './meli-price-calc';
import {parseMeliListing} from './meli-price';
import {decideShippingRule,findFreeShippingThreshold,type ListingEvidence} from './meli-shipping-rule';
import {MeliClient} from './mercadolibre-sync';

const SITE='MLA';

export async function refreshMeliShippingRule(now=new Date()) {
  const stored=await getMeliShippingRule(SITE);
  // Una vez por día alcanza: la tarea diaria corre a la mañana.
  if (stored&&now.getTime()-Date.parse(stored.checked_at)<20*3600000) return {skipped:'fresh',threshold:stored.free_shipping_threshold};
  const users=await meliConnectedUsers();
  if (!users.length) return {skipped:'no_connections'};
  // Cada día, la cuenta de otra tienda: así no depende siempre de la misma conexión.
  const userId=users[Math.floor(now.getTime()/86400000)%users.length];
  const connection=await getMeliCredentials(userId);
  if (!connection) return {skipped:'no_connections'};
  const client=new MeliClient(userId,connection.external_store_id,now.getTime()+40_000);

  // 1. Tarifas: dónde deja de cobrarse el costo fijo. Primero sin Mercado Envíos (siempre cobra costo
  //    fijo debajo del monto); si no se ve el corte, con Mercado Envíos 2 en Drop Off.
  let found:number|null=null;
  for (const [mode,logistic] of [['not_specified','not_specified'],['me2','drop_off']] as const) {
    const fixedFeeAt=async(price:number)=>{
      const query=new URLSearchParams({price:String(price),currency_id:'ARS',listing_type_id:'gold_special',shipping_mode:mode,logistic_type:logistic,billable_weight:'500'});
      return parseSaleFee(await client.get(`/sites/${SITE}/listing_prices?${query}`),'gold_special')?.fixedFee??null;
    };
    found=await findFreeShippingThreshold(fixedFeeAt).catch(()=>null);
    if (found!==null) break;
  }

  // 2. Publicaciones de la tienda con precio cerca del monto conocido: si Mercado Libre las marca distinto, algo cambió.
  const evidence:ListingEvidence[]=[];
  for (const item of await meliItemsNearPrice(userId,found??stored?.free_shipping_threshold??33000)) {
    try {
      const listing=parseMeliListing(await client.get(`/items/${item.id}`),connection.external_store_id);
      evidence.push({price:listing.price,mandatoryFree:listing.mandatoryFree,me2:listing.mode==='me2'});
    } catch { /* una publicación que no se pudo leer no frena la revisión */ }
  }

  const rule=decideShippingRule({stored,found,evidence,now:now.toISOString(),siteId:SITE});
  await saveMeliShippingRule(rule);
  return {threshold:rule.free_shipping_threshold,status:rule.status,changed:rule.changed_at===rule.checked_at,found,listings:evidence.length};
}
