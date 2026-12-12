import {route} from '../../../../server/http/route';
import {getMeliCredentials,getMeliReputation,getMeliShippingRule,meliDispatchRows} from '../../../../db/mercadolibre';
import {toDispatchRows} from '../../../../lib/meli-dispatch-notices';
import {readStoredReputation} from '../../../../lib/meli-reputation';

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
  return Response.json({connected:true,dispatch:toDispatchRows(rows),reputation:current?{site:current.site_id,data:readStoredReputation(current.reputation_json),checkedAt:current.checked_at}:null,shippingRuleChange},{headers});
});
