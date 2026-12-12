// Regla de envío gratis obligatorio de Mercado Libre: desde qué precio es obligatorio. Mercado Libre no
// la publica por API, así que se deduce de dos fuentes oficiales y se cruzan:
// 1. Las tarifas: debajo de ese monto Mercado Libre cobra un costo fijo por unidad y desde ese monto no.
//    Se busca el precio exacto en que el costo fijo pasa a cero.
// 2. Las publicaciones: Mercado Libre marca cada una con "envío gratis obligatorio" según su precio.
// Sin red: la consulta a Mercado Libre la hace meli-shipping-rule-sync.ts.

import { DEFAULT_FREE_SHIPPING_THRESHOLD } from './meli-price-calc';

// Menor precio (en pesos enteros) desde el que el costo fijo es cero. fixedFeeAt devuelve el costo fijo
// para un precio, o null si no se pudo consultar. Si en los extremos no se ve el corte, devuelve null.
export async function findFreeShippingThreshold(fixedFeeAt:(price:number)=>Promise<number|null>,low=1000,high=1_000_000):Promise<number|null> {
  const [atLow,atHigh]=await Promise.all([fixedFeeAt(low),fixedFeeAt(high)]);
  if (atLow===null||atHigh===null||!(atLow>0)||atHigh!==0) return null;
  let below=low,from=high;
  while (from-below>1) {
    const middle=Math.floor((below+from)/2),fee=await fixedFeeAt(middle);
    if (fee===null) return null;
    if (fee>0) below=middle; else from=middle;
  }
  return from;
}

export type ListingEvidence={price:number;mandatoryFree:boolean;me2:boolean};

// Lo que dicen las publicaciones: el monto está por encima de la más cara sin la marca (en Mercado
// Envíos 2, la única logística donde se usa) y no más arriba que la más barata con la marca.
export function listingBounds(items:ListingEvidence[]) {
  const unmarked=items.filter(item=>item.me2&&!item.mandatoryFree).map(item=>item.price),marked=items.filter(item=>item.mandatoryFree).map(item=>item.price);
  return {below:unmarked.length?Math.max(...unmarked):null,from:marked.length?Math.min(...marked):null};
}
export function fitsListings(threshold:number,bounds:ReturnType<typeof listingBounds>) {
  return (bounds.below===null||bounds.below<threshold)&&(bounds.from===null||bounds.from>=threshold);
}

export type ShippingRuleState={site_id:string;free_shipping_threshold:number;previous_threshold:number|null;status:'confirmado'|'dudoso';checked_at:string;changed_at:string|null;note:string|null};

// Decide el monto a usar. Solo se cambia si las tarifas muestran otro monto y las publicaciones no lo
// contradicen; si algo no cierra, se sigue usando el último conocido y la regla queda "dudosa".
export function decideShippingRule({stored,found,evidence,now,siteId='MLA'}:{stored:ShippingRuleState|null;found:number|null;evidence:ListingEvidence[];now:string;siteId?:string}):ShippingRuleState {
  const current=stored?.free_shipping_threshold??DEFAULT_FREE_SHIPPING_THRESHOLD;
  const keep={site_id:siteId,free_shipping_threshold:current,previous_threshold:stored?.previous_threshold??null,changed_at:stored?.changed_at??null,checked_at:now};
  const bounds=listingBounds(evidence);
  if (found!==null&&fitsListings(found,bounds)) {
    if (found===current) return {...keep,status:'confirmado',note:null};
    return {...keep,free_shipping_threshold:found,previous_threshold:current,changed_at:now,status:'confirmado',note:null};
  }
  if (found!==null) return {...keep,status:'dudoso',note:`Las tarifas de Mercado Libre muestran ${found} pero las publicaciones no coinciden.`};
  if (!fitsListings(current,bounds)) return {...keep,status:'dudoso',note:'Las publicaciones de Mercado Libre no coinciden con el monto conocido.'};
  return {...keep,status:stored?.status??'confirmado',note:stored?.note??null};
}
