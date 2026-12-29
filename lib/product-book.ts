import type { XlsxCell, XlsxSheet } from './xlsx-file';
import { salesChannelLabel } from './sales-channels';
import { COST_KEYS, type Costs, type ProductChange, type ProductGroup } from './product-profit';

// El Excel de Productos: una hoja por producto, otra por canal y otra por variante. say traduce los textos fijos; los
// nombres de los productos quedan como están.
const money=(value:number|null|undefined):XlsxCell=>value===null||value===undefined?null:{value:Math.round(value*100)/100,format:'money'};
const percent=(part:number,total:number):XlsxCell=>total>0?{value:part/total,format:'percent'}:null;
const costs=(row:Costs)=>COST_KEYS.map(key=>money(row[key]));
const COSTS=['Costo de productos','Comisión','Envío','Impuestos','Gastos adicionales'];

export function productBook(products:ProductGroup[],change:(item:ProductGroup)=>ProductChange|null,say:(text:string)=>string):XlsxSheet[] {
  const channel=(provider:string)=>say(salesChannelLabel(provider)),total=(pick:(item:ProductGroup)=>number)=>money(products.reduce((sum,item)=>sum+pick(item),0));
  const revenue=products.reduce((sum,item)=>sum+item.revenue,0),final=products.reduce((sum,item)=>sum+item.final,0);
  return [
    {name:say('Productos'),headers:['Producto','SKU','Canales','Unidades','Facturación',...COSTS,'Antes de publicidad','Publicidad','Ganancia final','Margen final','Diferencia con el período anterior','Stock','Plata en stock'].map(say),bold:[products.length],
      rows:[...products.map(item=>[item.name,item.sku,item.channels.map(row=>channel(row.provider)).join(', '),item.units,money(item.revenue),...costs(item.costs),money(item.before),money(item.ads),money(item.final),percent(item.final,item.revenue),money(change(item)?.final),item.stock,money(item.stock===null?null:item.tied)] satisfies XlsxCell[]),
        [say('Total'),null,null,products.reduce((sum,item)=>sum+item.units,0),money(revenue),...COST_KEYS.map(key=>total(item=>item.costs[key])),total(item=>item.before),total(item=>item.ads),money(final),percent(final,revenue),null,null,total(item=>item.tied)]]},
    {name:say('Por canal'),headers:['Producto','Canal','Unidades','Facturación',...COSTS,'Antes de publicidad','Publicidad','Ganancia final','Margen final','Precio promedio por unidad'].map(say),
      rows:products.flatMap(item=>item.channels.filter(row=>row.units>0||row.ads>=1).map(row=>[item.name,channel(row.provider),row.units,money(row.revenue),...costs(row.costs),money(row.before),money(row.ads),money(row.before-row.ads),percent(row.before-row.ads,row.revenue),row.units>0?money(row.revenue/row.units):null] satisfies XlsxCell[]))},
    {name:say('Por variante'),headers:['Producto','Canal','SKU','Código','Precio de lista','Costo por unidad','Unidades','Facturación','Antes de publicidad','Comisión informada'].map(say),
      rows:products.flatMap(item=>item.rows.map(row=>[row.product_name,channel(row.provider),row.sku,row.external_variant_id,money(row.price||null),row.cost_source==='sin_costo'?null:money(row.effective_cost),row.units_sold,money(row.revenue),money(row.profit),row.units_sold>0?say(row.commission_pending?'Pendiente':row.commission_estimated?'Estimada':'Exacta'):null] satisfies XlsxCell[]))},
  ];
}
