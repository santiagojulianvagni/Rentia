import { z } from 'zod';
import { saveCartSettings } from '../../../../../db/cart-recovery';
import { MESSAGE_MAX } from '../../../../../lib/cart-messages';
import { route } from '../../../../../server/http/route';

const Body=z.object({
  messages:z.object({first:z.string().max(MESSAGE_MAX),second:z.string().max(MESSAGE_MAX),coupon:z.object({on:z.boolean(),code:z.string().max(40),percent:z.number()})}).optional(),
  mail:z.boolean().optional(),
});

// Mensajes para recuperar carritos y el mail de la mañana: valen para toda la tienda.
export const POST=route({access:'manager',origin:'same',body:Body,invalidBody:'invalid_data'},async({user,body})=>saveCartSettings(user.id,body));
