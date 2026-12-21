import { breakEvenRoas, perOrder, roasVerdict, type RoasVerdict } from './ad-allocation';

// Franja finita de publicidad del Dashboard: ROAS mínimo para no perder plata, tu ROAS y lo que te queda por
// pedido después de publicidad. Mismas cuentas y el mismo criterio que la tarjeta de Publicidad.
// null cuando no hay que mostrarla: sin margen antes de publicidad, sin pedidos o sin gasto en publicidad.
export type BreakEvenStripData={min:number;roas:number;verdict:RoasVerdict;profit:number;meter:{fill:number;mark:number}};

export function breakEvenStrip(input:{revenue:number;orders:number;profitBeforeAds:number;adSpend:number}):BreakEvenStripData|null {
  const min=breakEvenRoas(input.revenue,input.profitBeforeAds),ads=input.adSpend||0;
  const numbers=perOrder({revenue:input.revenue,orders:input.orders,profitBeforeAds:input.profitBeforeAds,adSpend:ads});
  if(min===null||!numbers||!(ads>0))return null;
  const roas=input.revenue/ads;
  return {min,roas,verdict:roasVerdict(roas,min),profit:numbers.profit,meter:breakEvenMeter(min,roas)};
}

// Rayita: hasta dónde llega tu ROAS y dónde cae el mínimo, en % del ancho. La escala va hasta el doble del
// mínimo (o un poco más que tu ROAS si lo pasa), igual que el medidor de la tarjeta de Publicidad.
export function breakEvenMeter(min:number,roas:number) {
  const max=Math.max(min*2,roas*1.15),at=(value:number)=>Math.min(100,Math.max(0,value/max*100));
  return {fill:at(roas),mark:at(min)};
}

// Frase de "Tu ROAS" en el detalle. "Al límite" va del 95 % al 115 % del mínimo, así que puede quedar apenas abajo.
export function roasSentence(roas:number,min:number) {
  const verdict=roasVerdict(roas,min);
  if(verdict==='rentable')return 'Estás bien arriba del mínimo.';
  if(verdict==='pierde')return 'Estás abajo del mínimo: la publicidad se come la ganancia.';
  return roas>=min?'Estás arriba del mínimo, pero cerca.':'Estás apenas abajo del mínimo.';
}
