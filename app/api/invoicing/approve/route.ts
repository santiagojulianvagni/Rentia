import { z } from 'zod';
import { HttpError, route } from '../../../../server/http/route';
import { after } from 'next/server';
import { approveInvoices, runInvoicing } from '../../../../server/arca-invoicing';

const Body=z.object({ids:z.array(z.number().int().positive()).min(1).max(200)});
// Aprobar = mandar a ARCA. La emisión sigue en segundo plano, de a una y en orden.
export const POST=route({access:'manager',origin:'same',body:Body,invalidBody:'invalid_ids'},async({user,body})=>{
  const approved=await approveInvoices(user.id,body.ids);
  if(!approved) throw new HttpError(409,'nothing_to_approve');
  after(()=>runInvoicing(user.id).then(()=>undefined,()=>undefined));
  return {ok:true,approved};
});
