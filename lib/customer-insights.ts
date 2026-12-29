// Perfil de clientes del período: quiénes compran (nuevos o recurrentes), desde dónde, cómo
// pagan y reciben, y cuándo compran. Todo con órdenes pagas y no canceladas.
export type CustomerOrder={
  provider:string;customerKey:string|null;firstOrderAt:string|null;province:string|null;city:string|null;
  shippingMethod:string|null;paymentMethod:string|null;paymentType:string|null;installments:number|null;
  createdAt:string;total:number;storefront:string|null;
  // Lo que dejó la venta antes de publicidad; null si le falta algún costo.
  profit?:number|null;
};
import { countProvinces } from './provinces';
import {paymentMethodLabel} from './payment-methods';
import { customerGeo } from './customer-geo';
import type { matchCity } from './argentina-map';
import { shippingName } from './shipping-names';

export type Share={name:string;orders:number;revenue:number;share:number};

const PAYMENT_LABELS:Record<string,string>={
  credit_card:'Tarjeta de crédito',debit_card:'Tarjeta de débito',prepaid_card:'Tarjeta prepaga',
  ticket:'Efectivo (Rapipago, Pago Fácil)',cash:'Efectivo',atm:'Efectivo',bank_transfer:'Transferencia',wire_transfer:'Transferencia',transfer:'Transferencia',
  account_money:'Dinero en cuenta',digital_currency:'Dinero en cuenta',digital_wallet:'Billetera virtual',consumer_credits:'Cuotas sin tarjeta',
};
// Desde qué se compró, según lo que informa Tiendanube ("mobile" es la tienda abierta en el celular, no una app).
const DEVICE_LABELS:Record<string,string>={mobile:'Desde el celular',store:'Desde la computadora',meli:'Mercado Libre (desde Tiendanube)',pos:'Punto de venta',api:'Otra app',form:'Cargada a mano'};
const WEEKDAYS=['Lunes','Martes','Miércoles','Jueves','Viernes','Sábado','Domingo'];

export function paymentLabel(order:Pick<CustomerOrder,'paymentType'|'paymentMethod'>) {
  const type=(order.paymentType||'').toLowerCase();
  if(PAYMENT_LABELS[type])return PAYMENT_LABELS[type];
  const method=(order.paymentMethod||'').trim();
  if(!method)return 'Sin dato';
  if(/pago[-_ ]?nube|nuvem/i.test(method))return 'Pago Nube';
  if(/mercado[-_ ]?pago/i.test(method))return 'Mercado Pago (no informa con qué)';
  if(/mercado[-_ ]?libre/i.test(method))return 'Mercado Libre';
  if(/transfer|deposito|depósito/i.test(method))return 'Transferencia';
  if(/efectivo|cash|contra ?entrega/i.test(method))return 'Efectivo';
  return paymentMethodLabel(method);
}

// Hora local de Argentina (UTC−3, sin horario de verano).
export function argentinaSlot(iso:string) {
  const time=Date.parse(iso);
  if(Number.isNaN(time))return null;
  const local=new Date(time-3*60*60*1000);
  return {weekday:(local.getUTCDay()+6)%7,hour:local.getUTCHours()};
}

function ranked(orders:CustomerOrder[],key:(order:CustomerOrder)=>string|null,limit:number):Share[] {
  const groups=new Map<string,{orders:number;revenue:number}>();
  let known=0;
  for(const order of orders) {
    const name=key(order);
    if(!name)continue;
    known++;
    const group=groups.get(name)||{orders:0,revenue:0};
    group.orders++;group.revenue+=order.total;groups.set(name,group);
  }
  const rows=[...groups.entries()].map(([name,group])=>({name,...group,share:known?group.orders/known:0})).sort((a,b)=>b.orders-a.orders||b.revenue-a.revenue);
  if(rows.length<=limit)return rows;
  const rest=rows.slice(limit-1);
  return [...rows.slice(0,limit-1),{name:'Otros',orders:rest.reduce((sum,row)=>sum+row.orders,0),revenue:rest.reduce((sum,row)=>sum+row.revenue,0),share:rest.reduce((sum,row)=>sum+row.share,0)}];
}

