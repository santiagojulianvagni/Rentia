import { database, type Statement } from './client';
import { argentinaDay } from '../lib/local-date';
import { orderSearch } from '../lib/order-search';
import { APPLY_STOCK_SQL, KEEP_SOURCE_STOCK_SQL } from '../lib/direct-stock';
import { afterPayment, saleAmounts } from '../lib/direct-sales';

// Ventas sueltas de los canales propios: órdenes con provider 'directa_…' y los productos del catálogo de la tienda.
// No cuentan para el límite de órdenes del plan. Una venta sin cobrar queda 'pending' y no suma hasta que se salda.
export const DIRECT_SQL="left(provider,8)='directa_'";
export type SaleInput={
  date:string;provider:string;paymentLabel:string;commission:number;shipping:number;customer:string|null;note:string|null;
  items:Array<{variantId:number;quantity:number;unitPrice:number}>;amount:number|null;productCost:number|null;discount:number;
  // null: cobrada entera. Un número: lo que pagó hasta ahora.
  paid:number|null;
  // Ya lo descontó en su tienda: Rentia no lo suma a «falta descontar».
  stockDone:boolean;
};
export type SaleRecord={id:string;number:string;provider:string;createdAt:string;payment:string|null;total:number;subtotal:number;discount:number;paid:number|null;pending:boolean;shipping:number;commission:number;customer:string|null;note:string|null;items:SaleItem[]};
export type SaleItem={line:string;variantId:number|null;source:string|null;externalVariantId:string|null;name:string;variant:string|null;sku:string|null;quantity:number;unitPrice:number;unitCost:number;stockPending:number|null};
type Variant={id:number;provider:string;external_product_id:string;external_variant_id:string;sku:string|null;stock:number|null;cost:number;name:string};
type Touched={provider:string;variant:string};

async function saleLines(userId:string,input:SaleInput,old:SaleItem[]) {
  if(!input.items.length)return [{line:'1',source:null,productId:null,externalVariantId:null,name:'Venta sin detalle de productos',sku:null,quantity:1,unitPrice:Number(input.amount||0),unitCost:Number(input.productCost||0),pending:null}];
  const rows=(await database().prepare(`SELECT pv.id,pv.provider,pv.external_product_id,pv.external_variant_id,pv.sku,pv.stock,COALESCE(pv.manual_cost,NULLIF(pv.cost,0),0) AS cost,p.name FROM product_variants pv JOIN products p ON p.user_id=pv.user_id AND p.provider=pv.provider AND p.external_product_id=pv.external_product_id WHERE pv.user_id=? AND pv.id IN (${input.items.map(()=>'?').join(',')})`).bind(userId,...input.items.map(item=>item.variantId)).all<Variant>()).results;
  const byId=new Map(rows.map(row=>[Number(row.id),row]));
  if(input.items.some(item=>!byId.has(item.variantId)))return null;
  // Al corregir una venta, cada producto conserva su renglón (con el costo que le haya cargado la tienda).
  const free=[...old];
  let last=Math.max(0,...old.map(item=>Number(item.line)||0));
  return input.items.map(item=>{
    const variant=byId.get(item.variantId)!,at=free.findIndex(row=>row.source===variant.provider&&row.externalVariantId===variant.external_variant_id),before=at>=0?free.splice(at,1)[0]:null;
    // Lo que ya se había descontado en la tienda no se pide de nuevo: solo las unidades de más.
    const done=before?before.quantity-(before.stockPending||0):0;
    return {line:before?.line||String(++last),source:variant.provider,productId:variant.external_product_id,externalVariantId:variant.external_variant_id,name:variant.name,sku:variant.sku,quantity:item.quantity,unitPrice:item.unitPrice,unitCost:before?.unitCost||Number(variant.cost||0),
      pending:variant.stock===null?null:input.stockDone?0:Math.max(0,item.quantity-done)};
  });
}
// El stock de Rentia de esos productos, antes y después de tocar la venta.
const stockStatements=(userId:string,touched:Touched[],change:Statement[]):Statement[]=>{
  const unique=[...new Map(touched.map(item=>[`${item.provider}:${item.variant}`,item])).values()];
  return [...unique.map(item=>database().prepare(KEEP_SOURCE_STOCK_SQL).bind(userId,item.provider,item.variant)),...change,...unique.map(item=>database().prepare(APPLY_STOCK_SQL).bind(userId,item.provider,item.variant))];
};
const touchedOf=(items:Array<{source:string|null;externalVariantId:string|null}>):Touched[]=>items.flatMap(item=>item.source&&item.externalVariantId?[{provider:item.source,variant:item.externalVariantId}]:[]);
const itemInserts=(userId:string,provider:string,id:string,lines:NonNullable<Awaited<ReturnType<typeof saleLines>>>)=>lines.map(line=>database().prepare('INSERT INTO order_items (user_id,provider,external_order_id,external_line_id,external_product_id,external_variant_id,name,sku,quantity,unit_price,unit_cost,source_provider,stock_pending) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)')
  .bind(userId,provider,id,line.line,line.productId,line.externalVariantId,line.name,line.sku,line.quantity,line.unitPrice,line.unitCost,line.source,line.pending));
