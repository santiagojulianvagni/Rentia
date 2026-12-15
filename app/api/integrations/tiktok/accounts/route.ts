import { z } from 'zod';
import { getSelectedTiktokAdAccount, getTiktokAdAccounts, selectTiktokAdAccount } from '../../../../../db/database';
import { HttpError, route } from '../../../../../server/http/route';
import { syncTiktokAds } from '../../../../../lib/tiktok';
import { AD_SYNC_BUSY_MESSAGE, adSyncAllowed } from '../../../../../lib/ad-sync-limits';

export const GET=route({},async({user})=>{
  const accounts=await getTiktokAdAccounts(user.id);
  return {accounts:accounts.results};
});

// Cambiar la cuenta que mide Rentia trae su historial completo (elegir la misma no lo repite).
export const PUT=route({access:'manager',body:z.object({accountId:z.string().min(1)}),invalidBody:'invalid_account'},async({user,body})=>{
  const changed=(await getSelectedTiktokAdAccount(user.id))?.external_account_id!==body.accountId;
  if (!await adSyncAllowed(user.id,'tiktok',changed)) throw new HttpError(429,AD_SYNC_BUSY_MESSAGE);
  if (!await selectTiktokAdAccount(user.id,body.accountId)) throw new HttpError(400,'invalid_account');
  // El panel muestra este mensaje tal cual (ya viene en castellano).
  try { return {ok:true,...await syncTiktokAds(user.id,{full:changed})}; }
  catch (error) { throw new HttpError(502,error instanceof Error?error.message:'sync_failed'); }
});
