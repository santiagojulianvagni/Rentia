// Pagos anotados para el Cashflow: plata que vas a pagar en una fecha y que Rentia no ve sola (por
// ejemplo, el pedido de stock que sugiere Inventario). Salen del calendario del Cashflow en su fecha,
// igual que los pagos pendientes de importaciones. Se guardan en pesos.
// dailyUnits: lo que vendía por día el producto cuando se anotó el pedido. Con eso el calendario sabe
// cuántos días de reposición cubre el pedido y no vuelve a descontar esa mercadería (ver weeklySchedule).

export type PlannedPayment={id:number;name:string;amount:number;date:string;variantId:number|null;units:number|null;dailyUnits?:number|null};
export type PlannedPaymentInput=Omit<PlannedPayment,'id'>;
export const MAX_PLANNED_PAYMENTS=200;

// Pedido de stock: unidades × costo de cada una, en la fecha en que se pide. Sin unidades o sin costo
// no hay nada que anotar (null).
export function stockOrderPayment(input:{productName:string;variantId:number;units:number;unitCost:number;date:string;dailyUnits?:number|null}):PlannedPaymentInput|null {
  const units=Math.max(0,Math.round(Number(input.units)||0)),cost=Math.max(0,Number(input.unitCost)||0);
  if(!units||!cost)return null;
  const daily=Number(input.dailyUnits);
  return {name:`Pedido · ${input.productName.trim().slice(0,80)} (${units.toLocaleString('es-AR')} u.)`,amount:Math.round(units*cost*100)/100,date:input.date,variantId:input.variantId,units,dailyUnits:Number.isFinite(daily)&&daily>0?Math.round(daily*10000)/10000:null};
}

// Para el calendario: los vencidos (fecha anterior a hoy) caen en la semana de hoy. Los pedidos de
// stock (con unidades) llevan también sus unidades y lo que vendía por día.
export function plannedOutflows(items:Array<Pick<PlannedPayment,'name'|'amount'|'date'>&Partial<Pick<PlannedPayment,'units'|'dailyUnits'>>>,today:string) {
  return items.filter(item=>item.amount>0).map(item=>({name:item.name,date:item.date>today?item.date:today,amount:item.amount,...(item.units?{units:item.units,dailyUnits:item.dailyUnits??null}:{})})).sort((a,b)=>a.date.localeCompare(b.date));
}
