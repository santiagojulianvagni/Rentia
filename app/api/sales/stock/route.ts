import { z } from 'zod';
import { stockDiscounted } from '../../../../db/direct-sales';
import { route } from '../../../../server/http/route';

// «Ya lo desconté en mi tienda»: esas unidades dejan de estar pendientes.
export const POST=route({access:'manager',origin:'same',body:z.object({variantIds:z.array(z.number().int().positive()).min(1).max(500)}),invalidBody:'invalid_products'},async({user,body})=>{
  await stockDiscounted(user.id,body.variantIds);
  return {ok:true};
});
