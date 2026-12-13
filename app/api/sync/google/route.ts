import { HttpError, route } from '../../../../server/http/route';
import { syncGoogleAds } from '../../../../lib/google-ads';

export const POST=route({access:'manager'},async({user})=>{
  // El panel muestra este mensaje tal cual (ya viene en castellano).
  try { return {ok:true,...await syncGoogleAds(user.id)}; }
  catch (error) { throw new HttpError(502,error instanceof Error?error.message:'sync_failed'); }
});
