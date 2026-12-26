// Inventario · Depósitos: en qué lugar está cada producto y qué conviene mandar a Full.
import {FULL_PLACE,OWN_PLACE,fullPlace,readPlaces,type StockLocation} from './stock-places';
import {stockParts,type PackRow} from './stock-packs';
import type {StockLink} from './inventory-plan';

export const FULL_TARGET_DAYS=30;
export const FULL_TARGETS=[15,30,45,60] as const;
export type FullStatus='mandar'|'sin_deposito'|'bien'|'sobra'|'sin_ventas';
export type FullPlan={status:FullStatus;units:number;rate:number;days:number|null;send:number;partial:boolean};
export type DepotRow<T>={row:T;places:Map<string,number>;units:number;value:number;full:FullPlan|null};
export type Depot={id:string;name:string;units:number;value:number;missingCost:number};

// Hasta la mitad de lo que querés cubrir está bien; menos que eso, conviene mandar. Con más del doble (y
// como mínimo 4 meses), sobra. Nunca sugiere mandar más de lo que hay fuera de Full.
export function fullPlan(units:number,sold:number,elsewhere:number,paceDays:number,target:number):FullPlan {
  const rate=Math.max(0,sold)/Math.max(1,paceDays),days=rate>0?units/rate:null;
  if(days===null)return {status:'sin_ventas',units,rate,days,send:0,partial:false};
  if(days>=target/2)return {status:days>Math.max(120,target*2)?'sobra':'bien',units,rate,days,send:0,partial:false};
  const need=Math.max(1,Math.ceil(rate*target-units-1e-9)),send=Math.min(need,Math.max(0,elsewhere));
  return {status:send?'mandar':'sin_deposito',units,rate,days,send,partial:send>0&&send<need};
}

export function stockDepots<T extends PackRow>(rows:T[],links:StockLink[],locations:StockLocation[],{paceDays=30,target=FULL_TARGET_DAYS}:{paceDays?:number;target?:number}={}) {
  const parts=stockParts(rows,links);
  // El depósito principal de la tienda es "el propio". Si no se sabe cuál es, el que más unidades tiene.
  const held=new Map<string,number>();
  for(const row of rows)if(row.provider!=='mercadolibre'&&row.stock!==null)for(const place of readPlaces(row.stock_places)||[])held.set(place.id,(held.get(place.id)||0)+place.units);
  const main=locations.find(item=>item.isDefault&&(held.has(item.id)||!held.size))?.id??[...held].sort((a,b)=>b[1]-a[1])[0]?.[0];
  const names=new Map(locations.map(item=>[item.id,item.name]));
  // Sin nombre todavía: «Depósito 2», «Depósito 3»…, siempre en el mismo orden.
  [...held.keys()].filter(id=>id!==main).sort().forEach((id,index)=>{if(!names.has(id))names.set(id,`Depósito ${index+2}`);});

  const base=new Map<number,DepotRow<T>&{refs:Set<string>;sold:number;inFull:boolean}>();
  const add=(entry:{places:Map<string,number>},id:string,units:number)=>entry.places.set(id,(entry.places.get(id)||0)+units);
  for(const row of rows){
    if(parts.has(row.variant_id)||row.stock===null)continue;
    const entry={row,places:new Map<string,number>(),units:0,value:0,full:null,refs:new Set<string>(),sold:0,inFull:false};
    const places=readPlaces(row.stock_places),meli=row.provider==='mercadolibre';
    if(places)for(const place of places)add(entry,meli?place.id:place.id===main?OWN_PLACE:place.id,place.units);
    else add(entry,OWN_PLACE,Math.max(0,Number(row.stock)||0));
    base.set(row.variant_id,entry);
  }
  // Mismo criterio que linkedFullUnits: lo que está en Full se suma, cada stock una sola vez.
  for(const own of [true,false])for(const row of rows){
    const uses=own?(parts.has(row.variant_id)?[]:[{variantId:row.variant_id,units:1}]):parts.get(row.variant_id)||[];
    const place=fullPlace(row);
    if(!place)continue;
    for(const part of uses){
      const entry=base.get(part.variantId);
      if(!entry)continue;
      entry.inFull=true;entry.sold+=Math.max(0,Number(row.units_sold)||0)*part.units;
      if(place.ref&&entry.refs.has(place.ref))continue;
      if(place.ref)entry.refs.add(place.ref);
      if(!own)add(entry,FULL_PLACE,place.units*part.units);
    }
  }
  const depots=new Map<string,Depot>();
  const result:DepotRow<T>[]=[...base.values()].map(({row,places,sold,inFull})=>{
    const cost=Math.max(0,Number(row.effective_cost)||0),units=[...places.values()].reduce((sum,value)=>sum+value,0),full=places.get(FULL_PLACE)||0;
    for(const [id,count] of places){
      const depot=depots.get(id)||{id,name:id===FULL_PLACE?'Full de Mercado Libre':id===OWN_PLACE?(held.size>1&&main&&names.get(main)||'Tu depósito'):names.get(id)||'Depósito',units:0,value:0,missingCost:0};
      depot.units+=count;depot.value+=count*cost;if(count>0&&!cost)depot.missingCost++;
      depots.set(id,depot);
    }
    return {row,places,units,value:units*cost,full:inFull?fullPlan(full,sold,units-full,paceDays,target):null};
  });
  const rank=(id:string)=>id===OWN_PLACE?0:id===FULL_PLACE?1:2;
  const list=[...depots.values()].filter(depot=>depot.units>0||depot.id===FULL_PLACE).sort((a,b)=>rank(a.id)-rank(b.id)||b.value-a.value||b.units-a.units);
  const order:Record<FullStatus,number>={mandar:0,sin_deposito:1,sobra:2,bien:3,sin_ventas:4};
  result.sort((a,b)=>(a.full?order[a.full.status]:5)-(b.full?order[b.full.status]:5)||(a.full?.days??Infinity)-(b.full?.days??Infinity)||b.units-a.units||a.row.product_name.localeCompare(b.row.product_name,'es'));
  return {depots:list,rows:result,hasFull:list.some(depot=>depot.id===FULL_PLACE),toSend:result.filter(item=>item.full?.status==='mandar')};
}
