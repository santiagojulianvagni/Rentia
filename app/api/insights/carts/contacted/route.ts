import { z } from 'zod';
import { markCartContacted } from '../../../../../db/cart-recovery';
import { HttpError, route } from '../../../../../server/http/route';

const Body=z.object({ids:z.array(z.string().min(1).max(64)).min(1).max(50),via:z.enum(['whatsapp','email','telefono','otro']).nullable()});

// Marca que ya se le escribió a esa persona (todos sus carritos), para que nadie del equipo le repita el mensaje.
// Con via null se deshace la última marca.
export const POST=route({access:'manager',origin:'same',body:Body,invalidBody:'invalid_data'},async({user,body})=>{
  if(!await markCartContacted(user.id,body.ids,user.name||user.email||'Alguien del equipo',body.via)) throw new HttpError(404,'cart_not_found');
  return {ok:true};
});
