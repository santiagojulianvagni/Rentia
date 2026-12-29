import { z } from 'zod';
import { route } from '../../../../server/http/route';
import { resendInvoiceEmail } from '../../../../server/arca-invoicing';

// Con email, lo manda a esa dirección (en Shopify el mail del comprador no nos llega). La dirección no se guarda.
const Body=z.object({id:z.number().int().positive(),email:z.string().trim().email().max(200).optional()});
export const POST=route({access:'manager',origin:'same',body:Body,invalidBody:'invalid_email'},async({user,body})=>({result:await resendInvoiceEmail(user.id,body.id,new Date(),body.email)}));
