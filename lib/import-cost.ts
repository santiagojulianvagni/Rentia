import type {StockLink} from './inventory-plan';
import {stockParts} from './stock-packs';

// Pasar el costo de una importación al producto, sin tocar la ganancia de las ventas viejas: el costo de antes queda
// guardado hasta el día elegido (product_cost_periods) y el nuevo vale desde ahí.
type Row={variant_id:number;provider?:string;stock?:number|null;stock_places?:unknown};
export type CostTarget={variantId:number;units:number};

// Publicaciones que salen del mismo stock que el producto: la repetida usa 1 unidad; el pack x4, 4. Un combo con varios
// productos queda afuera, porque su costo no sale solo de este.
export function costTargets(rows:Row[],links:StockLink[],variantId:number):CostTarget[] {
  const parts=stockParts(rows,links),only=(id:number)=>{const list=parts.get(id);return !list?{variantId:id,units:1}:list.length===1?list[0]:null;};
  const root=only(variantId);
  if(!root)return [];
  return rows.flatMap(row=>{
    if(row.variant_id===variantId)return [];
    const own=only(row.variant_id);
    return own&&own.variantId===root.variantId?[{variantId:row.variant_id,units:own.units/root.units}]:[];
  });
}

export const cents=(value:number)=>Math.round(value*100)/100;
// Lo que quedaba de antes y lo que llegó, mezclados: el promedio según cuántas unidades hay de cada uno.
export function averageCost(before:{units:number;cost:number},arrived:{units:number;cost:number}) {
  const old=before.cost>0?Math.max(0,before.units):0,total=old+Math.max(0,arrived.units);
  return total>0?(old*before.cost+Math.max(0,arrived.units)*arrived.cost)/total:arrived.cost;
}

export type CostPeriod={variantId:number;until:string;cost:number;importId:number|null};
export type CostChange={remove:CostPeriod[];add:CostPeriod|null;before:number}|{error:'cost_from_too_early';day:string};
// until y from son días (AAAA-MM-DD). from vacío: vale para todas las ventas, así que se borran los costos de antes.
// Si esta misma importación ya se había usado, primero se deshace ese paso y se parte del costo que había.
export function planCostChange(input:{variantId:number;importId:number;now:number;from:string|null;periods:CostPeriod[]}):CostChange {
  const mine=input.periods.filter(row=>row.variantId===input.variantId),own=mine.filter(row=>row.importId===input.importId),others=mine.filter(row=>row.importId!==input.importId);
  const before=own.length?own[0].cost:input.now;
  if(!input.from)return {remove:mine,add:null,before};
  const last=others.map(row=>row.until).sort().at(-1);
  if(last&&last>input.from)return {error:'cost_from_too_early',day:last};
  return {remove:own,add:before>0&&last!==input.from?{variantId:input.variantId,until:input.from,cost:before,importId:input.importId}:null,before};
}

// El costo que se usó quedó viejo: con lo que se pagó después (o con el dólar de hoy) cambió 1 % o más.
export const costMoved=(used:number,now:number|null)=>now!==null&&used>0&&Math.abs(now-used)/used>=.01;
