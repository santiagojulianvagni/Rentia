import { getIntegrations, getSelectedTiktokAdAccount, getSyncStatus, getTiktokAdAccounts } from '../../../../../db/database';
import { tiktokConfigured } from '../../../../../lib/tiktok';
import { route } from '../../../../../server/http/route';

// Estado de TikTok Ads para la tarjeta del panel: si está habilitada, la conexión, las cuentas y la última actualización.
export const GET=route({},async({user})=>{
  const available=tiktokConfigured();
  const integration=(await getIntegrations(user.id)).results.find(item=>item.provider==='tiktok'&&item.status==='connected')||null;
  if (!integration) return {available,connection:null,accounts:[],selected:null,sync:null};
  const [accounts,selected,sync]=await Promise.all([getTiktokAdAccounts(user.id),getSelectedTiktokAdAccount(user.id),getSyncStatus(user.id,'tiktok').catch(()=>null)]);
  return {available,connection:{connectedAt:integration.connected_at},accounts:accounts.results,selected:selected||null,sync:sync||null};
});
