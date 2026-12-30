import { z } from 'zod';
import { createDirectSale, deleteDirectSale, updateDirectSale } from '../../../../db/direct-sales';
import { analyticsWindow } from '../../../../db/database';
import { planAnalyticsRange } from '../../../../server/analytics-window';
import { SaleBody, saleById, saleInput } from '../../../../server/direct-sale-input';
import { directSales } from '../../../../server/own-channels';
import { HttpError, route } from '../../../../server/http/route';

const id=z.string().regex(/^d-[0-9a-f-]{36}$/);

// Las ventas cargadas de a una. Con «periodo», solo las del período elegido en el panel.
export const GET=route({},async({user,url})=>{
  const param=(name:string)=>(url.searchParams.get(name)||'').trim(),scoped=param('periodo')==='1';
  const {days,range}=await planAnalyticsRange(user.id,url),window=scoped?analyticsWindow(days,0,range):null;
  return directSales(user.id,{query:param('q').slice(0,120),provider:param('canal').slice(0,40),since:window?.since??null,until:window?.until??null,owed:param('estado')==='deben'},Math.max(1,Number(param('pagina'))||1));
});

export const POST=route({access:'manager',origin:'same',body:SaleBody,invalidBody:'invalid_sale'},async({user,body})=>{
  const sale=await createDirectSale(user.id,await saleInput(user.id,body,null));
  if(!sale) throw new HttpError(400,'invalid_products');
  return {sale};
});

export const PATCH=route({access:'manager',origin:'same',body:SaleBody.extend({id}),invalidBody:'invalid_sale'},async({user,body})=>{
  const {id,...input}=body,old=await saleById(user.id,id);
  if(!old) throw new HttpError(404,'sale_not_found');
  const sale=await updateDirectSale(user.id,id,await saleInput(user.id,input,old));
  if(sale==='missing') throw new HttpError(404,'sale_not_found');
  if(!sale) throw new HttpError(400,'invalid_products');
  return {sale};
});

export const DELETE=route({access:'manager',origin:'same',body:z.object({id}),invalidBody:'invalid_sale'},async({user,body})=>{
  if(!await deleteDirectSale(user.id,body.id)) throw new HttpError(404,'sale_not_found');
  return {ok:true};
});
