import type { XlsxCell, XlsxSheet } from './xlsx-file';
import { salesChannelLabel } from './sales-channels';

// El Excel de facturas para el contador: un renglón por comprobante emitido, con el IVA separado por alícuota, y una hoja
// con los totales. Las notas de crédito van en negativo para que las sumas den directo. Los importes entran en centavos.
export type InvoiceLineOut={date:string;kind:'factura'|'nota_credito';letter:'B'|'C';pointOfSale:number;number:number;provider:string;order:string;description:string;netCents:number;ivaCents:number;totalCents:number;iva:Array<{rate:number;base:number;amount:number}>;cae:string|null;caeDue:string|null;related:string|null};
const money=(cents:number|null|undefined):XlsxCell=>cents===null||cents===undefined?null:{value:Math.round(cents)/100,format:'cents'};
const day=(value:string|null)=>{if(!value)return null;const iso=value.length===8?`${value.slice(0,4)}-${value.slice(4,6)}-${value.slice(6,8)}`:value,[year,month,date]=iso.split('-').map(Number);return new Date(year,month-1,date);};
const percent=(rate:number)=>`${String(rate).replace('.',',')} %`;

export function invoiceBook(items:InvoiceLineOut[],info:{store:string;cuit:string;period:string;channel:string},say:(text:string)=>string):XlsxSheet[] {
  const list=[...items].sort((a,b)=>a.date.localeCompare(b.date)||a.letter.localeCompare(b.letter)||a.kind.localeCompare(b.kind)||a.number-b.number),sign=(item:InvoiceLineOut)=>item.kind==='factura'?1:-1;
  const rates=[...new Set(list.flatMap(item=>item.iva.map(bucket=>bucket.rate)))].sort((a,b)=>b-a),withIva=list.some(item=>item.letter==='B');
  const bucket=(item:InvoiceLineOut,rate:number)=>item.iva.find(entry=>entry.rate===rate);
  const rows=list.map(item=>[day(item.date),say(item.kind==='factura'?`Factura ${item.letter}`:`Nota de crédito ${item.letter}`),String(item.pointOfSale).padStart(5,'0'),String(item.number).padStart(8,'0'),item.order,say(salesChannelLabel(item.provider)),item.description,
    ...(withIva?[money(sign(item)*item.netCents),...rates.map(rate=>{const found=bucket(item,rate);return found?money(sign(item)*found.amount):null;}),money(sign(item)*item.ivaCents)]:[]),money(sign(item)*item.totalCents),item.cae,day(item.caeDue),item.related] satisfies XlsxCell[]);
  const sum=(pick:(item:InvoiceLineOut)=>number,from=list)=>from.reduce((total,item)=>total+pick(item),0),invoices=list.filter(item=>item.kind==='factura'),notes=list.filter(item=>item.kind==='nota_credito');
  const summary:XlsxCell[][]=[[say('Facturas'),invoices.length,money(sum(item=>item.totalCents,invoices))],[say('Notas de crédito'),notes.length,money(-sum(item=>item.totalCents,notes))],[say('Total facturado'),list.length,money(sum(item=>sign(item)*item.totalCents))],[],
    ...(withIva?[[say('Neto sin IVA'),null,money(sum(item=>sign(item)*item.netCents))],...rates.map(rate=>[say('IVA {0}').replace('{0}',percent(rate)),null,money(sum(item=>sign(item)*(bucket(item,rate)?.amount||0)))] as XlsxCell[]),[say('IVA total'),null,money(sum(item=>sign(item)*item.ivaCents))],[]]:[]),
    [say('Razón social'),info.store],['CUIT',info.cuit],[say('Período'),info.period],...(info.channel?[[say('Canal'),info.channel]]:[])];
  return [{name:say('Comprobantes'),headers:[...['Fecha','Comprobante','Punto de venta','Número','Venta','Canal','Productos'].map(say),...(withIva?[say('Neto sin IVA'),...rates.map(rate=>say('IVA {0}').replace('{0}',percent(rate))),say('IVA total')]:[]),...['Total','CAE','Vencimiento del CAE','Anula a'].map(say)],rows},
    {name:say('Resumen'),headers:['Concepto','Cantidad','Monto'].map(say),rows:summary,bold:[2]}];
}
