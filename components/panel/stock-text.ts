import { dayFromToday, type inventoryPlan } from '../../lib/inventory-plan';
import { argentinaDay } from '../../lib/local-date';

// Cómo se escriben las cantidades y las fechas en Inventario.
const day=new Intl.DateTimeFormat('es-AR',{day:'numeric',month:'long',timeZone:'UTC'}),withYear=new Intl.DateTimeFormat('es-AR',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'});
const today=()=>argentinaDay(new Date().toISOString());
// Con el año solo si no es el de hoy.
export const dayText=(date:string)=>(date.slice(0,4)===today().slice(0,4)?day:withYear).format(new Date(`${date}T12:00:00Z`));
export const saleDay=(at:string)=>dayText(argentinaDay(at));
export const rateText=(value:number)=>value.toFixed(2).replace('.',',');
export const durText=(days:number)=>days<365||Math.round(days/36.5)===10?Math.round(days)===1?'1 día':`${Math.round(days)} días`:`${(days/365).toFixed(1).replace('.0','').replace('.',',')} años`;
// null: hay que pedir hoy.
export const orderText=(plan:ReturnType<typeof inventoryPlan>,now:number)=>plan.daysToOrder!==null&&plan.daysToOrder<=0?null:dayText(dayFromToday(plan.daysToOrder||0,now));
