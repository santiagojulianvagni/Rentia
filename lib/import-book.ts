import {isRecovered,lineCosts,paymentArs,paymentName,type ImportRecord} from './imports';
import type {XlsxCell,XlsxSheet} from './xlsx-file';

// El Excel de Importaciones: una hoja con cada producto y lo que salió, y otra con todos los pagos. say traduce los
// textos fijos; los nombres quedan como los escribió la tienda.
const money=(value:number|null|undefined):XlsxCell=>value===null||value===undefined?null:{value:Math.round(value*100)/100,format:'money'};
const dollars=(value:number|null|undefined):XlsxCell=>value===null||value===undefined?null:{value:Math.round(value*100)/100,format:'cents'};
const day=(value:string|null|undefined)=>value?new Date(Number(value.slice(0,4)),Number(value.slice(5,7))-1,Number(value.slice(8,10))):null;

export function importBook(imports:ImportRecord[],input:{usdRate:number|null;product:(variantId:number)=>{name:string;sku:string|null}|undefined},say:(text:string)=>string):XlsxSheet[] {
  const {usdRate}=input;
  return [
    {name:say('Importaciones'),headers:['Importación','Estado','Producto','SKU','Unidades','No se pueden vender','Llegada','Cobra el proveedor (US$)','Costo por unidad (US$)','Costo por unidad ($)','Costo total ($)','Costo usado en el producto ($)','Vale desde'].map(say),
      rows:imports.flatMap(item=>{const costs=lineCosts(item,usdRate);return item.lines.map((line,index)=>{const product=line.variantId!==null?input.product(line.variantId):undefined,used=line.variantId!==null?item.applied[String(line.variantId)]:undefined;return [item.name,say(item.planned?'En evaluación':item.received?'Recibida':'En camino'),product?.name||line.name||null,product?.sku||null,line.units,line.lost||null,day(item.receivedOn||item.arrivalDate),dollars(line.price),dollars(costs[index].unitUsd),money(costs[index].unitArs),money(costs[index].totalArs),money(used?.cost),day(used?.from)] satisfies XlsxCell[];});})},
    {name:say('Pagos'),headers:['Importación','Pago','Moneda','Monto','Vence','Pagado','Pagado el','Dólar de ese día','En pesos','Es costo'].map(say),
      rows:imports.flatMap(item=>item.payments.map(payment=>[item.name,payment.label?.trim()||say(paymentName(payment)),payment.currency==='USD'?say('Dólares'):say('Pesos'),dollars(payment.amount),day(payment.date),say(payment.paid?'Sí':'No'),day(payment.paid?payment.paidOn:null),payment.paid&&payment.rate?money(payment.rate):null,money(paymentArs(payment,usdRate)),say(isRecovered(payment,item)?'No':'Sí')] satisfies XlsxCell[]))},
  ];
}
