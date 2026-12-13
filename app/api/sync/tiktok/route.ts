import { HttpError, route } from '../../../../server/http/route';
import { syncTiktokAds } from '../../../../lib/tiktok';

export const POST=route({access:'manager'},async({user})=>{
  // El panel muestra este mensaje tal cual (ya viene en castellano).
  try { return {ok:true,...await syncTiktokAds(user.id)}; }
  catch (error) { throw new HttpError(502,error instanceof Error?error.message:'sync_failed'); }
});