// Hoy: la hora real. Otro día: el mediodía de Argentina de ese día.
const saleTime=(date:string,now:Date)=>date===argentinaDay(now.toISOString())?now.toISOString():`${date}T15:00:00.000Z`;

export async function createDirectSale(userId:string,input:SaleInput,now=new Date()) {
  const lines=await saleLines(userId,input,[]),{subtotal,discount,total}=saleAmounts(input);
  if(!lines||!(total>0))return null;
  const next=await database().prepare('UPDATE accounts SET last_direct_sale=last_direct_sale+1 WHERE user_id=? RETURNING last_direct_sale AS number').bind(userId).first<{number:number}>();
  const orderNumber=`V-${Number(next?.number||1)}`,id=`d-${crypto.randomUUID()}`,stamp=now.toISOString(),createdAt=saleTime(input.date,now),pending=input.paid!==null&&input.paid<total;
  await database().batch(stockStatements(userId,touchedOf(lines),[
    database().prepare("INSERT INTO orders (user_id,provider,external_order_id,order_number,currency,status,payment_status,payment_method,shipping_status,source_shipping_cost,manual_commission_cost,total,subtotal,discount,source_created_at,source_updated_at,synced_at,sale_note,sale_customer,sale_paid) VALUES (?,?,?,?,'ARS','closed',?,?,NULL,?,?,?,?,?,?,?,?,?,?,?)")
      .bind(userId,input.provider,id,orderNumber,pending?'pending':'paid',input.paymentLabel,input.shipping,input.commission,total,subtotal,discount,createdAt,stamp,stamp,input.note,input.customer,pending?input.paid:null),
    ...itemInserts(userId,input.provider,id,lines),
  ]));
  return {id,orderNumber,total,createdAt,pending};
}

export async function updateDirectSale(userId:string,id:string,input:SaleInput,now=new Date()) {
  const old=(await directSalesById(userId,[id]))[0];
  if(!old)return 'missing' as const;
  const lines=await saleLines(userId,input,old.items),{subtotal,discount,total}=saleAmounts(input);
  if(!lines||!(total>0))return null;
  const stamp=now.toISOString(),createdAt=argentinaDay(old.createdAt)===input.date?old.createdAt:saleTime(input.date,now),pending=input.paid!==null&&input.paid<total,kept=lines.map(line=>line.line);
  await database().batch(stockStatements(userId,[...touchedOf(old.items),...touchedOf(lines)],[
    database().prepare('DELETE FROM order_items WHERE user_id=? AND provider=? AND external_order_id=?').bind(userId,old.provider,id),
    database().prepare(`DELETE FROM order_item_cost_overrides WHERE user_id=? AND provider=? AND external_order_id=? AND external_line_id NOT IN (${kept.map(()=>'?').join(',')})`).bind(userId,old.provider,id,...kept),
    database().prepare('UPDATE order_item_cost_overrides SET provider=? WHERE user_id=? AND provider=? AND external_order_id=?').bind(input.provider,userId,old.provider,id),
    database().prepare('UPDATE orders SET provider=?,payment_status=?,payment_method=?,source_shipping_cost=?,manual_commission_cost=?,total=?,subtotal=?,discount=?,source_created_at=?,source_updated_at=?,synced_at=?,sale_note=?,sale_customer=?,sale_paid=? WHERE user_id=? AND provider=? AND external_order_id=?')
      .bind(input.provider,pending?'pending':'paid',input.paymentLabel,input.shipping,input.commission,total,subtotal,discount,createdAt,stamp,stamp,input.note,input.customer,pending?input.paid:null,userId,old.provider,id),
    ...itemInserts(userId,input.provider,id,lines),
  ]));
  return {id,orderNumber:old.number,total,createdAt,pending};
}

// Un pago de una venta que se debía. Al completar el total, la venta queda cobrada y empieza a sumar.
export async function addSalePayment(userId:string,id:string,payment:{amount:number;label:string;commission:number},now=new Date()) {
  const sale=(await directSalesById(userId,[id]))[0];
  if(!sale)return null;
  if(!sale.pending)return 'settled' as const;
  const next=afterPayment(sale,payment.amount),stamp=now.toISOString();
  await database().prepare(`UPDATE orders SET payment_status=?,sale_paid=?,payment_method=?,manual_commission_cost=COALESCE(manual_commission_cost,0)+?,source_updated_at=?,synced_at=? WHERE user_id=? AND external_order_id=? AND ${DIRECT_SQL} AND payment_status='pending'`)
    .bind(next.settled?'paid':'pending',next.settled?null:next.paid,payment.label,payment.commission,stamp,stamp,userId,id).run();
  return next;
}