// Lo que facturó y dejó un grupo de ventas. profit suma solo las que tienen todos sus costos (known).
export type SaleGroup={orders:number;revenue:number;profit:number;known:number;knownRevenue:number};
export function saleGroup(orders:Array<Pick<CustomerOrder,'total'|'profit'>>):SaleGroup {
  const known=orders.filter(order=>typeof order.profit==='number');
  return {orders:orders.length,revenue:orders.reduce((sum,order)=>sum+order.total,0),profit:known.reduce((sum,order)=>sum+order.profit!,0),known:known.length,knownRevenue:known.reduce((sum,order)=>sum+order.total,0)};
}

// Nuevo: hizo su primera compra en el período. Volvió: hizo en el período una compra que no era la primera. Quien compró por
// primera vez y repitió dentro del mismo período está en los dos.
export function customerCounts(orders:CustomerOrder[],periodStart:string) {
  const identified=orders.filter(order=>order.customerKey);
  const keys=(list:CustomerOrder[])=>new Set(list.map(order=>order.customerKey!));
  // La primera compra se reconoce por la fecha; si dos órdenes son del mismo instante, cuenta una sola.
  const seen=new Set<string>(),isFirst=(order:CustomerOrder)=>{
    const first=Boolean(order.firstOrderAt&&order.firstOrderAt>=periodStart&&order.createdAt===order.firstOrderAt&&!seen.has(order.customerKey!));
    if(first)seen.add(order.customerKey!);
    return first;
  };
  const first:CustomerOrder[]=[],again:CustomerOrder[]=[];
  for(const order of identified)(isFirst(order)?first:again).push(order);
  const total=keys(identified).size,newKeys=keys(first),returned=keys(again);
  return {
    total,newCount:newKeys.size,returningCount:returned.size,both:[...returned].filter(key=>newKeys.has(key)).length,
    ordersPerCustomer:total?identified.length/total:0,
    revenuePerCustomer:total?identified.reduce((sum,order)=>sum+order.total,0)/total:0,
    first:saleGroup(first),again:saleGroup(again),
  };
}

export function customerInsights(orders:CustomerOrder[],periodStart:string,find?:typeof matchCity) {
  const identified=orders.filter(order=>order.customerKey);
  const channels=[...new Set(orders.map(order=>order.provider))].map(provider=>({provider,...saleGroup(orders.filter(order=>order.provider===provider))})).sort((left,right)=>right.orders-left.orders);

  const heat=Array.from({length:7},()=>Array.from({length:24},()=>({orders:0,revenue:0})));
  for(const order of orders){const slot=argentinaSlot(order.createdAt);if(slot){heat[slot.weekday][slot.hour].orders++;heat[slot.weekday][slot.hour].revenue+=order.total;}}
  const days=heat.map((hours,index)=>({name:WEEKDAYS[index],orders:hours.reduce((total,hour)=>total+hour.orders,0),revenue:hours.reduce((total,hour)=>total+hour.revenue,0)}));
  const hours=Array.from({length:24},(_,hour)=>({hour,orders:heat.reduce((total,day)=>total+day[hour].orders,0)}));

  const installments=ranked(orders.filter(order=>order.installments!==null&&order.installments>0),order=>order.installments===1?'1 pago':`${order.installments} cuotas`,8);
  return {
    totals:{orders:orders.length,revenue:orders.reduce((total,order)=>total+order.total,0),identifiedOrders:identified.length,coverage:orders.length?identified.length/orders.length:0},
    customers:customerCounts(orders,periodStart),
    channels,
    provinces:ranked(orders,order=>order.province,10),
    // Cuántas provincias distintas (de las 24), para "vendí en 18 provincias".
    provinceCount:countProvinces(orders.map(order=>order.province)),
    cities:ranked(orders,order=>order.city&&order.province?`${order.city} (${order.province})`:order.city,10),
    shipping:ranked(orders,order=>shippingName(order.shippingMethod),8),
    payments:ranked(orders,order=>paymentLabel(order)==='Sin dato'?null:paymentLabel(order),8),
    installments,
    devices:ranked(orders.filter(order=>order.provider==='tiendanube'),order=>order.storefront?DEVICE_LABELS[order.storefront]||order.storefront:null,6),
    heat,days,hours,
    // Todas las provincias y ciudades (sin cortar en "Otros"), para el mapa.
    geo:customerGeo(orders,find),
  };
}
