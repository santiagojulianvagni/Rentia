import type {StockLink} from './inventory-plan';
import {cents} from './import-cost';
import {costInputEdit,parseCost} from './amount-input';
import {isStaleCost} from './data-quality';
import {argentinaDay} from './local-date';
import {partsCost,planProductCosts,sameCost,skuSource,type CostEdit,type PlanRow} from './product-cost-plan';
import {stockParts} from './stock-packs';

// La lista de Costo de productos: un renglón por producto, con sus opciones y, adentro, las publicaciones y los packs que
// toman su costo.
export type CostRow=PlanRow&{product_id:number;product_name:string;rentia_archived:number;variant_name?:string|null;price:number;manual_cost_updated_at?:string|null};
export type CostPart={variantId:number;units:number};
export type CostGroup<T>={id:number;name:string;options:T[];follows:Array<{row:T;units:number}>;parts:CostPart[];sold:number;missing:boolean;stale:boolean};
// Lo que se está escribiendo y todavía no se guardó.
export type CostDraft=Record<number,{text:string;usd:boolean}>;

// De qué sale cada publicación: los vínculos de Inventario y, si no tiene costo propio, el mismo SKU en otra tienda.
export function costParts<T extends CostRow>(rows:T[],links:StockLink[]) {
  const parts=new Map<number,CostPart[]>(stockParts(rows,links));
  for(const row of rows)if(!parts.has(row.variant_id)){const source=skuSource(row,rows);if(source&&!parts.has(source.variant_id))parts.set(row.variant_id,[{variantId:source.variant_id,units:1}]);}
  return parts;
}

export function costGroups<T extends CostRow>(all:T[],links:StockLink[],sold:Map<number,number>,now=Date.now()):CostGroup<T>[] {
  const rows=all.filter(row=>!row.rentia_archived),parts=costParts(rows,links),byId=new Map(rows.map(row=>[row.variant_id,row]));
  const products=new Map<number,T[]>();
  for(const row of rows)products.set(row.product_id,[...(products.get(row.product_id)||[]),row]);
  // Va adentro de otro producto si todas sus opciones salen de ese solo producto.
  const home=(row:T)=>{const list=parts.get(row.variant_id);const owners=new Set(list?.map(part=>byId.get(part.variantId)!.product_id));return owners.size===1&&!owners.has(row.product_id)?[...owners][0]:null;};
  const inside=new Map<number,number>();
  for(const [id,options] of products){const homes=new Set(options.map(home)),first=[...homes][0];if(homes.size===1&&first!==null)inside.set(id,first);}
  const groups:CostGroup<T>[]=[];
  for(const [id,options] of products) {
    if(inside.has(id)&&!inside.has(inside.get(id)!))continue;
    const follows=[...inside].filter(([,owner])=>owner===id).flatMap(([child])=>products.get(child)!.map(row=>({row,units:parts.get(row.variant_id)!.reduce((sum,part)=>sum+part.units,0)}))).sort((a,b)=>a.units-b.units||a.row.variant_id-b.row.variant_id);
    const own=options.filter(row=>!parts.has(row.variant_id));
    groups.push({id,name:options[0].product_name,options,follows,parts:own.length?[]:parts.get(options[0].variant_id)||[],
      sold:options.reduce((sum,row)=>sum+(sold.get(row.variant_id)||0),0)+follows.reduce((sum,item)=>sum+(sold.get(item.row.variant_id)||0)*item.units,0),
      missing:options.some(row=>!(row.effective_cost>0)),stale:options.some(row=>!parts.has(row.variant_id)&&isStaleCost(row,now))});
  }
  // Primero lo que falta; después, lo que más se vende.
  return groups.sort((a,b)=>Number(b.missing)-Number(a.missing)||b.sold-a.sold||a.name.localeCompare(b.name,'es'));
}
export function archivedProducts<T extends CostRow>(rows:T[]) {
  const seen=new Map<number,T>();
  for(const row of rows)if(row.rentia_archived&&!seen.has(row.product_id))seen.set(row.product_id,row);
  return [...seen.values()].sort((a,b)=>a.product_name.localeCompare(b.product_name,'es'));
}

