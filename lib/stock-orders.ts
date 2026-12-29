// Armar pedido (Inventario): qué comprarle a cada proveedor, ajustado a la plata que hay, y los pedidos
// que ya están en camino. Cuánto y cuándo pedir sale de lib/inventory-plan.
import type {StockLink} from './inventory-plan';
import type {PlannedPaymentInput} from './planned-payments';
import {stockParts} from './stock-packs';

export type StockOrderLine={variantId:number;name:string;units:number;unitCost:number;dailyUnits:number};
export type StockOrder={id:number;supplier:string|null;lines:StockOrderLine[];orderedAt:string;expectedAt:string|null;receivedAt:string|null;paymentId:number|null};
export type StockOrderInput={supplier:string|null;expectedAt:string|null;lines:StockOrderLine[]};
// leadDays: cuánto tarda en llegar ese producto (null = el tiempo general de la tienda).
export type ProductSupplier={variantId:number;supplier:string|null;boxSize:number;leadDays:number|null};
export type Incoming={variantId:number;units:number};
export const MAX_BOX=100_000;
export const MAX_ORDER_UNITS=1_000_000;
export const MAX_ORDER_LINES=500;
export const MAX_ORDERS_AT_ONCE=50;
// Pedidos guardados por tienda como máximo (los recibidos más viejos se borran solos).
export const MAX_STOCK_ORDERS=500;

// Unidades en camino: pedidos sin recibir y compras de Importaciones que todavía no llegaron. Una
// importación cuenta si ya se pagó algo o tiene fecha de llegada; si esa fecha pasó hace más de un mes
// y nadie la marcó, no cuenta (si no, el producto no se volvería a sugerir nunca). Lo que se está evaluando tampoco.
type ImportLike={lines:Array<{variantId:number|null;units:number}>;arrivalDate:string|null;received:boolean;planned?:boolean;payments:Array<{paid:boolean}>};
const IMPORT_GRACE_DAYS=30;
const dayBefore=(day:string,days:number)=>new Date(Date.parse(`${day}T00:00:00Z`)-days*86_400_000).toISOString().slice(0,10);
export function incomingUnits(orders:StockOrder[],imports:ImportLike[],today:string):Incoming[] {
  const total=new Map<number,number>(),oldest=dayBefore(today,IMPORT_GRACE_DAYS);
  const add=(id:number,units:number)=>{if(units>0)total.set(id,(total.get(id)||0)+units);};
  for(const order of orders)if(!order.receivedAt)for(const line of order.lines)add(line.variantId,line.units);
  for(const item of imports){
    if(item.received||item.planned)continue;
    if(item.arrivalDate?item.arrivalDate>=oldest:item.payments.some(payment=>payment.paid))for(const line of item.lines)if(line.variantId!==null)add(line.variantId,Number(line.units)||0);
  }
  return [...total].map(([variantId,units])=>({variantId,units}));
}

// Lo que viene de un pack o combo suma al producto del que sale (20 packs x4 en camino = 80 unidades).
export function incomingByProduct(rows:Array<{variant_id:number}>,links:StockLink[],incoming:Incoming[]) {
  const parts=stockParts(rows,links),total=new Map<number,number>();
  for(const item of incoming)for(const part of parts.get(item.variantId)||[{variantId:item.variantId,units:1}])total.set(part.variantId,(total.get(part.variantId)||0)+item.units*part.units);
  return total;
}

export const toBoxes=(units:number,box:number)=>Math.max(0,Math.ceil(units/Math.max(1,box)-1e-9))*Math.max(1,box);

