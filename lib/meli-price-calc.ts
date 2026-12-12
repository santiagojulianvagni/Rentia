// Cálculo del simulador de precio de Mercado Libre, sin red: lo usan el servidor y la pantalla.

// Monto desde el que Mercado Libre obliga a ofrecer envío gratis en Argentina (regla de Mercado Libre;
// no lo informa por API). Si Mercado Libre lo cambia, se actualiza acá.
export const DEFAULT_FREE_SHIPPING_THRESHOLD=33000;

export type MeliListing={id:string;title:string;price:number;currency:string;site:string;listingType:string;categoryId:string|null;mode:string|null;logisticType:string|null;freeShipping:boolean;mandatoryFree:boolean;thumbnail:string|null};

export type MeliPriceSide={price:number;saleFee:number;percentage:number|null;fixedFee:number;freeShipping:boolean;mandatoryFree:boolean;shipping:number;shippingKnown:boolean;billableWeight:number|null};

type UnknownRecord=Record<string,unknown>;
const record=(value:unknown):UnknownRecord=>value&&typeof value==='object'&&!Array.isArray(value)?value as UnknownRecord:{};
const amount=(value:unknown)=>{const n=typeof value==='string'&&value.trim()!==''?Number(value):value;return typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<1e12?n:null;};

// Respuesta de /sites/{site}/listing_prices (a veces viene como lista dentro de otra lista).
// sale_fee_amount ya incluye el costo fijo por unidad: no hay que sumarlo de nuevo.
export function parseSaleFee(value:unknown,listingType:string) {
  const rows=(Array.isArray(value)?value.flat():[value]).map(record);
  const row=rows.find(entry=>entry.listing_type_id===listingType)||(rows.length===1?rows[0]:null);
  if (!row) return null;
  const details=record(row.sale_fee_details),saleFee=amount(row.sale_fee_amount);
  if (saleFee===null) return null;
  return {saleFee,percentage:amount(details.percentage_fee),fixedFee:amount(details.fixed_fee)??0};
}

// Respuesta de /users/{id}/shipping_options/free: lo que paga el vendedor por el envío y el peso facturable.
export function parseShippingCost(value:unknown) {
  const coverage=record(record(value).coverage),country=record(coverage.all_country),discount=record(coverage.discount);
  const cost=amount(country.list_cost);
  if (cost===null) return null;
  return {cost,billableWeight:amount(country.billable_weight),discountRate:amount(discount.rate)};
}

export type MeliPriceCosts={unitCost:number;taxRate:number;otherRate:number};

// Cuánto te queda de una venta a ese precio: precio menos cargo por venta (comisión + costo fijo),
// envío que pagás, impuestos y otros costos variables de tu tienda y el costo del producto.
export function simulateMeliPrice(side:MeliPriceSide,costs:MeliPriceCosts) {
  const taxes=side.price*Math.max(0,costs.taxRate),other=side.price*Math.max(0,costs.otherRate),product=Math.max(0,costs.unitCost);
  const commission=Math.max(0,side.saleFee-side.fixedFee);
  const beforeCost=side.price-side.saleFee-side.shipping-taxes-other;
  const profit=beforeCost-product;
  return {
    price:side.price,beforeCost,profit,margin:side.price>0?profit/side.price:null,
    lines:[
      {key:'commission',label:`Cargo por venta${side.percentage!==null?` (${String(side.percentage).replace('.',',')} %)`:''}`,amount:-commission},
      ...(side.fixedFee?[{key:'fixed',label:'Costo fijo por unidad',amount:-side.fixedFee}]:[]),
      ...(side.freeShipping?[{key:'shipping',label:side.mandatoryFree?'Envío gratis que pagás (obligatorio)':'Envío gratis que pagás',amount:-side.shipping}]:[]),
      ...(taxes?[{key:'taxes',label:'Impuestos',amount:-taxes}]:[]),
      ...(other?[{key:'other',label:'Otros costos variables',amount:-other}]:[]),
      {key:'product',label:'Costo del producto',amount:-product},
    ],
  };
}
