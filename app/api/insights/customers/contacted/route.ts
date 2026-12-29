import { z } from 'zod';
import { markCustomerContacted } from '../../../../../db/customers';
import { HttpError, route } from '../../../../../server/http/route';

const Body=z.object({provider:z.enum(['tiendanube','shopify']),orderId:z.string().min(1).max(64),via:z.enum(['whatsapp','email','otro']).nullable()});

// Marca que ya se le escribió a quien hizo esa venta, para que nadie del equipo le repita el mensaje. Con via null se deshace.
export const POST=route({access:'manager',origin:'same',body:Body,invalidBody:'invalid_data'},async({user,body})=>{
  if(!await markCustomerContacted(user.id,body.provider,body.orderId,user.name||user.email||'Alguien del equipo',body.via))throw new HttpError(404,'order_not_found');
  return {ok:true};
});
