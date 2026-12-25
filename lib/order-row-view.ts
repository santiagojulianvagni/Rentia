// Pantalla de Órdenes: la cuenta de arriba en tres cajitas (antes de publicidad − publicidad = te quedó) y el
// aviso chico que aparece solo cuando a una venta le falta un dato. Sin React, para poder probarlo.

import { roundAccount, roundMinus } from './rounding';

export type OrderSummary={sales:number;before:number;beforeEach:number;ads:number;adsEach:number;kept:number;keptEach:number};

// Totales del período y lo que da por venta cobrada. null si no hay ventas cobradas (no hay por qué dividir).
export function orderSummary(input:{profitBeforeAds:number;adSpend:number;orders:number}):OrderSummary|null {
  const sales=Number(input.orders)||0;
  if(!(sales>0))return null;
  const before=Number(input.profitBeforeAds)||0,ads=Math.max(0,Number(input.adSpend)||0),kept=before-ads;
  return {sales,before,beforeEach:before/sales,ads,adsEach:ads/sales,kept,keptEach:kept/sales};
}

// La cuenta de una venta como se muestra en la fila, en el detalle y en las tarjetas: todas salen de acá, así los tres
// lugares dicen lo mismo y las restas cierran.
type AccountInput={total:number;product_cost:number;shipping_cost:number;commission_cost:number;tax_cost:number;additional_cost:number;profit:number};
export function orderAccount(order:AccountInput,ads:number|null,unit=1) {
  const account=roundAccount(Number(order.total)||0,[order.product_cost,order.shipping_cost,order.commission_cost,order.tax_cost,order.additional_cost],order.profit,unit);
  const [product,shipping,commission,tax,additional]=account.costs;
  const after=ads===null?null:roundMinus(order.profit,ads,unit);
  return {product,shipping,commission,tax,additional,costs:account.costs.reduce((sum,value)=>sum+value,0),before:account.result,ads:after?after.minus:null,final:after?after.result:null};
}

export type OrderDataFlag={label:'Falta costo'|'Falta comisión'|'Reclamo abierto';tone:'p-a'|'p-r'};
type FlagInput={items:{cost_source:string}[];commission_source:string;post_sale?:{claims:{status:string}[]}|null};

// "Completa" no se muestra: solo avisamos cuando falta el costo de un producto o la comisión del pago, o si hay
// un reclamo abierto (la ganancia todavía no está confirmada).
export function orderDataFlag(order:FlagInput):OrderDataFlag|null {
  if(order.items.some(item=>item.cost_source==='sin_costo'))return {label:'Falta costo',tone:'p-a'};
  if(order.commission_source==='Sin costo de pago informado'||order.commission_source==='Mercado Libre · cargo pendiente')return {label:'Falta comisión',tone:'p-a'};
  if(order.post_sale?.claims.some(claim=>claim.status==='opened'))return {label:'Reclamo abierto',tone:'p-r'};
  return null;
}
