import type {SaleCosts} from './stock-exit';

// Con más mercadería que la de un año, la plata queda parada aunque cada venta deje. Se sugiere traer para seis meses.
const SLOW_DAYS=365,ENOUGH_DAYS=180;
// ¿Conviene traerlo? Cuánto deja cada venta con el costo de esta importación, cuánto dura y cuándo se recupera la plata.
// La comisión, los impuestos y el envío salen de las últimas ventas de la tienda en ese canal.
export type WorthInput={unit:number|null;spend:number|null;units:number;price:number|null;costs:SaleCosts|null;adRate:number;perDay:number;stock:number};
export type Worth={fees:number;shipping:number;perSale:number;margin:number;ads:number;afterAds:number;state:'conviene'|'lento'|'justo'|'pierde';enough:number|null;lasts:number|null;recoverUnits:number|null;recoverDays:number|null};

export function importWorth({unit,spend,units,price,costs,adRate,perDay,stock}:WorthInput):Worth|null {
  if(unit===null||!price||!(price>0)||!costs)return null;
  const fees=price*costs.rate,shipping=costs.shipping,perSale=price-fees-shipping-unit,ads=price*Math.max(0,adRate),afterAds=perSale-ads;
  // Lo que entra por venta para recuperar lo que se puso, sin contar el costo (que es justamente esa plata).
  const cash=price-fees-shipping-ads,need=spend!==null&&cash>0?Math.ceil(spend/cash-1e-9):null;
  const recoverUnits=need!==null&&need<=units?need:null;
  const have=Math.max(0,stock),lasts=perDay>0?(have+units)/perDay:null,slow=lasts!==null&&lasts>SLOW_DAYS;
  // Primero se vende lo que ya había: recién después empieza a salir lo que llega.
  return {fees,shipping,perSale,margin:perSale/price,ads,afterAds,state:perSale<=0?'pierde':afterAds<=0?'justo':slow?'lento':'conviene',
    lasts,enough:slow?Math.max(0,Math.ceil(perDay*ENOUGH_DAYS-have)):null,recoverUnits,recoverDays:recoverUnits!==null&&perDay>0?(have+recoverUnits)/perDay:null};
}
