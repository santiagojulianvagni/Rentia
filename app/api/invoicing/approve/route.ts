import { z } from 'zod';
import { HttpError, route } from '../../../../server/http/route';
import { after } from 'next/server';
import { approveInvoices, invoiceInBackground } from '../../../../server/arca-invoicing';
import { approvableIds } from '../../../../server/arca-view';
import { InvoiceFilters } from '../filters';

// Unas elegidas a mano, o todas las que esperan aprobación con el filtro que se está viendo (sin las dudosas).
const Body=z.union([z.object({ids:z.array(z.number().int().positive()).min(1).max(200)}),z.object({all:InvoiceFilters})]);
// Aprobar = mandar a ARCA. La emisión sigue en segundo plano, de a una y en orden.
export const POST=route({access:'manager',origin:'same',body:Body,invalidBody:'invalid_ids'},async({user,body})=>{
  const approved=await approveInvoices(user.id,'ids' in body?body.ids:await approvableIds(user.id,body.all));
  if(!approved) throw new HttpError(409,'nothing_to_approve');
  after(()=>invoiceInBackground(user.id,{queue:false,budgetMs:200_000}));
  return {ok:true,approved};
});
