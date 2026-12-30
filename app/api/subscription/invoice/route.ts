import { getInvoiceFile } from '../../../../db/plan-page';
import { canEditArea } from '../../../../server/team-permissions';
import { HttpError, route } from '../../../../server/http/route';

// Bajar la factura (o la nota de crédito) de un cobro del plan. Siempre la de la propia tienda.
export const GET=route({},async({user,url})=>{
  if(!await canEditArea(user,'configuracion'))throw new HttpError(403,'forbidden');
  const file=await getInvoiceFile(user.id,url.searchParams.get('pago')||'',url.searchParams.get('tipo')||'');
  if(!file)throw new HttpError(404,'invoice_not_found');
  return new Response(new Uint8Array(Buffer.from(file.content,'base64')),{headers:{'content-type':'application/pdf','content-disposition':`attachment; filename="${file.file_name}"`,'x-content-type-options':'nosniff','cache-control':'private, no-store'}});
});
