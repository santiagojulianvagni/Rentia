import type { StatementLine } from './income-statement';
import { lineShare } from './income-statement';
import type { ChannelResult, ReportNote } from './report-view';
import type { XlsxCell, XlsxSheet } from './xlsx-file';

// El Excel de Informes: una hoja por tema y un dato por celda, para poder sumar y filtrar. Los montos van en pesos.
// say traduce los textos fijos; los nombres de productos y campañas quedan como están.
export type ReportBook={
  title:string;store:string;period:string;previousPeriod:string|null;channel:string;notes:ReportNote[];taxPending:boolean;
  lines:StatementLine[];previousLines:StatementLine[]|null;orders:number;previousOrders:number|null;
  days:Array<{date:string;orders:number;revenue:number;profit:number;ads:number}>;withAds:boolean;
  channels:ChannelResult[];ads:number;fixed:number;net:number;
  products:Array<{name:string;sku:string|null;channel:string;units:number;orders:number;revenue:number;costs:number;profit:number;margin:number;complete:boolean;stock:number|null}>;
  campaigns:Array<{name:string;platform:string;spend:number;revenue:number;roas:number;profit:number|null}>;
  refunds:Array<{date:string;order:string;channel:string;state:string;amount:number|null}>;
};
const pesos=(value:number|null|undefined):XlsxCell=>value===null||value===undefined?null:{value:Math.round(value*100)/100,format:'money'};
const ratio=(value:number|null):XlsxCell=>value===null?null:{value:Math.round(value*10000)/10000,format:'percent'};
const day=(value:string)=>{const [year,month,date]=value.slice(0,10).split('-').map(Number);return new Date(year,month-1,date);};

export function reportBook(data:ReportBook,say:(text:string)=>string):XlsxSheet[] {
  const revenue=data.lines.find(line=>line.key==='revenue')?.amount||0,before=new Map((data.previousLines||[]).map(line=>[line.key,line.amount]));
  const previous=Boolean(data.previousLines);
  const cell=(key:string,value:number):XlsxCell=>data.taxPending&&key==='taxes'?say('Sin confirmar'):pesos(value);
  const rows:XlsxCell[][]=data.lines.map(line=>[say(line.label),cell(line.key,line.amount),data.taxPending&&line.key==='taxes'?null:ratio(lineShare(line,revenue)),...(previous?[cell(line.key,before.get(line.key)||0),data.taxPending&&line.key==='taxes'?null:pesos(line.amount-(before.get(line.key)||0))]:[])]);
  const bold=data.lines.flatMap((line,index)=>line.kind==='cost'?[]:[index]);
  rows.push([say('Órdenes'),data.orders,null,...(previous?[data.previousOrders,data.orders-(data.previousOrders||0)]:[])],[],
    [say('Tienda'),data.store],[say('Período'),data.period],...(previous&&data.previousPeriod?[[say('Comparado con'),data.previousPeriod]]:[]),[say('Canal'),say(data.channel)]);
  if(data.notes.length)rows.push([],[say('Tené en cuenta')],...data.notes.map(note=>[say(note.text)]));
  const book:XlsxSheet[]=[{name:say('Resumen'),headers:['Concepto','Monto','% de facturación',...(previous?['Período anterior','Cambio']:[])].map(say),rows,bold}];
  book.push({name:say('Día por día'),headers:['Fecha','Órdenes','Facturación',...(data.withAds?['Publicidad','Ganancia']:['Lo que dejó'])].map(say),rows:data.days.map(row=>[day(row.date),row.orders,pesos(row.revenue),...(data.withAds?[pesos(row.ads)]:[]),pesos(row.profit)])});
  if(data.channels.length>1)book.push({name:say('Canales'),headers:['Canal','Órdenes','Facturación','Costos','Lo que dejó'].map(say),bold:[data.channels.length+2],rows:[...data.channels.map(row=>[say(row.label),row.orders,pesos(row.revenue),pesos(row.costs),pesos(row.left)]),
    [say('Publicidad'),null,null,null,pesos(-data.ads)],[say('Costos fijos'),null,null,null,pesos(-data.fixed)],[say('Ganancia real'),null,null,null,pesos(data.net)]]});
  if(data.products.length)book.push({name:say('Productos'),headers:['Producto','SKU','Canal','Unidades','Órdenes','Facturación','Costos','Lo que dejó (antes de publicidad)','Margen','Costos completos','Stock actual'].map(say),
    rows:data.products.map(row=>[row.name,row.sku,say(row.channel),row.units,row.orders,pesos(row.revenue),pesos(row.costs),pesos(row.profit),ratio(row.margin/100),say(row.complete?'Sí':'No'),row.stock])});
  if(data.campaigns.length)book.push({name:say('Campañas'),headers:['Campaña','Plataforma','Inversión','Ventas que informa la plataforma','ROAS','Ganancia estimada'].map(say),
    rows:data.campaigns.map(row=>[row.name,row.platform,pesos(row.spend),pesos(row.revenue),Math.round(row.roas*100)/100,pesos(row.profit)])});
  if(data.refunds.length)book.push({name:say('Reclamos y reembolsos'),headers:['Fecha','Orden','Canal','Estado','Monto'].map(say),rows:data.refunds.map(row=>[day(row.date),row.order,say(row.channel),say(row.state),pesos(row.amount)])});
  return book;
}