const itemsOf=async(userId:string,ids:string[])=>{
  const rows=await database().prepare(`SELECT oi.external_order_id,oi.external_line_id,oi.source_provider,oi.external_variant_id,oi.name,oi.sku,oi.quantity,oi.unit_price,oi.unit_cost,oi.stock_pending,pv.id AS variant_id,pv.variant_name FROM order_items oi
    LEFT JOIN product_variants pv ON pv.user_id=oi.user_id AND pv.provider=oi.source_provider AND pv.external_variant_id=oi.external_variant_id
    WHERE oi.user_id=? AND left(oi.provider,8)='directa_' AND oi.external_order_id IN (${ids.map(()=>'?').join(',')}) ORDER BY oi.id`).bind(userId,...ids).all<Record<string,unknown>>();
  const byOrder=new Map<string,SaleItem[]>(),text=(value:unknown)=>value===null||value===undefined?null:String(value);
  for(const row of rows.results) {
    const list=byOrder.get(String(row.external_order_id))||[];
    list.push({line:String(row.external_line_id),variantId:row.variant_id===null?null:Number(row.variant_id),source:text(row.source_provider),externalVariantId:text(row.external_variant_id),name:String(row.name),variant:text(row.variant_name),sku:text(row.sku),quantity:Number(row.quantity),unitPrice:Number(row.unit_price),unitCost:Number(row.unit_cost||0),stockPending:row.stock_pending===null?null:Number(row.stock_pending)});
    byOrder.set(String(row.external_order_id),list);
  }
  return byOrder;
};
const RECORD='external_order_id,order_number,provider,source_created_at,payment_method,payment_status,total,subtotal,discount,sale_paid,source_shipping_cost,manual_commission_cost,sale_customer,sale_note';
export async function directSalesById(userId:string,ids:string[]):Promise<SaleRecord[]> {
  if(!ids.length)return [];
  const [orders,items]=await Promise.all([
    database().prepare(`SELECT ${RECORD} FROM orders WHERE user_id=? AND ${DIRECT_SQL} AND external_order_id IN (${ids.map(()=>'?').join(',')}) ORDER BY source_created_at DESC,id DESC`).bind(userId,...ids).all<Record<string,unknown>>(),
    itemsOf(userId,ids),
  ]);
  return orders.results.map(row=>({id:String(row.external_order_id),number:String(row.order_number||''),provider:String(row.provider),createdAt:String(row.source_created_at),payment:row.payment_method?String(row.payment_method):null,total:Number(row.total),subtotal:Number(row.subtotal),discount:Number(row.discount||0),pending:row.payment_status==='pending',paid:row.payment_status==='pending'?Number(row.sale_paid||0):null,shipping:Number(row.source_shipping_cost||0),commission:Number(row.manual_commission_cost||0),customer:row.sale_customer?String(row.sale_customer):null,note:row.sale_note?String(row.sale_note):null,items:items.get(String(row.external_order_id))||[]}));
}

export type SaleFilter={query:string;provider:string;since:string|null;until:string|null;owed:boolean};
export const SALES_PAGE=20;
export async function findDirectSales(userId:string,filter:SaleFilter,page=1) {
  const number=/^v?\s*-?\s*(\d{1,6})$/i.exec(filter.query.trim()),search=orderSearch(number?'':filter.query);
  const where=[`o.user_id=? AND left(o.provider,8)='directa_'`],binds:unknown[]=[userId];
  if(number){where.push('o.order_number=?');binds.push(`V-${Number(number[1])}`);}
  else if(search.binds.length){where.push(`(${search.sql} OR strpos(lower(COALESCE(o.sale_note,'')),lower(?))>0)`);binds.push(...search.binds,filter.query.trim());}
  if(filter.provider){where.push('o.provider=?');binds.push(filter.provider);}
  if(filter.since){where.push('o.source_created_at>=?');binds.push(filter.since);}
  if(filter.until){where.push('o.source_created_at<?');binds.push(filter.until);}
  if(filter.owed)where.push("o.payment_status='pending'");
  const sql=where.join(' AND '),current=Math.max(1,Math.floor(page));
  const [count,rows]=await Promise.all([
    database().prepare(`SELECT COUNT(*) AS total,COALESCE(SUM(o.total),0) AS amount FROM orders o WHERE ${sql}`).bind(...binds).first<{total:number;amount:number}>(),
    database().prepare(`SELECT o.id,o.external_order_id FROM orders o WHERE ${sql} ORDER BY o.source_created_at DESC,o.id DESC LIMIT ? OFFSET ?`).bind(...binds,SALES_PAGE,(current-1)*SALES_PAGE).all<{id:number;external_order_id:string}>(),
  ]);
  return {total:Number(count?.total||0),amount:Number(count?.amount||0),rows:rows.results.map(row=>({cursor:Number(row.id),id:row.external_order_id}))};
}

