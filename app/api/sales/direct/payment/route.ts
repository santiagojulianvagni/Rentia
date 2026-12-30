import { z } from 'zod';
import { addSalePayment } from '../../../../../db/direct-sales';
import { DIRECT_PAYMENTS, DIRECT_PAYMENT_LABELS } from '../../../../../lib/direct-sales';
import { feeFor, saleById } from '../../../../../server/direct-sale-input';
import { HttpError, route } from '../../../../../server/http/route';

const PaymentBody=z.object({id:z.string().regex(/^d-[0-9a-f-]{36}$/),amount:z.number().finite().positive().max(1e10),payment:z.enum(DIRECT_PAYMENTS)});

// Un pago de una venta que se debía. Cuando completa el total, la venta empieza a sumar.
export const POST=route({access:'manager',origin:'same',body:PaymentBody,invalidBody:'invalid_payment'},async({user,body})=>{
  const sale=await saleById(user.id,body.id);
  if(!sale) throw new HttpError(404,'sale_not_found');
  const amount=Math.min(body.amount,sale.total-(sale.paid||0));
  const result=await addSalePayment(user.id,body.id,{amount,label:DIRECT_PAYMENT_LABELS[body.payment],commission:await feeFor(user.id,sale.provider,body.payment,amount)});
  if(!result) throw new HttpError(404,'sale_not_found');
  if(result==='settled') throw new HttpError(409,'already_paid');
  return result;
});
