import { argentinaDay } from './local-date';

// Barra de uso del plan: ventas del mes calendario (hora argentina) contra el tope del plan, con la
// misma cuenta que usa el tope (QUOTA_ORDER_SQL). Se reinicia el 1 de cada mes.
const MONTHS=['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
// Avisar antes del tope: desde el 85 % del cupo.
export const NEAR_LIMIT=0.85;

export type PlanUsage={
  used:number;limit:number|null;
  percent:number;remaining:number|null;
  monthName:string;nextMonthName:string;
  daysGone:number;daysInMonth:number;daysToReset:number;
  projected:number;state:'unlimited'|'ok'|'near'|'over'|'projected_over';
};

export function planUsage(used:number,limit:number|null,now=new Date()):PlanUsage {
  const day=argentinaDay(now.toISOString());
  const year=Number(day.slice(0,4)),month=Number(day.slice(5,7)),date=Number(day.slice(8,10));
  const daysInMonth=new Date(Date.UTC(year,month,0)).getUTCDate();
  const safeUsed=Math.max(0,Math.round(used));
  // Proyección lineal: lo vendido hasta hoy (incluido) repartido en los días que van, por el mes entero.
  const projected=Math.round(safeUsed/date*daysInMonth);
  const base={used:safeUsed,limit,monthName:MONTHS[month-1],nextMonthName:MONTHS[month%12],daysGone:date,daysInMonth,daysToReset:daysInMonth-date+1,projected};
  if(limit===null)return {...base,percent:0,remaining:null,state:'unlimited'};
  const percent=limit>0?Math.min(100,safeUsed/limit*100):100;
  const remaining=Math.max(0,limit-safeUsed);
  const state=safeUsed>=limit?'over':safeUsed>=limit*NEAR_LIMIT?'near':projected>limit?'projected_over':'ok';
  return {...base,percent,remaining,state};
}

// Plan recomendado con la misma cuenta que la barra (no con "los últimos 30 días"): las ventas del mes que
// cuentan para el tope, más las que quedaron guardadas aparte por el tope, llevadas a fin de mes al ritmo
// de hoy. Es el primer plan que cubre eso; si ninguno alcanza, el más grande de la lista (con Shopify, Pro).
export function recommendedForUsage<T extends {orders:number|null}>(plans:T[],used:number,skipped=0,now=new Date()) {
  const usage=planUsage(Math.max(0,used)+Math.max(0,skipped),null,now);
  const plan=plans.find(item=>item.orders!==null&&usage.projected<=item.orders)??plans[plans.length-1];
  return {plan,projected:usage.projected,monthName:usage.monthName};
}
