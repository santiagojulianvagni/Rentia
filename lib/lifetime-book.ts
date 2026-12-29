import type {CustomerWorth} from './lifetime';
import type {XlsxCell, XlsxSheet} from './xlsx-file';

// El Excel de "Cuánto vale un cliente": mes por mes, qué producto trae mejores clientes y cuántos volvieron. say traduce los
// textos fijos y monthName escribe el mes en el idioma elegido.
const money=(value:number|null):XlsxCell=>value===null?null:{value:Math.round(value*100)/100,format:'money'};

/** "En la primera compra", "El mismo mes", "2 meses después" o "Todavía no". Sin publicidad ese mes, null. */
export function recoveredText(row:{cost:number|null;first:number|null;recovered:number|null}) {
  if(row.cost===null||row.first===null)return null;
  return row.recovered===null?'Todavía no':row.recovered===0?'En la primera compra':row.recovered===1?'El mismo mes':row.recovered===2?'1 mes después':`${row.recovered-1} meses después`;
}
export const offsetText=(offset:number)=>offset===0?'Mismo mes':offset===1?'1 mes después':`${offset} meses después`;

export function lifetimeBook(data:CustomerWorth,say:(text:string)=>string,monthName:(month:string)=>string):XlsxSheet[] {
  const width=Math.max(0,...data.cohorts.map(cohort=>cohort.months.length)),offsets=Array.from({length:width},(_,offset)=>offset);
  return [
    {name:say('Mes por mes'),headers:['Mes','Clientes nuevos','Publicidad del mes','Te costó cada uno','Te dejó la primera compra','Te dejó después','Te queda por cliente','Cuándo recuperaste la publicidad'].map(say),
      rows:data.months.map(row=>{const when=recoveredText(row);return [monthName(row.month),row.customers,money(row.spend),money(row.cost),money(row.first),money(row.later),money(row.left),when?say(when):null] satisfies XlsxCell[];})},
    {name:say('Con qué entraron'),headers:['Producto','Clientes','Te dejó la primera compra','Te dejó después','Te dejó cada cliente'].map(say),rows:data.products.rows.map(row=>[row.name,row.customers,money(row.first),money(row.later),money(row.worth)] satisfies XlsxCell[])},
    {name:say('Cuántos volvieron'),headers:[say('Primera compra'),say('Clientes'),...offsets.map(offset=>say(offsetText(offset)))],rows:data.cohorts.map(cohort=>[monthName(cohort.month),cohort.customers,...offsets.map(offset=>cohort.months[offset]?.back??null)] satisfies XlsxCell[])},
  ];
}
