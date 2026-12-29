import type {ChargesExport,ChargesView} from '../server/meli-charges-view';
import {CHARGE_GROUPS,chargeName} from './meli-charges';
import {billingCategory} from './meli-billing-data';
import {invoiceState} from './meli-invoices';
import type {XlsxCell,XlsxSheet} from './xlsx-file';

// El Excel de Cargos de Mercado Libre: mes por mes, las facturas, los cargos de la factura elegida, las percepciones para
// el contador y las ventas para revisar. say traduce los textos fijos; los nombres de los cargos quedan como los manda Mercado Libre.
const money=(value:number|null):XlsxCell=>value===null?null:{value:Math.round(value*100)/100,format:'cents'};
const fromCents=(value:number|null)=>money(value===null?null:value/100);
const day=(value:string|null)=>{if(!value)return null;const [year,month,date]=value.slice(0,10).split('-').map(Number);return new Date(year,month-1,date);};
const COMPANY={ML:'Mercado Libre',MP:'Mercado Pago'};
const KINDS={iva:'IVA',iibb:'Ingresos Brutos',other:'Otras percepciones'};

export function chargesBook(view:ChargesView,detail:ChargesExport,say:(text:string)=>string,monthName:(month:string)=>string):XlsxSheet[] {
  const sheets:XlsxSheet[]=[{name:say('Mes por mes'),headers:['Mes','Ventas','Vendiste','Comisiones','Envíos','Publicidad','Se quedó Mercado Libre','De cada $ 100'].map(say),
    rows:view.months.map(row=>[monthName(row.month),row.orders,money(row.revenue),money(row.commissions),money(row.shipping),money(row.ads),money(row.total),money(row.rate)] satisfies XlsxCell[])}];
  if(view.invoices.length)sheets.push({name:say('Facturas'),headers:['Factura de','Desde','Hasta','Vence','Estado','Total','Falta pagar'].map(say),
    rows:view.invoices.map(row=>[COMPANY[row.group],day(row.from),day(row.to),day(row.expiresAt),say(invoiceState(row,view.today).chip),fromCents(row.amount),fromCents(row.unpaid)] satisfies XlsxCell[])});
  if(detail.charges.length)sheets.push({name:say('Cargos'),headers:['Fecha','Cargo','Tipo','Venta','Monto','Moneda','Factura'].map(say),
    rows:detail.charges.map(row=>[day(row.date),row.name,say(CHARGE_GROUPS[billingCategory(chargeName({name:row.name,amount:0,direction:row.type}))]),row.order,fromCents(row.type==='credit'?-row.amount:row.amount),row.currency,row.document] satisfies XlsxCell[])});
  if(detail.perceptions.length)sheets.push({name:say('Percepciones'),headers:['Factura de','Desde','Hasta','Impuesto','Detalle','Base','%','Monto','Comprobante'].map(say),
    rows:detail.perceptions.map(row=>[COMPANY[row.group],day(row.from),day(row.to),say(KINDS[row.kind]),row.name,fromCents(row.base),row.rate,fromCents(row.amount),row.document] satisfies XlsxCell[])});
  if(view.control?.rows.length)sheets.push({name:say('Para revisar'),headers:['Venta','Fecha','Restó Rentia','Te facturaron','Diferencia'].map(say),
    rows:view.control.rows.map(row=>[row.orderNumber||row.orderId,day(row.date),money(row.ours),money(row.billed),money(row.diff)] satisfies XlsxCell[])});
  return sheets;
}
