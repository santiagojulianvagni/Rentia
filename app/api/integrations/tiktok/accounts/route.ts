import { z } from 'zod';
import { getTiktokAdAccounts, selectTiktokAdAccount } from '../../../../../db/database';
import { HttpError, route } from '../../../../../server/http/route';
import { syncTiktokAds } from '../../../../../lib/tiktok';

export const GET=route({},async({user})=>{
  const accounts=await getTiktokAdAccounts(user.id);
  return {accounts:accounts.results};
});

// Cambiar la cuenta que mide Rentia trae su historial completo.
export const PUT=route({access:'manager',body:z.object({accountId:z.string().min(1)}),invalidBody:'invalid_account'},async({user,body})=>{
  if (!await selectTiktokAdAccount(user.id,body.accountId)) throw new HttpError(400,'invalid_account');
  // El panel muestra este mensaje tal cual (ya viene en castellano).
  try { return {ok:true,...await syncTiktokAds(user.id,{full:true})}; }
  catch (error) { throw new HttpError(502,error instanceof Error?error.message:'sync_failed'); }
});
