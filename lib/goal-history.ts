// Qué día del mes se llegó a la meta de facturación.
export type DayRevenue={date:string;revenue:number};

export function goalReachedOn(days:DayRevenue[],amount:number):string|null {
  if(!(amount>0))return null;
  let total=0;
  for(const day of [...days].sort((a,b)=>a.date.localeCompare(b.date))){total+=day.revenue;if(total>=amount)return day.date;}
  return null;
}
