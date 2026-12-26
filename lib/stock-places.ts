// Dónde está el stock de cada producto: depósitos de Tiendanube, Full de Mercado Libre o el depósito propio.
// Rentia solo lee: no mueve ni cambia stock en ningún lado.
export type StockPlace={id:string;units:number;ref?:string};
export type StockLocation={provider:string;id:string;name:string;isDefault:boolean};
export const FULL_PLACE='full';
export const OWN_PLACE='propio';

const record=(value:unknown):Record<string,unknown>=>value&&typeof value==='object'&&!Array.isArray(value)?value as Record<string,unknown>:{};
const units=(value:unknown)=>{if(value===null||value===undefined||value==='')return null;const parsed=Number(value);return Number.isFinite(parsed)?Math.max(0,Math.trunc(parsed)):null;};

function gather(items:StockPlace[]) {
  const found=new Map<string,StockPlace>();
  for(const item of items){const old=found.get(item.id);if(old)old.units+=item.units;else found.set(item.id,{...item});}
  return [...found.values()];
}

// Lo guardado en la base (o lo que llega al navegador): se vuelve a revisar antes de usarlo.
export function readPlaces(value:unknown):StockPlace[]|null {
  if(!Array.isArray(value))return null;
  const places=value.flatMap(entry=>{
    const row=record(entry),amount=units(row.units);
    return typeof row.id==='string'&&row.id&&amount!==null?[{id:row.id,units:amount,...(typeof row.ref==='string'&&row.ref?{ref:row.ref}:{})}]:[];
  });
  return places.length?gather(places):null;
}

// Tiendanube: variant.inventory_levels = [{location_id,stock}]. Sin depósitos o con stock infinito, null.
export function tiendanubePlaces(value:unknown):StockPlace[]|null {
  if(!Array.isArray(value))return null;
  const places=value.flatMap(entry=>{const row=record(entry),amount=units(row.stock),id=row.location_id===null||row.location_id===undefined?'':String(row.location_id);return id&&amount!==null?[{id,units:amount}]:[];});
  return places.length?gather(places):null;
}

export function tiendanubeLocations(value:unknown):StockLocation[] {
  if(!Array.isArray(value))return [];
  return value.flatMap(entry=>{
    const row=record(entry),id=row.id===null||row.id===undefined?'':String(row.id),names=record(row.name);
    const name=typeof row.name==='string'?row.name:[names.es_AR,names.es,names.pt_BR,names.pt,names.en_US,names.en,...Object.values(names)].find(item=>typeof item==='string'&&item.trim());
    return id?[{provider:'tiendanube',id:id.slice(0,100),name:String(name||'').trim().slice(0,120)||'Depósito',isDefault:row.is_default===true||row.is_default==='true'}]:[];
  });
}

// Las ventas dicen de qué depósito salieron: fulfillments[].assigned_location = {location_id,name}.
export function orderLocations(value:unknown):StockLocation[] {
  if(!Array.isArray(value))return [];
  const found=new Map<string,StockLocation>();
  for(const order of value)for(const list of [record(order).fulfillments,record(order).fulfillment_orders])for(const entry of Array.isArray(list)?list:[]){
    const place=record(record(entry).assigned_location),id=String(place.location_id??place.id??'').slice(0,100),name=typeof place.name==='string'?place.name.trim().slice(0,120):'';
    if(id&&name&&!found.has(id))found.set(id,{provider:'tiendanube',id,name,isDefault:false});
  }
  return [...found.values()];
}

// Mercado Libre: /user-products/{id}/stock = {locations:[{type,quantity}]}. meli_facility es Full;
// selling_address y seller_warehouse, el depósito de quien vende.
export function meliStockPlaces(value:unknown,ref:string):StockPlace[]|null {
  const locations=record(value).locations;
  if(!Array.isArray(locations))return null;
  let full=0,own=0,known=false;
  for(const entry of locations){
    const row=record(entry),amount=units(row.quantity);
    if(amount===null)continue;
    if(row.type==='meli_facility'){full+=amount;known=true;}
    else if(row.type==='selling_address'||row.type==='seller_warehouse'){own+=amount;known=true;}
  }
  return known?[{id:FULL_PLACE,units:full,ref},...(own?[{id:OWN_PLACE,units:own,ref}]:[])]:null;
}

export type PlacedRow={variant_id:number;provider:string;stock:number|null;stock_places?:unknown};
export const fullPlace=(row:Pick<PlacedRow,'provider'|'stock'|'stock_places'>)=>row.provider==='mercadolibre'&&row.stock!==null?readPlaces(row.stock_places)?.find(place=>place.id===FULL_PLACE)||null:null;
