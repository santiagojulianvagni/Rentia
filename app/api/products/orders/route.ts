import { z } from 'zod';
import { countPlannedPayments, listPlannedPayments, variantsBelongToUser } from '../../../../db/inventory-cash';
import { createStockOrders, deleteStockOrder, listStockOrders, listSuppliers, markStockOrder } from '../../../../db/stock-orders';
import { argentinaDay } from '../../../../lib/local-date';
import { MAX_PLANNED_PAYMENTS } from '../../../../lib/planned-payments';
import { MAX_ORDERS_AT_ONCE, MAX_ORDER_LINES, MAX_ORDER_UNITS, MAX_STOCK_ORDERS, orderPayment } from '../../../../lib/stock-orders';
import { HttpError, route } from '../../../../server/http/route';
import { getProductCostRows } from '../../../../db/database';
import { seesProfit } from '../../../../lib/team-permissions';
import { permissionsFor } from '../../../../server/team-permissions';

// Inventario · Armar pedido: pedidos hechos a proveedores (uno por proveedor), en camino hasta que se
// marcan como recibidos. payOn anota el pago en el Cashflow ese día (si la persona puede editar Finanzas).
const Id=z.number().int().positive();
const Day=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value=>!Number.isNaN(Date.parse(`${value}T00:00:00Z`)));
const Line=z.object({variantId:Id,name:z.string().trim().min(1).max(300),units:z.number().int().min(1).max(MAX_ORDER_UNITS),unitCost:z.number().min(0).max(1e10),dailyUnits:z.number().min(0).max(1e7)});
const Order=z.object({supplier:z.string().trim().min(1).max(80).nullable(),expectedAt:Day.nullable(),lines:z.array(Line).min(1).max(MAX_ORDER_LINES)});
const Create=z.object({orders:z.array(Order).min(1).max(MAX_ORDERS_AT_ONCE),payOn:Day.nullable()});
const Mark=z.object({id:Id,received:z.boolean()});
const Remove=z.object({id:Id});
const today=()=>argentinaDay(new Date().toISOString());
const state=async(userId:string)=>({orders:await listStockOrders(userId)});

export const GET=route({},async({user})=>{
  const [orders,suppliers]=await Promise.all([listStockOrders(user.id),listSuppliers(user.id)]);
  return {orders,suppliers};
});

export const POST=route({access:'manager',origin:'same',body:Create,invalidBody:'invalid_order'},async({user,body})=>{
  if(!await variantsBelongToUser(user.id,body.orders.flatMap(order=>order.lines.map(line=>line.variantId)))) throw new HttpError(400,'unknown_product');
  if((await listStockOrders(user.id,true)).length+body.orders.length>MAX_STOCK_ORDERS) throw new HttpError(409,'too_many_orders');
  const permissions=await permissionsFor(user),canPay=body.payOn!==null&&permissions.finanzas==='edit';
  // Quien no ve los costos no los manda: se completan acá con los de la tienda.
  if(!seesProfit(permissions)) {
    const costs=new Map((await getProductCostRows(user.id)).results.map(row=>[Number(row.variant_id),Number(row.effective_cost)||0]));
    for(const order of body.orders) for(const line of order.lines) line.unitCost=costs.get(line.variantId)??0;
  }
  const items=body.orders.map(order=>({order,payment:canPay?orderPayment(order,body.payOn!):null}));
  const payments=items.filter(item=>item.payment).length;
  if(payments&&await countPlannedPayments(user.id)+payments>MAX_PLANNED_PAYMENTS) throw new HttpError(409,'too_many_payments');
  await createStockOrders(user.id,items,today());
  return {...await state(user.id),paid:payments,...(canPay?{payments:await listPlannedPayments(user.id)}:{})};
});

export const PATCH=route({access:'manager',origin:'same',body:Mark,invalidBody:'invalid_order'},async({user,body})=>{
  if(!await markStockOrder(user.id,body.id,body.received?today():null)) throw new HttpError(404,'order_not_found');
  return state(user.id);
});

export const DELETE=route({access:'manager',origin:'same',body:Remove,invalidBody:'invalid_order'},async({user,body})=>{
  if(!await deleteStockOrder(user.id,body.id)) throw new HttpError(404,'order_not_found');
  const canSee=(await permissionsFor(user)).finanzas!=='none';
  return {...await state(user.id),...(canSee?{payments:await listPlannedPayments(user.id)}:{})};
});
