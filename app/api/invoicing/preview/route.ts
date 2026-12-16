import { z } from 'zod';
import { HttpError, route } from '../../../../server/http/route';
import { previewInvoicing } from '../../../../server/arca-invoicing';

const Body=z.object({channels:z.array(z.enum(['tiendanube','shopify','mercadolibre'])).max(3),startDate:z.string().regex(/^\d{4}-\d{2}-\d{2}$/)});
export const POST=route({access:'manager',origin:'same',body:Body,invalidBody:'invalid_preview'},async({user,body})=>{
  if(!body) throw new HttpError(400,'invalid_preview');
  return previewInvoicing(user.id,body);
});
