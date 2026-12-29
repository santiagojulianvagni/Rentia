import type {ArrivalReport} from './sale-origin';
import {ARRIVAL_KEYS, ARRIVAL_INFO} from './sale-origin';
import type {XlsxCell, XlsxSheet} from './xlsx-file';

// El Excel de "Por dónde llegaron": cada lado con sus campañas (lo estimado, en su columna), cada venta y el día por día.
// say traduce los textos fijos; los nombres de campañas y productos quedan como los puso la tienda.
const money=(value:number|null):XlsxCell=>value===null?null:{value:Math.round(value*100)/100,format:'money'};
const day=(date:string)=>{const [year,month,number]=date.split('-').map(Number);return new Date(year,month-1,number);};
const localDay=(iso:string)=>{const local=new Date(Date.parse(iso)-3*3600000);return new Date(local.getUTCFullYear(),local.getUTCMonth(),local.getUTCDate());};
const CHANNEL:Record<string,string>={tiendanube:'Tiendanube',shopify:'Shopify'};

export function arrivalBook(report:Pick<ArrivalReport,'rows'|'sales'|'days'>,say:(text:string)=>string):XlsxSheet[] {
  const bold:number[]=[],sides:XlsxCell[][]=[];
  for(const row of report.rows) {
    bold.push(sides.length);
    sides.push([say(row.label),null,row.orders,null,money(row.revenue),money(row.profit),money(row.spend),money(row.result),row.fresh,row.back]);
    for(const group of row.groups) {
      const fixed=group.kind==='noName'?'No dicen de qué campaña':group.kind==='manual'?'Gasto que cargaste a mano':group.name?null:'Sin nombre',ours=row.key==='social'||row.key==='known';
      sides.push([say(row.label),fixed?say(fixed):ours?say(group.name!):group.name,group.orders,group.est?.orders??null,money(group.revenue+(group.est?.revenue||0)),money(group.profit+(group.est?.profit||0)),money(group.spend),money(group.result),null,null]);
    }
  }
  const shown=ARRIVAL_KEYS.filter(key=>report.rows.some(row=>row.key===key&&row.orders>0));
  return [
    {name:say('Por dónde llegaron'),headers:['Por dónde llegaron','Campaña','Ventas','Ventas estimadas','Vendiste','Te dejaron','Gastaste en anuncios','Resultado','Gente nueva','Ya te compraban'].map(say),rows:sides,bold},
    {name:say('Cada venta'),headers:['Venta','Fecha','Canal','Por dónde llegó','Campaña','Anuncio','¿Ya te había comprado?','La primera vez llegó por','Qué llevó','Total','Te dejó'].map(say),
      rows:report.sales.map(sale=>[sale.number?`#${sale.number}`:sale.id,localDay(sale.at),CHANNEL[sale.provider]||sale.provider,say(sale.arrival.label),sale.arrival.campaign,sale.arrival.ad,sale.returning===null?null:say(sale.returning?'Sí':'No'),sale.first?say(sale.first):null,sale.what,money(sale.total),money(sale.profit)] satisfies XlsxCell[])},
    {name:say('Día por día'),headers:[say('Fecha'),...shown.map(key=>say(ARRIVAL_INFO[key].label)),say('Te dejaron'),say('Gastaste en anuncios')],
      rows:report.days.map(item=>[day(item.date),...shown.map(key=>item.orders[key]||0),money(ARRIVAL_KEYS.reduce((sum,key)=>sum+(item.profit[key]||0),0)),money(item.spend)] satisfies XlsxCell[])},
  ];
}
