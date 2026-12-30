import { argentinaDay } from './local-date';

// Barra de uso del plan: ventas del mes calendario (hora argentina) contra el tope del plan, con la
// misma cuenta que usa el tope (QUOTA_ORDER_SQL). Se reinicia el 1 de cada mes.
const MONTHS=['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
// Avisar antes del tope: desde el 85 % del cupo.
export const NEAR_LIMIT=0.85;
// Con menos días que estos, lo vendido en el mes no alcanza para estimar cómo termina.
export const PACE_DAYS=7;

// Ventas de un mes que cuentan para el plan. skipped: las que quedaron guardadas aparte por el tope.
export type MonthSales={month:string;sales:number;skipped:number};
export type PlanUsage={
  used:number;limit:number|null;
  percent:number;remaining:number|null;
  monthName:string;nextMonthName:string;
  daysGone:number;daysInMonth:number;daysToReset:number;
  // known: hay con qué estimar el cierre del mes. Si no, projected es lo vendido hasta ahora.
  projected:number;known:boolean;state:'unlimited'|'ok'|'near'|'over'|'projected_over';
};
export const monthLabel=(month:string)=>MONTHS[Number(month.slice(5,7))-1]??'';

// El mes que está n meses antes (AAAA-MM).
export function monthsBefore(month:string,count:number) {
  const index=Number(month.slice(0,4))*12+Number(month.slice(5,7))-1-count;
  return `${Math.floor(index/12)}-${String(index%12+1).padStart(2,'0')}`;
}
const total=(row:MonthSales)=>row.sales+row.skipped;

// Los últimos `count` meses terminados, desde el primero con ventas (los meses sin ventas del medio cuentan como 0).
export function finishedMonths(months:MonthSales[],now=new Date(),count=3):MonthSales[] {
  const current=argentinaDay(now.toISOString()).slice(0,7),rows=new Map(months.map(row=>[row.month,row]));
  const first=months.filter(row=>total(row)>0).map(row=>row.month).sort()[0];
  if(!first)return [];
  return Array.from({length:count},(_,index)=>monthsBefore(current,count-index)).filter(month=>month>=first).map(month=>rows.get(month)??{month,sales:0,skipped:0});
}

export function planUsage(used:number,limit:number|null,now=new Date(),months:MonthSales[]=[]):PlanUsage {
  const day=argentinaDay(now.toISOString());
  const year=Number(day.slice(0,4)),month=Number(day.slice(5,7)),date=Number(day.slice(8,10));
  const daysInMonth=new Date(Date.UTC(year,month,0)).getUTCDate();
  const safeUsed=Math.max(0,Math.round(used));
  // Los primeros días del mes se completa con el ritmo de los meses anteriores: cinco ventas el día 1 no son 155 en el mes.
  // Después, proyección lineal: lo vendido hasta hoy (incluido) repartido en los días que van, por el mes entero.
  const before=finishedMonths(months,now),usual=before.length?before.reduce((sum,row)=>sum+total(row),0)/before.length/30.4:null;
  const early=date<PACE_DAYS,known=!early||usual!==null;
  const projected=!early?Math.round(safeUsed/date*daysInMonth):usual===null?safeUsed:Math.round(safeUsed+usual*(daysInMonth-date));
  const base={used:safeUsed,limit,monthName:MONTHS[month-1],nextMonthName:MONTHS[month%12],daysGone:date,daysInMonth,daysToReset:daysInMonth-date+1,projected,known};
  if(limit===null)return {...base,percent:0,remaining:null,state:'unlimited'};
  const percent=limit>0?Math.min(100,safeUsed/limit*100):100;
  const remaining=Math.max(0,limit-safeUsed);
  const state=safeUsed>=limit?'over':safeUsed>=limit*NEAR_LIMIT?'near':known&&projected>limit?'projected_over':'ok';
  return {...base,percent,remaining,state};
}

// Plan recomendado con la misma cuenta que la barra (no con "los últimos 30 días"): el primer plan que cubre cómo va a
// cerrar este mes y los últimos tres terminados. Un solo mes fuera de lo común no hace recomendar un plan más caro: con
// tres meses se mira el segundo más alto y el pico se avisa aparte. Las guardadas aparte por el tope también cuentan.
// Si ninguno alcanza, el más grande de la lista (con Shopify, Pro).
export function recommendedForUsage<T extends {orders:number|null}>(plans:T[],used:number,skipped=0,now=new Date(),months:MonthSales[]=[]) {
  const usage=planUsage(Math.max(0,used)+Math.max(0,skipped),null,now,months);
  const before=finishedMonths(months,now),totals=before.map(total);
  const sorted=[...totals].sort((a,b)=>b-a);
  const need=Math.max(usage.projected,sorted[sorted.length>=3?1:0]??0);
  const covers=(orders:number|null)=>orders!==null&&need<=orders;
  const plan=plans.find(item=>covers(item.orders))??plans[plans.length-1];
  // El mejor mes del último año, si ese mes no hubiera entrado en el plan recomendado.
  const peak=finishedMonths(months,now,12).reduce<MonthSales|null>((best,row)=>!best||total(row)>total(best)?row:best,null);
  return {plan,projected:usage.projected,known:usage.known,monthName:usage.monthName,
    need,low:totals.length?Math.min(...totals):null,high:totals.length?Math.max(...totals):null,finished:before.length,
    peak:peak&&plan.orders!==null&&total(peak)>plan.orders?{month:peak.month,sales:total(peak)}:null};
}

// Los doce meses del gráfico, con el actual al final. Los de antes de la primera venta no se muestran.
export function planMonths(months:MonthSales[],now=new Date()):MonthSales[] {
  const current=argentinaDay(now.toISOString()).slice(0,7),row=months.find(item=>item.month===current)??{month:current,sales:0,skipped:0};
  return [...finishedMonths(months,now,11),row];
}
