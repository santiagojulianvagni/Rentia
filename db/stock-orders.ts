import {database} from './client';
import {MAX_STOCK_ORDERS,type ProductSupplier,type StockOrder,type StockOrderInput,type StockOrderLine} from '../lib/stock-orders';
import type {PlannedPaymentInput} from '../lib/planned-payments';

// Proveedor de cada producto y pedidos de stock (Inventario · Armar pedido). Todo filtrado por la tienda.

const COLUMNS='id,supplier,lines,ordered_at,expected_at,received_at,payment_id';
const text=(value:unknown)=>value==null?null:String(value);
const orderRow=(row:Record<string,unknown>):StockOrder=>({id:Number(row.id),supplier:text(row.supplier),lines:(typeof row.lines==='string'?JSON.parse(row.lines):row.lines) as StockOrderLine[],orderedAt:String(row.ordered_at),expectedAt:text(row.expected_at),receivedAt:text(row.received_at),paymentId:row.payment_id==null?null:Number(row.payment_id)});

export async function listSuppliers(userId:string):Promise<ProductSupplier[]> {
  const rows=await database().prepare('SELECT variant_id,supplier,box_size,lead_days FROM product_suppliers WHERE user_id=? ORDER BY variant_id').bind(userId).all<Record<string,unknown>>();
  return rows.results.map(row=>({variantId:Number(row.variant_id),supplier:text(row.supplier),boxSize:Number(row.box_size),leadDays:row.lead_days==null?null:Number(row.lead_days)}));
}

// Todos juntos o ninguno. Sin proveedor, de a una unidad y sin tiempo propio es lo mismo que no tener nada guardado.
export async function saveSuppliers(userId:string,items:ProductSupplier[]) {
  const stamp=new Date().toISOString();
  await database().batch(items.map(item=>!item.supplier&&item.boxSize===1&&!item.leadDays
    ?database().prepare('DELETE FROM product_suppliers WHERE user_id=? AND variant_id=?').bind(userId,item.variantId)
    :database().prepare('INSERT INTO product_suppliers (user_id,variant_id,supplier,box_size,lead_days,updated_at) VALUES (?,?,?,?,?,?) ON CONFLICT (user_id,variant_id) DO UPDATE SET supplier=EXCLUDED.supplier,box_size=EXCLUDED.box_size,lead_days=EXCLUDED.lead_days,updated_at=EXCLUDED.updated_at').bind(userId,item.variantId,item.supplier,item.boxSize,item.leadDays,stamp)));
}

export async function listStockOrders(userId:string,onlyPending=false) {
  const rows=await database().prepare(`SELECT ${COLUMNS} FROM stock_orders WHERE user_id=?${onlyPending?' AND received_at IS NULL':''} ORDER BY id DESC`).bind(userId).all<Record<string,unknown>>();
  return rows.results.map(orderRow);
}

// Guarda los pedidos y sus pagos del Cashflow: todo o nada. Cada pedido queda unido a su pago para borrarlo
// si el pedido se borra.
export async function createStockOrders(userId:string,items:Array<{order:StockOrderInput;payment:PlannedPaymentInput|null}>,today:string) {
  const stamp=new Date().toISOString();
  await database().batch([
    ...items.map(({order,payment})=>payment
      ?database().prepare(`WITH payment AS (INSERT INTO planned_payments (user_id,name,amount,due_date,variant_id,units,daily_units,created_at) VALUES (?,?,?,?,?,?,?,?) RETURNING id)
        INSERT INTO stock_orders (user_id,supplier,lines,ordered_at,expected_at,payment_id,created_at) SELECT ?,?,?::jsonb,?,?,id,? FROM payment`)
        .bind(userId,payment.name,payment.amount,payment.date,payment.variantId,payment.units,payment.dailyUnits??null,stamp,userId,order.supplier,JSON.stringify(order.lines),today,order.expectedAt,stamp)
      :database().prepare('INSERT INTO stock_orders (user_id,supplier,lines,ordered_at,expected_at,created_at) VALUES (?,?,?::jsonb,?,?,?)').bind(userId,order.supplier,JSON.stringify(order.lines),today,order.expectedAt,stamp)),
    // Los recibidos más viejos se van cuando se pasa el máximo.
    database().prepare('DELETE FROM stock_orders WHERE user_id=? AND received_at IS NOT NULL AND id NOT IN (SELECT id FROM stock_orders WHERE user_id=? ORDER BY id DESC LIMIT ?)').bind(userId,userId,MAX_STOCK_ORDERS),
  ]);
}

export async function markStockOrder(userId:string,id:number,receivedAt:string|null) {
  return Boolean(await database().prepare('UPDATE stock_orders SET received_at=? WHERE id=? AND user_id=? RETURNING id').bind(receivedAt,id,userId).first<{id:number}>());
}

// Borrar un pedido borra también el pago que anotó en el Cashflow.
export async function deleteStockOrder(userId:string,id:number) {
  const [,removed]=await database().batch([
    database().prepare('DELETE FROM planned_payments WHERE user_id=? AND id=(SELECT payment_id FROM stock_orders WHERE id=? AND user_id=?)').bind(userId,id,userId),
    database().prepare('DELETE FROM stock_orders WHERE id=? AND user_id=? RETURNING id').bind(id,userId),
  ]);
  return removed.results.length>0;
}
