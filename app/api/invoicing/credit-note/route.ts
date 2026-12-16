import { z } from 'zod';
import { HttpError, route } from '../../../../server/http/route';
import { after } from 'next/server';
import { createCreditNote, runInvoicing } from '../../../../server/arca-invoicing';

const Body=z.object({id:z.number().int().positive()});
export const POST=route({access:'manager',origin:'same',body:Body,invalidBody:'invalid_id'},async({user,body})=>{
  const note=await createCreditNote(user.id,body.id);
  if(!note) throw new HttpError(409,'cannot_credit');
  after(()=>runInvoicing(user.id).then(()=>undefined,()=>undefined));
  return {ok:true,id:note.id};
});
