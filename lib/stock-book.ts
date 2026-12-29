import {INVENTORY_LABELS} from './inventory-plan';
import {salesChannelLabel} from './sales-channels';
import type {StockDay} from './stock-history';
import {overOffered} from './stock-packs';
import {leadOf,type StockPlan,type StockRow} from './stock-plan';
import type {StockItem} from './stock-view';
import type {XlsxCell,XlsxSheet} from './xlsx-file';

// El Excel de Inventario: una hoja con el stock de cada producto, otra con lo que está publicado de más y otra con el
// historial. say traduce los textos fijos; los nombres de los productos quedan como están.
const money=(value:number|null|undefined):XlsxCell=>value===null||value===undefined?null:{value:Math.round(value*100)/100,format:'money'};
const day=(value:string|null|undefined)=>value?new Date(Number(value.slice(0,4)),Number(value.slice(5,7))-1,Number(value.slice(8,10))):null;
const round=(value:number|null)=>value===null?null:Math.round(value*100)/100;

export function stockBook<T extends StockRow&{price:number}>(items:StockItem<T>[],input:{plan:StockPlan;suppliers:Map<number,string|null>;over:ReturnType<typeof overOffered<T>>;history:StockDay[];orderOn:(item:StockItem<T>)=>string|null;lastSale:(item:StockItem<T>)=>string|null},say:(text:string)=>string):XlsxSheet[] {
  const channel=(provider:string)=>say(salesChannelLabel(provider)),total=(pick:(item:StockItem<T>)=>number)=>items.reduce((sum,item)=>sum+pick(item),0);
  return [
    {name:say('Stock'),headers:['Producto','SKU','Canales','Estado','Stock','En camino','Vendidas en 30 días','Vende por día','Te alcanza para (días)','Costo por unidad','Plata en stock','Te sobran (unidades)','Cuánto pedir','Cuándo pedir','Última venta','Precio de lista','Precio mínimo sin perder','Proveedor','Tarda en llegar (días)'].map(say),bold:[items.length],
      rows:[...items.map(item=>{const {row}=item,{plan}=row,order=plan.rate>0&&plan.status!=='sobrestock';return [row.product_name,row.sku,item.providers.map(channel).join(', '),say(INVENTORY_LABELS[plan.status]),plan.stock,plan.incoming||null,row.units_sold,round(plan.rate),plan.days===null?null:Math.round(plan.days),money(plan.cost||null),money(plan.stock===null||!plan.cost?null:plan.value),plan.extraUnits||null,order?plan.orderQty:null,order?day(input.orderOn(item)):null,day(input.lastSale(item)),money(Number(row.price)||null),money(item.exit?.floor),input.suppliers.get(row.variant_id)||null,leadOf(input.plan,row.variant_id)] satisfies XlsxCell[];}),
        [say('Total'),null,null,null,total(item=>item.row.plan.stock||0),total(item=>item.row.plan.incoming)||null,total(item=>item.row.units_sold),null,null,null,money(total(item=>item.row.plan.value)),null,null,null,null,null,null,null,null]]},
    ...(input.over.length?[{name:say('Publicado de más'),headers:['Producto','Canal','Ofrece','Te alcanza para armar'].map(say),rows:input.over.map(item=>[item.row.product_name,channel(item.row.provider),item.offers,item.canMake] satisfies XlsxCell[])}]:[]),
    ...(input.history.length>1?[{name:say('Historial'),headers:['Día','Plata en stock','Unidades','Plata parada'].map(say),rows:input.history.map(item=>[day(item.day),money(item.value),item.units,money(item.deadValue)] satisfies XlsxCell[])}]:[]),
  ];
}
