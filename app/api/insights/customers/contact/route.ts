import { z } from 'zod';
import { ownedOrders } from '../../../../../db/customers';
import { tiendanubeBuyers } from '../../../../../lib/tiendanube';
import { HttpError, route } from '../../../../../server/http/route';

const Body=z.object({orderIds:z.array(z.string().regex(/^\d{1,30}$/)).min(1).max(10)});

// Nombre, teléfono y mail de quienes hicieron esas ventas de Tiendanube. Se piden en el momento y no se guardan.
export const POST=route({access:'manager',origin:'same',body:Body,invalidBody:'invalid_data',headers:{'cache-control':'no-store'}},async({user,body})=>{
  const ids=await ownedOrders(user.id,'tiendanube',body.orderIds);
  if(!ids.length)throw new HttpError(404,'order_not_found');
  try {return {contacts:await tiendanubeBuyers(user.id,ids)};} catch {throw new HttpError(502,'store_unavailable');}
});
