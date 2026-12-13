import { getGoogleAdsAccounts, getIntegrations, getSelectedGoogleAdsAccount, getSyncStatus } from '../../../../../db/database';
import { googleAdsOpenFor } from '../../../../../lib/google-ads';
import { route } from '../../../../../server/http/route';

// Estado de Google Ads para la tarjeta del panel: si está habilitada, la conexión, las cuentas y la última actualización.
export const GET=route({},async({user})=>{
  const available=googleAdsOpenFor(user.email);
  const integration=(await getIntegrations(user.id)).results.find(item=>item.provider==='google_ads'&&item.status==='connected')||null;
  if (!integration) return {available,connection:null,accounts:[],selected:null,sync:null};
  const [accounts,selected,sync]=await Promise.all([getGoogleAdsAccounts(user.id),getSelectedGoogleAdsAccount(user.id),getSyncStatus(user.id,'google_ads').catch(()=>null)]);
  return {available,connection:{connectedAt:integration.connected_at},accounts:accounts.results,selected:selected||null,sync:sync||null};
});
