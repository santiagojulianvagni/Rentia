import { z } from 'zod';
import { variantBelongsToUser } from '../../../../db/database';
import { countPlannedPayments, createPlannedPayment, deletePlannedPayment, listPlannedPayments } from '../../../../db/inventory-cash';
import { HttpError, route } from '../../../../server/http/route';
import { MAX_PLANNED_PAYMENTS } from '../../../../lib/planned-payments';

// Pagos anotados para el Cashflow (por ejemplo, el pedido de stock que sugiere Inventario), en pesos.
const day=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value=>!Number.isNaN(Date.parse(`${value}T00:00:00Z`)));
const PaymentBody=z.object({
  name:z.string().trim().min(1).max(120),
  amount:z.number().positive().max(1e12),
  date:day,
  variantId:z.number().int().positive().nullable(),
  units:z.number().int().min(1).max(10_000_000).nullable(),
  // Lo que vendía por día el producto (pedidos de stock), para no descontar dos veces la reposición.
  dailyUnits:z.number().positive().max(10_000_000).nullable().optional(),
});
const DeleteBody=z.object({id:z.number().int().positive()});

export const GET=route({},async({user})=>({payments:await listPlannedPayments(user.id)}));

export const POST=route({access:'manager',origin:'same',body:PaymentBody,invalidBody:'invalid_payment'},async({user,body})=>{
  if(await countPlannedPayments(user.id)>=MAX_PLANNED_PAYMENTS) throw new HttpError(409,'too_many_payments');
  if(body.variantId!==null&&!await variantBelongsToUser(user.id,body.variantId)) throw new HttpError(400,'unknown_product');
  const payment=await createPlannedPayment(user.id,body);
  if(!payment) throw new HttpError(500,'payment_not_saved');
  return {payment};
});

export const DELETE=route({access:'manager',origin:'same',body:DeleteBody,invalidBody:'invalid_payment'},async({user,body})=>{
  if(!await deletePlannedPayment(user.id,body.id)) throw new HttpError(404,'payment_not_found');
  return {ok:true};
});
