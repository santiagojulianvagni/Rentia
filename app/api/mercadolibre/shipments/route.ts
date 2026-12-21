import {route} from '../../../../server/http/route';
import {getMeliCredentials,getMeliReputation,getMeliShippingRule,meliDispatchRows,meliReputationSales} from '../../../../db/mercadolibre';
import {toDispatchRows} from '../../../../lib/meli-dispatch-notices';
import {groupHurtSales,readStoredReputation,reputationPeriodDays} from '../../../../lib/meli-reputation';
import {readMeliPostSale} from '../../../../lib/meli-post-sale';

export const dynamic='force-dynamic';
const headers={'cache-control':'no-store'};

// Despachos pendientes y reputación de Mercado Libre para el panel. Solo lee la base: los datos
// los trae la sincronización (avisos de envíos y consultas espaciadas), nunca esta ruta.
export const GET=route({headers},async({user})=>{
  const connection=await getMeliCredentials(user.id);
  if(!connection)return Response.json({connected:false,dispatch:[],reputation:null},{headers});
  const [rows,reputation,rule]=await Promise.all([meliDispatchRows(user.id),getMeliReputation(user.id),getMeliShippingRule('MLA')]);
  // Si Mercado Libre cambió el envío gratis obligatorio en los últimos 30 días, el panel lo avisa en Alertas.
  const shippingRuleChange=rule?.changed_at&&rule.previous_threshold!==null&&Date.now()-Date.parse(rule.changed_at)<30*86400000?{threshold:rule.free_shipping_threshold,previous:rule.previous_threshold,changedAt:rule.changed_at}:null;
  const current=reputation&&reputation.seller_id===connection.external_store_id?reputation:null;
  const stored=current?readStoredReputation(current.reputation_json):null;
  // Ventas con reclamo, cancelación o reembolso dentro del período que mide Mercado Libre.
  const since=new Date(Date.now()-reputationPeriodDays(stored)*86400000).toISOString();
  const hurt=stored?groupHurtSales((await meliReputationSales(user.id,since)).map(row=>{
    const postSale=readMeliPostSale(row.meli_post_sale_json);
    return {orderId:String(row.external_order_id),number:row.order_number,title:row.item_name,date:String(row.source_created_at),total:Number(row.total||0),claims:postSale?.claims.length||0,reasons:postSale?.claims.map(claim=>claim.reason??null)||[],cancelled:row.status==='cancelled',refunded:['refunded','partially_refunded','charged_back'].includes(row.payment_status)};
  })).slice(0,6):[];
  return Response.json({connected:true,dispatch:toDispatchRows(rows),reputation:current?{site:current.site_id,sellerId:String(current.seller_id),data:stored,checkedAt:current.checked_at}:null,hurt,shippingRuleChange},{headers});
});
