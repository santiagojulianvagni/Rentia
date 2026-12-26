import { z } from 'zod';
import { variantsBelongToUser } from '../../../../db/inventory-cash';
import { listSuppliers, saveSuppliers } from '../../../../db/stock-orders';
import { MAX_BOX } from '../../../../lib/stock-orders';
import { HttpError, route } from '../../../../server/http/route';

// Inventario · Armar pedido: a quién se le compra cada producto y de a cuántas unidades viene.
const Item=z.object({variantId:z.number().int().positive(),supplier:z.string().trim().max(80).nullable().transform(value=>value||null),boxSize:z.number().int().min(1).max(MAX_BOX)});
const Body=z.object({items:z.array(Item).min(1).max(1000)});

export const PUT=route({access:'manager',origin:'same',body:Body,invalidBody:'invalid_supplier'},async({user,body})=>{
  if(!await variantsBelongToUser(user.id,body.items.map(item=>item.variantId))) throw new HttpError(400,'unknown_product');
  await saveSuppliers(user.id,body.items);
  return {suppliers:await listSuppliers(user.id)};
});
