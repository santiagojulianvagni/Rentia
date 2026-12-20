// Tarifas de las publicaciones de Mercado Libre que Rentia mira todos los días: el % de cargo por
// venta de cada publicación (depende del tipo, Clásica o Premium, y de la categoría). Si Mercado
// Libre lo cambia para el mismo tipo y la misma categoría, es un cambio de tarifa y se avisa.
// Todo es puro: la base y la red están en db/mercadolibre.ts y server/meli-listing-watch.ts.

export type FeeRow={item_id:string;listing_type:string|null;category_id:string|null;price:number|null;fee_rate:number|null;fee_checked_at:string|null;previous_fee_rate:number|null;fee_changed_at:string|null;notify:boolean;last_state:string|null;state_at:string|null};
export type FeeObservation={item:string;listingType:string;categoryId:string|null;price:number;percentage:number|null};
export type FeeRecord=Pick<FeeRow,'listing_type'|'category_id'|'price'|'fee_rate'|'fee_checked_at'|'previous_fee_rate'|'fee_changed_at'>&{changed:boolean};

// Menos de 0,05 puntos no es un cambio: es redondeo de Mercado Libre.
const MIN_CHANGE=0.05;
export const RECENT_CHANGE_DAYS=30;

// Clásica y Premium son los dos tipos que se pueden cambiar entre sí (los demás no se comparan).
const SHORT:Record<string,string>={gold_special:'Clásica',gold_pro:'Premium',gold_premium:'Premium',free:'Gratuita'};
export const listingTypeShort=(code:string|null|undefined)=>code?SHORT[code]||null:null;
export const otherListingType=(code:string|null|undefined)=>code==='gold_special'?'gold_pro':code==='gold_pro'?'gold_special':null;

export function nextFeeRecord(prev:FeeRow|null,seen:FeeObservation,now:string):FeeRecord {
  const keep={previous_fee_rate:prev?.previous_fee_rate??null,fee_changed_at:prev?.fee_changed_at??null};
  // Sin % en la respuesta no se sabe nada nuevo de la tarifa: queda la anterior.
  if(seen.percentage===null)return {listing_type:seen.listingType,category_id:seen.categoryId,price:seen.price,fee_rate:prev?.fee_rate??null,fee_checked_at:prev?.fee_checked_at??null,...keep,changed:false};
  const sameKind=Boolean(prev&&prev.listing_type===seen.listingType&&prev.category_id===seen.categoryId);
  const base={listing_type:seen.listingType,category_id:seen.categoryId,price:seen.price,fee_rate:seen.percentage,fee_checked_at:now};
  if(sameKind&&prev!.fee_rate!==null&&Math.abs(prev!.fee_rate-seen.percentage)>=MIN_CHANGE)return {...base,previous_fee_rate:prev!.fee_rate,fee_changed_at:now,changed:true};
  // Si cambió el tipo o la categoría lo cambió la tienda, no Mercado Libre: no hay aviso pendiente.
  if(prev&&!sameKind&&prev.listing_type!==null)return {...base,previous_fee_rate:null,fee_changed_at:null,changed:false};
  return {...base,...keep,changed:false};
}

// Cuánto menos (o más) te deja cada venta con la tarifa nueva, al precio de la publicación.
export const feeChangePerSale=(row:Pick<FeeRow,'fee_rate'|'previous_fee_rate'|'price'>)=>row.fee_rate===null||row.previous_fee_rate===null||!row.price?0:-(row.fee_rate-row.previous_fee_rate)/100*row.price;
export const recentFeeChange=(row:Pick<FeeRow,'fee_changed_at'|'previous_fee_rate'|'fee_rate'>,now:number)=>Boolean(row.fee_changed_at&&row.previous_fee_rate!==null&&row.fee_rate!==null&&now-Date.parse(row.fee_changed_at)<RECENT_CHANGE_DAYS*86400000);

// "Avisame": una publicación pasa a perder plata cuando el último estado conocido era "al límite" o
// "te deja plata" y ahora pierde. "Faltan datos" no cuenta ni pisa el estado anterior; la primera
// vez solo se anota el estado (no hay "antes" con qué comparar).
export function losingTransitions(previous:Map<string,string|null>,listings:Array<{id:string;state:string}>) {
  const started:string[]=[],states:Array<{id:string;state:string}>=[];
  for(const listing of listings) {
    if(listing.state==='incompleto')continue;
    const before=previous.get(listing.id)??null;
    if(listing.state==='pierde'&&(before==='gana'||before==='limite'))started.push(listing.id);
    if(before!==listing.state)states.push({id:listing.id,state:listing.state});
  }
  return {started,states};
}

// Quién recibe el aviso: la publicación tiene su "Avisame" o la tienda lo tiene para todas ('*').
export const watches=(rows:Array<Pick<FeeRow,'item_id'|'notify'>>,item:string)=>rows.some(row=>row.notify&&(row.item_id==='*'||row.item_id===item));

// "14,5 %"
export const feePct=(value:number)=>`${String(Math.round(value*10)/10).replace('.',',')} %`;

// "Probar otro precio": la lista de publicaciones le pide al simulador de abajo que abra una.
export const SIMULATE_EVENT='rentia:meli-simulate';
