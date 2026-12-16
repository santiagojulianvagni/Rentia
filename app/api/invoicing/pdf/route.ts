import { z } from 'zod';
import { HttpError, route } from '../../../../server/http/route';
import { invoicePdfFor } from '../../../../server/arca-invoicing';

// PDF de un comprobante emitido, solo de la tienda que lo pide.
export const GET=route({},async({user,url})=>{
  const id=z.coerce.number().int().positive().safeParse(url.searchParams.get('id'));
  if(!id.success) throw new HttpError(400,'invalid_id');
  const document=await invoicePdfFor(user.id,id.data);
  if(!document) throw new HttpError(404,'invoice_not_found');
  return new Response(new Uint8Array(document.pdf),{headers:{'content-type':'application/pdf','content-disposition':`inline; filename="${document.filename}"`,'cache-control':'private, no-store'}});
});
