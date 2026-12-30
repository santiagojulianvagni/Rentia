import type {StockLink} from './inventory-plan';
import {stockParts} from './stock-packs';
import {cents,type CostPeriod} from './import-cost';

// Cambiar costos sin tocar las ventas viejas: el costo de antes queda guardado hasta el día elegido y el nuevo vale desde
// ahí. Los packs y las publicaciones que salen de un producto lo siguen, salvo los que tienen un costo propio.
export type PlanRow={variant_id:number;provider:string;sku?:string|null;stock?:number|null;stock_places?:unknown;store_cost:number;manual_cost:number|null;effective_cost:number;cost_usd?:number|null};
export type CostEdit={variantId:number;cost:number|null;usd?:number|null};
// after: el costo que queda en cada producto.
export type CostPlan={after:Map<number,number>;set:Array<{variantId:number;cost:number|null;usd:number|null}>;remove:CostPeriod[];add:CostPeriod[]};
type Part={variantId:number;units:number};

// Dos costos son el mismo con un centavo de diferencia por unidad (los packs multiplican el redondeo).
export const sameCost=(a:number,b:number,units=1)=>Math.abs(a-b)<0.006*Math.max(1,units)+1e-9;
export const partsCost=(parts:Part[],cost:(id:number)=>number)=>parts.every(part=>cost(part.variantId)>0)?cents(parts.reduce((sum,part)=>sum+cost(part.variantId)*part.units,0)):null;
const unitsOf=(parts:Part[])=>parts.reduce((sum,part)=>sum+part.units,0);

// La publicación de otra tienda de la que sale el costo cuando un producto no tiene uno propio: mismo SKU, el mismo orden
// que SKU_COST_LOOKUP (lib/commerce-queries.ts).
export function skuSource<T extends PlanRow>(row:T,rows:T[]):T|null {
  if(!row.sku||row.manual_cost!==null||row.store_cost>0)return null;
  const value=(item:T)=>item.manual_cost??item.store_cost;
  return rows.filter(item=>item.sku===row.sku&&item.provider!==row.provider&&(item.manual_cost!==null||item.store_cost>0))
    .sort((a,b)=>Number(value(a)<=0)-Number(value(b)<=0)||Number(a.manual_cost===null)-Number(b.manual_cost===null)||b.variant_id-a.variant_id)[0]||null;
}

// from: el día (AAAA-MM-DD) desde el que vale el costo nuevo, o null si vale para todas las ventas.
// forget: aunque el costo no cambie, usarlo también en las ventas viejas.
// moved: productos cuyo costo ya cambió en la tienda (con el de antes): acá solo se ajusta lo que sale de ellos.
// skip: lo que la persona pidió no tocar.
export function planProductCosts(input:{rows:PlanRow[];links:StockLink[];edits:CostEdit[];periods:CostPeriod[];from:string|null;forget?:boolean;moved?:Map<number,number>;skip?:Set<number>}):CostPlan {
  const byId=new Map(input.rows.map(row=>[row.variant_id,row])),parts=stockParts(input.rows,input.links);
  const before=new Map(input.rows.map(row=>[row.variant_id,input.moved?.get(row.variant_id)??(Number(row.effective_cost)||0)])),after=new Map(input.rows.map(row=>[row.variant_id,Number(row.effective_cost)||0]));
  const known=input.edits.filter(edit=>byId.has(edit.variantId));
  // Sacarle el costo a un pack es volver a calcularlo con lo que lleva, si eso tiene costo.
  const reset=new Set(known.filter(edit=>edit.cost===null&&parts.has(edit.variantId)).map(edit=>edit.variantId));
  const edits=new Map(known.filter(edit=>!reset.has(edit.variantId)).map(edit=>[edit.variantId,edit]));
  const plan:CostPlan={after,set:[],remove:[],add:[]},touched=new Set(input.moved?.keys());
  for(const edit of edits.values()) {
    const row=byId.get(edit.variantId)!,source=edit.cost===null&&!(row.store_cost>0)?skuSource({...row,manual_cost:null},input.rows):null;
    after.set(edit.variantId,edit.cost??(row.store_cost>0?row.store_cost:Number(source?.effective_cost)||0));
    plan.set.push({variantId:edit.variantId,cost:edit.cost,usd:edit.usd??null});
    if(input.forget||!sameCost(after.get(edit.variantId)!,before.get(edit.variantId)!))touched.add(edit.variantId);
  }
  const changed=new Set([...edits.keys()].filter(id=>touched.has(id)));
  for(const [id,list] of parts) {
    if(edits.has(id)||input.moved?.has(id)||input.skip?.has(id))continue;
    // Un cero escrito a mano es un costo propio (por ejemplo, un regalo).
    if(byId.get(id)!.manual_cost===0&&!reset.has(id))continue;
    const own=reset.has(id)?0:before.get(id)||0,next=partsCost(list,part=>after.get(part)||0),old=partsCost(list,part=>before.get(part)||0);
    if(next===null&&reset.has(id)){after.set(id,byId.get(id)!.store_cost);changed.add(id);plan.set.push({variantId:id,cost:null,usd:null});}
    if(next===null||own>0&&(old===null||!sameCost(own,old,unitsOf(list))||!list.some(part=>touched.has(part.variantId))))continue;
    if(own>0&&!input.forget&&sameCost(own,next))continue;
    after.set(id,next);changed.add(id);plan.set.push({variantId:id,cost:next,usd:null});
  }
  for(const id of changed) {
    const mine=input.periods.filter(period=>period.variantId===id).sort((a,b)=>a.until.localeCompare(b.until)),now=before.get(id)||0;
    if(!input.from){plan.remove.push(...mine);continue;}
    const later=mine.filter(period=>period.until>input.from!),then=later[0]?.cost??now;
    plan.remove.push(...later);
    if(then>0&&!mine.some(period=>period.until===input.from))plan.add.push({variantId:id,until:input.from,cost:then,importId:null});
  }
  return plan;
}

// Los costos en dólares pasan a pesos con el dólar de hoy. Solo si se movió 1 % o más, para no anotar un cambio por día.
export function dollarEdits(rows:PlanRow[],rate:number|null):CostEdit[] {
  if(!rate||!(rate>0))return [];
  return rows.flatMap(row=>{
    const usd=Number(row.cost_usd)||0,next=cents(usd*rate),now=Number(row.manual_cost)||0;
    return usd>0&&next>0&&(now<=0||Math.abs(next-now)/now>=.01)?[{variantId:row.variant_id,cost:next,usd}]:[];
  });
}
