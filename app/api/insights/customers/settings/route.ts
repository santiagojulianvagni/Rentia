import { z } from 'zod';
import { saveCustomerMessage } from '../../../../../db/customers';
import { MESSAGE_MAX } from '../../../../../lib/cart-messages';
import { route } from '../../../../../server/http/route';

// El mensaje para que vuelvan a comprar: es el mismo para toda la tienda.
export const POST=route({access:'manager',origin:'same',body:z.object({message:z.string().max(MESSAGE_MAX)}),invalidBody:'invalid_data'},async({user,body})=>({message:await saveCustomerMessage(user.id,body.message)}));
