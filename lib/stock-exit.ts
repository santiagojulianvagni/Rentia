// Plata parada: hasta qué precio se puede bajar un producto sin perder. La comisión, los impuestos y el envío salen de
// lo que le costaron a la tienda sus últimas ventas en ese canal. No incluye publicidad.
type SaleRow={variant_id:number;provider:string;units_sold:number;revenue:number;shipping_cost:number;commission_cost:number;tax_cost:number;additional_cost:number};
export type SaleCosts={rate:number;shipping:number};
const num=(value:unknown)=>Number(value)||0;

function costsOf(rows:SaleRow[]):SaleCosts|null {
  const sum=(pick:(row:SaleRow)=>number)=>rows.reduce((total,row)=>total+num(pick(row)),0),revenue=sum(row=>row.revenue),units=sum(row=>row.units_sold);
  if(!(units>0&&revenue>0))return null;
  return {rate:sum(row=>row.commission_cost+row.tax_cost+row.additional_cost)/revenue,shipping:sum(row=>row.shipping_cost)/units};
}
export function saleCostsByChannel(rows:SaleRow[]) {
  const channels=new Map<string,SaleCosts>();
  for(const provider of new Set(rows.map(row=>row.provider))){const costs=costsOf(rows.filter(row=>row.provider===provider));if(costs)channels.set(provider,costs);}
  return channels;
}

// Se redondea para arriba a $ 100: nunca queda un precio que pierda.
export type Exit={floor:number;room:'baja'|'justo'};
export function exitPrice(item:{cost:number;price:number},costs:SaleCosts|undefined):Exit|null {
  if(!costs||!(item.cost>0)||costs.rate>=.95)return null;
  const floor=Math.ceil((item.cost+costs.shipping)/(1-costs.rate)/100-1e-9)*100;
  return {floor,room:item.price>floor?'baja':'justo'};
}
