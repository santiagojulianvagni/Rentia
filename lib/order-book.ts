import type { XlsxCell, XlsxSheet } from './xlsx-file';
import { salesChannelLabel, type OrderCounting } from './sales-channels';
import { orderPaymentLabel } from './order-status';
import { KIND_LABELS, paymentKind } from './payment-costs';
import { paymentMethodLabel } from './payment-methods';
import { argentinaDay } from './local-date';

// El Excel de Órdenes: un renglón por orden y un dato por celda, más una hoja con la cuenta del total. say traduce los
// textos fijos; los nombres de productos, campañas y anuncios quedan como están.
export type ExportOrder={number:string;at:string;provider:string;status:string;counting:OrderCounting;items:string;units:number;method:string|null;type:string|null;installments:number|null;arrival:string|null;campaign:string|null;ad:string|null;currency:string;total:number;costs:number[]|null;profit:number|null;ads:number|null};
const COUNTS:Record<OrderCounting,string>={counted:'Sí',refund:'No, se devolvió',unpaid:'No, falta cobrarla','not-concreted':'No, se anuló'};
const money=(value:number|null|undefined):XlsxCell=>value===null||value===undefined?null:{value:Math.round(value*100)/100,format:'money'};
const day=(value:string)=>{const [year,month,date]=argentinaDay(value).split('-').map(Number);return new Date(year,month-1,date);};

export function orderBook(orders:ExportOrder[],info:{store:string;period:string;filter:string;query:string;split:string;aside?:number},say:(text:string)=>string):XlsxSheet[] {
  const list=[...orders].sort((a,b)=>b.at.localeCompare(a.at)),currencies=new Set(list.map(order=>order.currency)),mixed=currencies.size>1||currencies.size===1&&!currencies.has('ARS');
  const rows=list.map(order=>{
    const kind=paymentKind(order.type,order.method),method=order.method?paymentMethodLabel(order.method):'';
    return [order.number,day(order.at),say(salesChannelLabel(order.provider)),say(orderPaymentLabel({payment_status:order.status})),order.items,order.units,method?say(method):null,kind==='unknown'?null:say(KIND_LABELS[kind]),order.installments,
      order.arrival&&say(order.arrival),order.campaign,order.ad,...(mixed?[order.currency]:[]),money(order.total),...Array.from({length:5},(_,index)=>money(order.costs?.[index])),money(order.profit),money(order.ads),
      money(order.profit===null?null:order.profit-(order.ads||0)),say(COUNTS[order.counting])] satisfies XlsxCell[];
  });
  const counted=list.filter(order=>order.counting==='counted'),closed=list.filter(order=>order.counting==='refund'&&order.profit!==null);
  const sum=(items:ExportOrder[],pick:(order:ExportOrder)=>number)=>items.reduce((total,order)=>total+pick(order),0),cost=(index:number)=>money(-sum(counted,order=>order.costs?.[index]||0));
  const lost=sum(closed,order=>order.profit||0),before=sum(counted,order=>order.profit||0)+lost,ads=sum(counted,order=>order.ads||0),aside=info.aside||0;
  const summary:XlsxCell[][]=[[say('Órdenes en este archivo'),list.length],[say('Ventas cobradas'),counted.length],[],
    [say('Facturación'),money(sum(counted,order=>order.total))],[say('Costo de productos'),cost(0)],[say('Envíos'),cost(1)],[say('Comisiones'),cost(2)],[say('Impuestos'),cost(3)],[say('Gastos adicionales'),cost(4)],
    ...(lost?[[say('Pérdidas por devoluciones'),money(lost)]]:[]),[say('Antes de publicidad'),money(before)],[say('Publicidad'),money(-ads)],...(aside?[[say('Publicidad que no carga ninguna venta'),money(-aside)]]:[]),[say('Te quedó, antes de gastos fijos'),money(before-ads-aside)],[],
    [say('Tienda'),info.store],[say('Período'),info.period],[say('Filtro'),say(info.filter)],...(info.query?[[say('Búsqueda'),info.query]]:[]),...(ads||aside?[[say('Publicidad de cada venta'),say(info.split)]]:[])];
  const from=lost?10:9;
  return [{name:say('Órdenes'),headers:['Orden','Fecha','Canal','Estado','Productos','Unidades','Medio de pago','Forma de pago','Cuotas','Llegó por','Campaña','Anuncio',...(mixed?['Moneda']:[]),'Venta','Costo de productos','Envío','Comisión','Impuestos','Gastos adicionales','Antes de publicidad','Publicidad','Ganancia final','Suma a tu ganancia'].map(say),rows},
    // Con ventas en dos monedas no se pueden sumar: va solo el detalle.
    ...(currencies.size>1?[]:[{name:say('Resumen'),headers:['Concepto','Monto'].map(say),rows:summary,bold:[3,from,from+(aside?3:2)]}])];
}
