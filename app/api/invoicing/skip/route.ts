import { z } from 'zod';
import { HttpError, route } from '../../../../server/http/route';
import { skipInvoice } from '../../../../server/arca-invoicing';

const Body=z.object({id:z.number().int().positive()});
export const POST=route({access:'manager',origin:'same',body:Body,invalidBody:'invalid_id'},async({user,body})=>{
  if(!await skipInvoice(user.id,body.id)) throw new HttpError(409,'cannot_skip');
  return {ok:true};
});
