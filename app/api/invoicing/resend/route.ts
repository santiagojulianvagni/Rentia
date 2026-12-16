import { z } from 'zod';
import { HttpError, route } from '../../../../server/http/route';
import { resendInvoiceEmail } from '../../../../server/arca-invoicing';

const Body=z.object({id:z.number().int().positive()});
export const POST=route({access:'manager',origin:'same',body:Body,invalidBody:'invalid_id'},async({user,body})=>{
  return {ok:true,sent:await resendInvoiceEmail(user.id,body.id)};
});
