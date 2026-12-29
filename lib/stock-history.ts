// Historial del stock: una foto por día. El punto de hoy sale de lo que se ve en pantalla.
export type StockDay={day:string;value:number;units:number;deadValue:number};
export const HISTORY_DAYS=90;
const back=(day:string,days:number)=>new Date(Date.parse(`${day}T00:00:00Z`)-days*86_400_000).toISOString().slice(0,10);
export function stockHistory(saved:StockDay[],now:Omit<StockDay,'day'>,today:string) {
  const from=back(today,HISTORY_DAYS),days=[...saved.filter(item=>item.day>=from&&item.day<today).sort((a,b)=>a.day.localeCompare(b.day)),{day:today,...now}];
  // Contra hace 30 días o, si todavía no hay tanto, contra la primera foto.
  const base=days.filter(item=>item.day<=back(today,30)).at(-1)||(days.length>1?days[0]:null);
  return {days,change:base?{day:base.day,days:Math.round((Date.parse(`${today}T00:00:00Z`)-Date.parse(`${base.day}T00:00:00Z`))/86_400_000),before:base.value,amount:now.value-base.value,units:now.units-base.units}:null};
}
