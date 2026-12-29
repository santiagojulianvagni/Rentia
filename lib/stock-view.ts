// Lo que muestra cada producto en Inventario: su plan, cómo viene vendiendo y, si está parado, hasta cuánto bajarlo.
import {orderNow,type InventoryStatus,type StockLink} from './inventory-plan';
import {exitPrice,type Exit,type SaleCosts} from './stock-exit';
import {paceByProduct,paceNote,type PaceNote,type PaceRow,type StockPace} from './stock-pace';
import type {Planned,StockRow} from './stock-plan';

export type StockItem<T>={row:Planned<T>;pace:PaceRow|null;note:PaceNote|null;exit:Exit|null;providers:string[]};
export type StockFilter='todos'|'pedir'|'sobre'|'sinmov';
export type StockSort='estado'|'stock'|'rate'|'days'|'value';

export function stockItems<T extends StockRow&{price:number}>(rows:T[],planned:Planned<T>[],links:StockLink[],pace:StockPace|null,costs:Map<string,SaleCosts>,today:string):StockItem<T>[] {
  const merged=pace?paceByProduct(rows,links,pace):null;
  return planned.map(row=>{
    const own=merged?.get(row.variant_id)||null;
    return {row,pace:own,note:own&&row.plan.stock!==null&&row.plan.stock>0?paceNote(row.units_sold,own,today):null,exit:row.plan.status==='sin_movimiento'?exitPrice({cost:row.plan.cost,price:Number(row.price)||0},costs.get(row.provider)):null,providers:[...new Set([row.provider,...row.linkedStock.map(item=>item.provider)])]};
  });
}

export function inFilter(item:StockItem<unknown>,filter:StockFilter) {
  const {plan}=item.row;
  return filter==='todos'||(filter==='pedir'&&(plan.status==='pronto'||orderNow(plan)))||(filter==='sobre'&&plan.status==='sobrestock')||(filter==='sinmov'&&plan.status==='sin_movimiento');
}

const RANK:Record<InventoryStatus,number>={sin_stock:1,pedir:0,pronto:2,saludable:3,sobrestock:4,sin_movimiento:5,no_controla:7};
// Sin stock y sin ventas no es urgente: va casi al final.
const rank=(item:StockItem<StockRow>)=>item.row.plan.status==='sin_stock'?orderNow(item.row.plan)?0:item.row.plan.rate>0?1:6:RANK[item.row.plan.status];
export function sortStock<T extends StockRow>(items:StockItem<T>[],by:StockSort,ascending:boolean):StockItem<T>[] {
  const byName=(a:StockItem<T>,b:StockItem<T>)=>a.row.product_name.localeCompare(b.row.product_name,'es')||a.row.variant_id-b.row.variant_id;
  if(by==='estado')return [...items].sort((a,b)=>rank(a)-rank(b)||(a.row.plan.status==='sin_movimiento'?b.row.plan.value-a.row.plan.value:(a.row.plan.daysToOrder??Infinity)-(b.row.plan.daysToOrder??Infinity)||0)||byName(a,b));
  const value=(item:StockItem<T>)=>by==='rate'?item.row.plan.rate:by==='days'?item.row.plan.days:by==='stock'?item.row.plan.stock:item.row.plan.stock===null?null:item.row.plan.value;
  return [...items].sort((a,b)=>{const x=value(a),y=value(b);if(x===null||y===null)return Number(x===null)-Number(y===null)||byName(a,b);return (ascending?x-y:y-x)||byName(a,b);});
}
