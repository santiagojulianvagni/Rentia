import { z } from 'zod';
import { HttpError, route } from '../../../../server/http/route';
import { discardInvoice } from '../../../../server/arca-invoicing';

const Body=z.object({id:z.number().int().positive()});
export const POST=route({access:'manager',origin:'same',body:Body,invalidBody:'invalid_id'},async({user,body})=>{
  if(!await discardInvoice(user.id,body.id)) throw new HttpError(409,'cannot_discard');
  return {ok:true};
});