// Con un tope de plata: se reparte para que lo que se vende dure parejo, empezando por lo que se queda sin
// stock antes. Siempre en cajas enteras y sin pasar lo sugerido. stock es lo que hay más lo que viene. Lo
// que no se vende queda para el final. Los productos sin costo no se pueden contar: no entran.
export type BudgetItem={id:number;cost:number;rate:number;stock:number;units:number;box:number};
export function fitBudget(items:BudgetItem[],budget:number) {
  const result=new Map<number,number>(items.map(item=>[item.id,0]));
  const usable=items.filter(item=>item.cost>0&&item.units>0),selling=usable.filter(item=>item.rate>0);
  const need=(item:BudgetItem,days:number)=>Math.min(item.units,toBoxes(item.rate*days-item.stock,item.box));
  const cost=(days:number)=>selling.reduce((sum,item)=>sum+need(item,days)*item.cost,0);
  let low=0,high=selling.reduce((max,item)=>Math.max(max,(item.stock+item.units+item.box)/item.rate),0);
  if(cost(high)<=budget)low=high;
  else for(let step=0;step<60;step++){const middle=(low+high)/2;if(cost(middle)<=budget)low=middle;else high=middle;}
  let left=budget;
  for(const item of selling){const units=need(item,low);result.set(item.id,units);left-=units*item.cost;}
  // Lo que sobró: de a una caja, a lo que menos días cubre.
  const days=(item:BudgetItem)=>(item.stock+result.get(item.id)!)/item.rate;
  for(let step=0;step<5000;step++){
    let best:BudgetItem|null=null;
    for(const item of selling){const next=Math.min(item.box,item.units-result.get(item.id)!);if(next>0&&next*item.cost<=left+1e-6&&(!best||days(item)<days(best)))best=item;}
    if(!best)break;
    const next=Math.min(best.box,best.units-result.get(best.id)!);
    result.set(best.id,result.get(best.id)!+next);left-=next*best.cost;
  }
  for(const item of usable.filter(item=>item.rate<=0)){
    const units=Math.min(item.units,Math.floor((left+1e-6)/(item.cost*item.box))*item.box);
    if(units>0){result.set(item.id,units);left-=units*item.cost;}
  }
  return result;
}

const num=(value:number)=>Math.round(value).toLocaleString('es-AR');
// Texto para mandarle al proveedor: sin precios (son los costos de la tienda).
export function orderMessage(lines:Array<{name:string;sku:string|null;units:number;box:number}>) {
  const units=lines.reduce((sum,line)=>sum+line.units,0);
  return ['Hola, ¿cómo estás? Te paso el pedido:','',...lines.map(line=>`• ${num(line.units)} u.${line.box>1&&line.units%line.box===0?` (${num(line.units/line.box)} ${line.units===line.box?'caja':'cajas'} de ${num(line.box)})`:''} · ${line.name}${line.sku?` · SKU ${line.sku}`:''}`),'',`Total: ${num(units)} ${units===1?'unidad':'unidades'}.`,'¿Me confirmás precio y cuándo llega? ¡Gracias!'].join('\n');
}

// El pago del pedido para el Cashflow: un solo pago por proveedor. dailyUnits resume el ritmo de todos los
// productos pesado por su costo, así el calendario sabe cuánta plata de mercadería cubre por día. Sin
// costos cargados no hay nada que anotar (null).
export function orderPayment(order:StockOrderInput,date:string):PlannedPaymentInput|null {
  const priced=order.lines.filter(line=>line.unitCost>0&&line.units>0);
  const amount=priced.reduce((sum,line)=>sum+line.units*line.unitCost,0),units=priced.reduce((sum,line)=>sum+line.units,0);
  if(!(amount>0))return null;
  const daily=priced.reduce((sum,line)=>sum+line.dailyUnits*line.unitCost,0)*units/amount;
  const who=order.supplier||(order.lines.length===1?order.lines[0].name:'mercadería');
  return {name:`Pedido · ${who.trim().slice(0,80)} (${num(units)} u.)`,amount:Math.round(amount*100)/100,date,variantId:order.lines.length===1?order.lines[0].variantId:null,units,dailyUnits:daily>0?Math.round(daily*10000)/10000:null};
}
export const orderTotal=(order:Pick<StockOrder,'lines'>)=>order.lines.reduce((sum,line)=>sum+line.units*Math.max(0,line.unitCost),0);