// «Rojo / M», o «Opción 2 de 5» si la tienda no manda el nombre. Con una sola opción no hace falta.
export function optionName(options:CostRow[],row:CostRow) {
  return options.length<2?null:row.variant_name||null;
}

// Cómo se escribe el costo cargado de un producto.
export const storedCost=(row:CostRow)=>row.cost_usd?{text:costInputEdit(row.cost_usd),usd:true}:{text:row.manual_cost===null?'':costInputEdit(row.manual_cost),usd:false};
export type DraftRead={edits:CostEdit[];invalid:number[]};
export function readDraft(rows:CostRow[],draft:CostDraft,rate:number|null):DraftRead {
  const result:DraftRead={edits:[],invalid:[]};
  for(const row of rows) {
    const entry=draft[row.variant_id];
    if(!entry)continue;
    if(entry.text.trim()===''){if(row.manual_cost!==null)result.edits.push({variantId:row.variant_id,cost:null});continue;}
    const value=parseCost(entry.text);
    if(!Number.isFinite(value)||value<0||entry.usd&&(!rate||!(value>0))){result.invalid.push(row.variant_id);continue;}
    if(entry.usd) {if(!row.cost_usd||!sameCost(row.cost_usd,value))result.edits.push({variantId:row.variant_id,cost:cents(value*rate!),usd:value});}
    else if(row.cost_usd||row.manual_cost===null||!sameCost(row.manual_cost,value))result.edits.push({variantId:row.variant_id,cost:cents(value)});
  }
  return result;
}
// El costo de cada producto como quedaría al guardar.
export function costsAfter(all:CostRow[],links:StockLink[],edits:CostEdit[]) {
  const rows=all.filter(row=>!row.rentia_archived);
  if(!edits.length)return new Map(rows.map(row=>[row.variant_id,Number(row.effective_cost)||0]));
  const {after}=planProductCosts({rows,links,edits,periods:[],from:null}),own=stockParts(rows,links),changed=new Set(edits.map(edit=>edit.variantId));
  for(const row of rows)if(!own.has(row.variant_id)&&!changed.has(row.variant_id)){const source=skuSource(row,rows);if(source)after.set(row.variant_id,after.get(source.variant_id)||0);}
  return after;
}
// Un pack o una publicación con otro costo que el de lo que lleva.
export function ownCost(cost:number,parts:CostPart[]|undefined,after:Map<number,number>) {
  const from=parts?.length?partsCost(parts,id=>after.get(id)||0):null;
  return {from,own:from!==null&&cost>0&&!sameCost(cost,from,parts!.reduce((sum,part)=>sum+part.units,0))};
}

// Lo que queda del precio después del costo, antes de comisión, envío y publicidad.
export const LOW_LEFT=.25;
export type Left={amount:number;share:number;state:'bien'|'poco'|'pierde'};
export function leftOf(price:number,cost:number):Left|null {
  if(!(price>0)||!(cost>0))return null;
  const amount=price-cost,share=amount/price;
  return {amount,share,state:amount<=0?'pierde':share<LOW_LEFT?'poco':'bien'};
}

// «Mi proveedor subió 8 %»: el costo nuevo, en la misma moneda en que está cargado.
export function raisedDraft(row:CostRow,percent:number) {
  const usd=Number(row.cost_usd)>0,base=usd?Number(row.cost_usd):Number(row.effective_cost)||0;
  return {text:costInputEdit(cents(base*(1+percent/100))),usd};
}

// Qué costo tuvo y en qué fechas, del más nuevo al más viejo.
export type CostMoment={from:string|null;until:string|null;cost:number};
export function costHistory(row:{effective_cost:number;cost_history?:Array<{until:string;cost:number}>|null}):CostMoment[] {
  const past=(row.cost_history||[]).map(item=>({day:argentinaDay(item.until),cost:Number(item.cost)})).sort((a,b)=>b.day.localeCompare(a.day));
  if(!past.length)return [];
  const list:CostMoment[]=[{from:past[0].day,until:null,cost:Number(row.effective_cost)}];
  past.forEach((item,index)=>{
    const from=past[index+1]?.day??null,last=list.at(-1)!;
    if(Math.abs(last.cost-item.cost)<.005)last.from=from;else list.push({from,until:item.day,cost:item.cost});
  });
  return list;
}
