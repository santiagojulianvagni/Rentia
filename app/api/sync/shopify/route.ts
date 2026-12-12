import { z } from 'zod';
import { HttpError, route } from '../../../../server/http/route';
import { reconcileShopify } from '../../../../lib/shopify';

const SyncBody=z.object({automatic:z.unknown().optional()}).default({});

// Actualizar Shopify desde el panel. Si la importación es larga devuelve pending y el panel vuelve a llamar.
export const POST=route({access:'manager',body:SyncBody},async({user,body,request})=>{
  try { return {ok:true,...await reconcileShopify(user.id,request.url,body.automatic?'panel':'manual')}; }
  catch (error) { throw new HttpError(502,error instanceof Error?error.message:'sync_failed'); }
});
