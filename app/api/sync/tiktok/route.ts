import { HttpError, route } from '../../../../server/http/route';
import { syncTiktokAds } from '../../../../lib/tiktok';
import { AD_SYNC_BUSY_MESSAGE, adSyncAllowed } from '../../../../lib/ad-sync-limits';

export const POST=route({access:'manager'},async({user})=>{
  if (!await adSyncAllowed(user.id,'tiktok')) throw new HttpError(429,AD_SYNC_BUSY_MESSAGE);
  // El panel muestra este mensaje tal cual (ya viene en castellano).
  try { return {ok:true,...await syncTiktokAds(user.id)}; }
  catch (error) { throw new HttpError(502,error instanceof Error?error.message:'sync_failed'); }
});
