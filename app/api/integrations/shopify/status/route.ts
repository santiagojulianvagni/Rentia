import { getIntegrations, getSyncStatus } from '../../../../../db/database';
import { shopifyConfigured, shopifyInstallUrl } from '../../../../../lib/shopify';
import { route } from '../../../../../server/http/route';

// Estado de Shopify para la tarjeta del panel: si la conexión está disponible, la tienda y la última actualización.
export const GET=route({},async({user})=>{
  const available=shopifyConfigured();
  const integration=(await getIntegrations(user.id)).results.find(item=>item.provider==='shopify'&&item.status==='connected')||null;
  const sync=integration?await getSyncStatus(user.id,'shopify').catch(()=>null):null;
  return {available,installUrl:available?shopifyInstallUrl():null,connection:integration?{shop:integration.external_store_id,connectedAt:integration.connected_at}:null,sync};
});
