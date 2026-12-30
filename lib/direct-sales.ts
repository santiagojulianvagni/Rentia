import { CHANNEL_KIND_LABELS, isChannelKind, type ChannelKind } from './own-channels';

// Ventas sueltas de un canal propio (WhatsApp, un local, por mayor…), cargadas a mano. Se guardan como órdenes con
// provider 'directa_<tipo>' (el primer canal de ese tipo) o 'directa_<tipo>_<número>'.
export const DIRECT_PAYMENTS=['transferencia','efectivo','mercadopago','tarjeta'] as const;
export type DirectPayment=typeof DIRECT_PAYMENTS[number];
export const DIRECT_PAYMENT_LABELS:Record<DirectPayment,string>={transferencia:'Transferencia',efectivo:'Efectivo',mercadopago:'Mercado Pago',tarjeta:'Tarjeta'};
export const directPaymentOf=(label:string|null|undefined):DirectPayment|null=>DIRECT_PAYMENTS.find(item=>DIRECT_PAYMENT_LABELS[item]===label)??null;
// Con transferencia o efectivo no hay comisión de cobro.
export const paymentHasFee=(payment:DirectPayment)=>payment==='mercadopago'||payment==='tarjeta';

export const isDirectProvider=(provider:string)=>provider.startsWith('directa_');
export function directKindOf(provider:string):ChannelKind|null {
  const kind=isDirectProvider(provider)?provider.slice(8).split('_')[0]:'';
  return isChannelKind(kind)?kind:null;
}
export const DIRECT_PROVIDER=/^directa_[a-z]{4,12}(_\d{1,12})?$/;
export const kindProvider=(kind:ChannelKind)=>`directa_${kind}`;
export const kindName=(kind:ChannelKind)=>CHANNEL_KIND_LABELS[kind];

export type SaleLine={quantity:number;unitPrice:number};
const cents=(value:number)=>Math.round(value*100)/100;
// Lo que se cobra: los productos (o el monto) menos el descuento, que nunca pasa de lo vendido.
export function saleAmounts(input:{items:SaleLine[];amount:number|null;discount:number}) {
  const subtotal=cents(input.items.length?input.items.reduce((sum,item)=>sum+item.quantity*item.unitPrice,0):input.amount||0);
  const discount=Math.min(subtotal,cents(Math.max(0,input.discount)));
  return {subtotal,discount,total:cents(subtotal-discount)};
}
// Descuento escrito como % o como monto.
export const discountAmount=(subtotal:number,value:number,percent:boolean)=>cents(percent?subtotal*Math.min(100,value)/100:Math.min(subtotal,value));

// Cuánto falta cobrar. paid null: está cobrada entera.
export const saleOwed=(sale:{total:number;paid:number|null;pending:boolean})=>sale.pending?Math.max(0,cents(sale.total-(sale.paid||0))):0;
// Un pago más: cuánto lleva pagado y si con eso quedó saldada.
export function afterPayment(sale:{total:number;paid:number|null},amount:number) {
  const paid=cents(Math.min(sale.total,(sale.paid||0)+amount));
  return {paid,settled:paid>=sale.total-.005};
}

// Ganancia de una venta antes de guardarla: lo cobrado menos productos, envío, comisión, impuestos y costos por venta.
export function directSaleProfit(input:{total:number;productCost:number;shipping:number;commission:number;taxPercent:number;extras?:number}) {
  const taxes=input.total*Math.max(0,input.taxPercent)/100;
  const profit=input.total-input.productCost-input.shipping-input.commission-taxes-(input.extras||0);
  return {taxes,profit,margin:input.total>0?profit/input.total*100:0};
}
