import { HttpError, route } from '../../../../server/http/route';
import { syncMetaAds } from '../../../../lib/meta';
import { AD_SYNC_BUSY_MESSAGE, adSyncAllowed } from '../../../../lib/ad-sync-limits';

export const POST=route({access:'manager'},async({user})=>{
  if (!await adSyncAllowed(user.id,'meta')) throw new HttpError(429,AD_SYNC_BUSY_MESSAGE);
  // The panel shows this message as-is, so the sync error text is kept.
  try { return {ok:true,...await syncMetaAds(user.id)}; }
  catch (error) { throw new HttpError(502,error instanceof Error?error.message:'sync_failed'); }
});
