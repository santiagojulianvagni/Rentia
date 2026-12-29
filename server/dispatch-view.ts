import { dispatchConnections, getDispatchSettings, shipStats, storeShipRows } from '../db/dispatch';
import { getMeliReputation, getMeliShippingRule, meliDispatchRows, meliReputationSales } from '../db/mercadolibre';
import { toDispatchRows } from '../lib/dispatch-notices';
import { readMeliPostSale } from '../lib/meli-post-sale';
import { hurtSale, readStoredReputation, reputationPeriodDays } from '../lib/meli-reputation';
import { DISPATCH_CHANNELS, saleLink, storeDispatch } from '../lib/store-dispatch';

// Todo lo de Despachos: lo que falta mandar de cada canal, lo que hay que revisar y la reputación de Mercado Libre.
// Solo lee la base: los datos los trae la actualización de cada canal, nunca esta pantalla.
export async function dispatchView(userId:string,now=new Date()) {
  const [hosts,settings]=await Promise.all([dispatchConnections(userId),getDispatchSettings(userId)]);
  const meli=hosts.has('mercadolibre');
  const [meliRows,storeRows,stats,savedReputation,rule]=await Promise.all([meli?meliDispatchRows(userId):[],hosts.size?storeShipRows(userId,now):[],hosts.size?shipStats(userId,now):[],meli?getMeliReputation(userId):null,meli?getMeliShippingRule('MLA'):null]);
  const reputation=savedReputation?.seller_id===hosts.get('mercadolibre')?.storeId?savedReputation:null;
  const store=storeDispatch(storeRows,stats.filter(item=>hosts.has(item.provider)),{days:settings.days,now});
  const link=(channel:'tiendanube'|'shopify'|'mercadolibre',orderId:string)=>saleLink(channel,orderId,hosts.get(channel)?.host??null);
  // Si Mercado Libre cambió el envío gratis obligatorio en los últimos 30 días, el panel lo avisa en Alertas.
  const shippingRuleChange=rule?.changed_at&&rule.previous_threshold!==null&&now.getTime()-Date.parse(rule.changed_at)<30*86400000?{threshold:rule.free_shipping_threshold,previous:rule.previous_threshold,changedAt:rule.changed_at}:null;
  const stored=reputation?readStoredReputation(reputation.reputation_json):null;
  // Ventas con reclamo o canceladas dentro del período que mide Mercado Libre.
  const since=new Date(now.getTime()-reputationPeriodDays(stored)*86400000).toISOString();
  const hurt=stored?(await meliReputationSales(userId,since)).map(row=>hurtSale(row,readMeliPostSale(row.meli_post_sale_json)?.claims||[])):[];
  return {
    channels:DISPATCH_CHANNELS.filter(channel=>hosts.has(channel)),
    dispatch:[...toDispatchRows(meliRows),...store.pending].map(row=>({...row,url:link(row.channel||'mercadolibre',row.orderId)})),
    review:store.review.map(row=>({...row,url:link(row.channel,row.orderId)})),
    unmarked:store.unmarked,noNews:store.noNews,settings,
    connected:meli,reputation:reputation?{site:reputation.site_id,sellerId:String(reputation.seller_id),data:stored,checkedAt:reputation.checked_at}:null,hurt,shippingRuleChange,
  };
}
export type DispatchView=Awaited<ReturnType<typeof dispatchView>>;