// Lo que te deben, de la más vieja a la más nueva.
export async function owedSales(userId:string,limit=200) {
  const rows=await database().prepare(`SELECT external_order_id FROM orders WHERE user_id=? AND ${DIRECT_SQL} AND payment_status='pending' ORDER BY source_created_at,id LIMIT ?`).bind(userId,limit).all<{external_order_id:string}>();
  return (await directSalesById(userId,rows.results.map(row=>row.external_order_id))).reverse();
}
export async function saleCustomers(userId:string) {
  const rows=await database().prepare(`SELECT sale_customer AS name,MAX(source_created_at) AS last FROM orders WHERE user_id=? AND ${DIRECT_SQL} AND sale_customer IS NOT NULL GROUP BY sale_customer ORDER BY last DESC LIMIT 200`).bind(userId).all<{name:string}>();
  return rows.results.map(row=>row.name);
}

// Unidades vendidas por fuera que falta descontar en cada tienda. store: el stock que tiene hoy la tienda.
export async function pendingStock(userId:string) {
  const rows=await database().prepare(`SELECT pv.id,pv.provider,p.name,pv.variant_name,pv.sku,COALESCE(pv.source_stock,pv.stock) AS store,SUM(oi.stock_pending) AS units FROM order_items oi
    JOIN product_variants pv ON pv.user_id=oi.user_id AND pv.provider=oi.source_provider AND pv.external_variant_id=oi.external_variant_id
    JOIN products p ON p.user_id=pv.user_id AND p.provider=pv.provider AND p.external_product_id=pv.external_product_id
    WHERE oi.user_id=? AND oi.stock_pending>0 AND pv.stock IS NOT NULL GROUP BY pv.id,p.name ORDER BY pv.provider DESC,p.name,pv.variant_name`).bind(userId).all<{id:number;provider:string;name:string;variant_name:string|null;sku:string|null;store:number;units:number}>();
  return rows.results.map(row=>({variantId:Number(row.id),provider:row.provider,name:row.name,variant:row.variant_name,sku:row.sku,store:Number(row.store),units:Number(row.units),leave:Math.max(0,Number(row.store)-Number(row.units))}));
}
export async function stockDiscounted(userId:string,variantIds:number[]) {
  if(!variantIds.length)return;
  const marks=variantIds.map(()=>'?').join(','),rows=(await database().prepare(`SELECT provider,external_variant_id AS variant FROM product_variants WHERE user_id=? AND id IN (${marks})`).bind(userId,...variantIds).all<Touched>()).results;
  await database().batch(stockStatements(userId,rows,rows.map(row=>database().prepare('UPDATE order_items SET stock_pending=0 WHERE user_id=? AND source_provider=? AND external_variant_id=? AND stock_pending>0').bind(userId,row.provider,row.variant))));
}

const removeStatements=(userId:string,provider:string,id:string|null):Statement[]=>['order_item_cost_overrides','order_items','orders'].map(table=>database().prepare(`DELETE FROM ${table} WHERE user_id=? AND provider=?${id?' AND external_order_id=?':''}`).bind(userId,provider,...(id?[id]:[])));
// Borra una venta: el stock de Rentia vuelve a ser el que informó la tienda.
export async function deleteDirectSale(userId:string,id:string) {
  const sale=(await directSalesById(userId,[id]))[0];
  if(!sale)return false;
  await database().batch(stockStatements(userId,touchedOf(sale.items),removeStatements(userId,sale.provider,id)));
  return true;
}
// Un canal con todo lo suyo: sus ventas sueltas y, por la clave foránea, sus totales por día.
export async function deleteChannel(userId:string,channel:{id:number;provider:string}) {
  const items=(await database().prepare("SELECT DISTINCT source_provider AS provider,external_variant_id AS variant FROM order_items WHERE user_id=? AND provider=? AND stock_pending>0").bind(userId,channel.provider).all<Touched>()).results;
  await database().batch(stockStatements(userId,items,[...removeStatements(userId,channel.provider,null),database().prepare('DELETE FROM physical_stores WHERE user_id=? AND id=?').bind(userId,channel.id)]));
}
