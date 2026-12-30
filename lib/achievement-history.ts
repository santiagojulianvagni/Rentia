// Récords y logros de la tienda ("Mis logros"), recalculados desde las ventas por día.
// Usa los mismos mínimos que el festejo del panel (lib/mascot.ts) para que "récord" signifique
// lo mismo en los dos lugares. No se guarda nada: si cambia el historial, cambian los logros.

import type { SalesDay } from './mascot';

// Las mismas metas de ventas que festeja el panel (ORDER_MILESTONES en lib/mascot.ts; una prueba
// verifica que coincidan). Van repetidas para que este archivo no dependa del otro al ejecutarse.
export const ORDER_MILESTONES=[10,50,100,250,500,1000,2500,5000,10000,25000,50000,100000];

// sales: el día con más ventas (cantidad). profit: el mes con más ganancia. goal: la meta del mes que puso la tienda.
export type AchievementKind='day'|'sales'|'week'|'month'|'profit'|'orders'|'goal'|'streak'|'growth';
export type AchievementEvent={
  id:string;kind:AchievementKind;date:string;value:number;previous:number|null;previousDate:string|null;
  // Ya hay una marca mejor del mismo tipo.
  superseded?:boolean;
  // Racha que sigue en curso.
  ongoing?:boolean;
};
export type RecordKind='day'|'sales'|'week'|'month'|'profit'|'streak';
export type MonthProfit={month:string;profit:number};
export type GoalReached={month:string;amount:number;reachedOn:string|null};
export type AchievementHistory={
  events:AchievementEvent[];
  records:Partial<Record<RecordKind,AchievementEvent>>;
  totalOrders:number;
  firstSale:string|null;
  next:{goal:number;remaining:number;progress:number;days:number|null}|null;
  // Lo que falta para que el mes en curso sea el mejor. beaten: ya lo es.
  monthRace:{month:string;current:number;best:number;bestMonth:string;remaining:number;progress:number;beaten:boolean}|null;
  streakNow:{days:number;best:number}|null;
};

const DAY=24*60*60*1000;
const time=(date:string)=>Date.parse(`${date}T00:00:00Z`);
const iso=(value:number)=>new Date(value).toISOString().slice(0,10);
const mondayOf=(date:string)=>{const value=time(date);return iso(value-((new Date(value).getUTCDay()+6)%7)*DAY);};
const lastDay=(month:string)=>{const [year,index]=month.split('-').map(Number);return new Date(Date.UTC(year,index,0)).toISOString().slice(0,10);};
export const MIN_STREAK=7,MIN_GROWTH=3;
const MIN_DAYS=14,MIN_WEEKS=4,MIN_MONTHS=3;

export function achievementHistory(days:SalesDay[],today:string,extra:{profits?:MonthProfit[];goals?:GoalReached[]}={}):AchievementHistory {
  const by=new Map(days.filter(day=>day.date<=today).map(day=>[day.date,day]));
  const withSales=[...by.values()].filter(day=>day.orders>0||day.revenue>0).sort((a,b)=>a.date.localeCompare(b.date));
  if(!withSales.length)return {events:[],records:{},totalOrders:0,firstSale:null,next:{goal:ORDER_MILESTONES[0],remaining:ORDER_MILESTONES[0],progress:0,days:null},monthRace:null,streakNow:null};

  const events:AchievementEvent[]=[],records:AchievementHistory['records']={};
  const add=(event:AchievementEvent)=>{events.push(event);return event;};
  const plain=(id:string,kind:RecordKind,date:string,value:number):AchievementEvent=>({id,kind,date,value,previous:null,previousDate:null});
  let salesDays=0,orders=0,run=0;
  const weekTotals=new Map<string,number>(),monthTotals=new Map<string,number>();
  const done=new Map<string,AchievementEvent>();
  const streaks:AchievementEvent[]=[];
  const closeRun=(end:string,ongoing=false)=>{if(run>=2)streaks.push({...plain(`streak-${iso(time(end)-(run-1)*DAY)}`,'streak',end,run),...(ongoing?{ongoing:true}:{})});};

  for(let value=time(withSales[0].date);value<=time(today);value+=DAY){
    const date=iso(value),day=by.get(date)||{date,orders:0,revenue:0};

    // Mejor día, en plata y en cantidad.
    for(const [kind,amount] of [['day',day.revenue],['sales',day.orders]] as const){
      const best=records[kind];
      if(!(amount>0)||best&&amount<=best.value)continue;
      const event=plain(`${kind}-${date}`,kind,date,amount);
      if(best&&salesDays>=MIN_DAYS){event.previous=best.value;event.previousDate=best.date;add(event);}
      records[kind]=event;
    }
    if(day.revenue>0)salesDays++;

    // Metas de ventas.
    const before=orders;orders+=day.orders;
    for(const goal of ORDER_MILESTONES)if(before<goal&&orders>=goal)add({id:`orders-${goal}`,kind:'orders',date,value:goal,previous:null,previousDate:null});

    // Días seguidos vendiendo: un solo logro por racha, con lo que duró.
    if(day.orders>0)run++;
    else if(date<today){closeRun(iso(value-DAY));run=0;}

    // Mejor semana y mejor mes: el día en que el período supera al mejor anterior.
    for(const [key,totals,kind,minimum] of [[mondayOf(date),weekTotals,'week',MIN_WEEKS],[date.slice(0,7),monthTotals,'month',MIN_MONTHS]] as const){
      const id=`${kind}-${key}`;
      totals.set(key,(totals.get(key)||0)+day.revenue);
      if(done.has(id)||day.revenue<=0)continue;
      const previous=[...totals.entries()].filter(([other,total])=>other<key&&total>0);
      if(previous.length<minimum)continue;
      const best=previous.reduce((a,b)=>b[1]>a[1]?b:a);
      if(totals.get(key)!>best[1])done.set(id,add({id,kind,date,value:0,previous:best[1],previousDate:best[0]}));
    }
  }
  // La racha de hoy sigue viva si la última venta fue hoy o ayer.
  const soldToday=(by.get(today)?.orders||0)>0;
  if(run>0)closeRun(soldToday?today:iso(time(today)-DAY),true);

  // El valor de una semana o un mes es el total final (o el acumulado si sigue en curso).
  for(const event of done.values())event.value=(event.kind==='week'?weekTotals:monthTotals).get(event.id.slice(event.kind.length+1))||0;
  for(const [kind,totals] of [['week',weekTotals],['month',monthTotals]] as const){
    const best=[...totals.entries()].reduce<[string,number]|null>((a,b)=>b[1]>0&&(!a||b[1]>a[1])?b:a,null);
    if(best)records[kind]=done.get(`${kind}-${best[0]}`)??plain(`${kind}-${best[0]}`,kind,kind==='month'?`${best[0]}-01`:best[0],best[1]);
  }

  // Rachas: figuran las de una semana o más; la mejor es el récord.
  for(const streak of streaks)if(streak.value>=MIN_STREAK)add(streak);
  const longest=streaks.reduce<AchievementEvent|null>((a,b)=>!a||b.value>a.value?b:a,null);
  if(longest)records.streak=longest;

  // Semanas seguidas creciendo: también un logro por racha, con las semanas ya cerradas.
  let growth=0;
  const endGrowth=(monday:string)=>{if(growth>=MIN_GROWTH)add({id:`growth-${monday}`,kind:'growth',date:iso(time(monday)+6*DAY),value:growth,previous:null,previousDate:null});growth=0;};
  for(let monday=time(mondayOf(withSales[0].date));;monday+=7*DAY){
    if(iso(monday+6*DAY)>=today){endGrowth(iso(monday-7*DAY));break;}
    const now=weekTotals.get(iso(monday))||0,prev=weekTotals.get(iso(monday-7*DAY))||0;
    if(prev>0&&now>prev)growth++;else endGrowth(iso(monday-7*DAY));
  }

  // El mes que más ganó: solo meses terminados y con ganancia.
  const profits=[...(extra.profits||[])].filter(item=>item.month<today.slice(0,7)).sort((a,b)=>a.month.localeCompare(b.month));
  profits.forEach((item,index)=>{
    const best=records.profit;
    if(!(item.profit>0)||best&&item.profit<=best.value)return;
    const event=plain(`profit-${item.month}`,'profit',lastDay(item.month),item.profit);
    if(best&&index>=MIN_MONTHS){event.previous=best.value;event.previousDate=best.id.slice(7);add(event);}
    records.profit=event;
  });

  // La meta del mes: si puso varias, vale la más alta que cumplió.
  const goals=new Map<string,GoalReached>();
  for(const goal of extra.goals||[])if(goal.reachedOn&&goal.reachedOn<=today&&goal.amount>(goals.get(goal.month)?.amount||0))goals.set(goal.month,goal);
  for(const goal of goals.values())add({id:`goal-${goal.month}`,kind:'goal',date:goal.reachedOn!,value:goal.amount,previous:null,previousDate:null});

  const bestGrowth=events.filter(event=>event.kind==='growth').reduce<AchievementEvent|null>((a,b)=>!a||b.value>=a.value?b:a,null);
  for(const event of events){
    if(event.kind==='orders'||event.kind==='goal')continue;
    if(event.kind==='growth'?event!==bestGrowth:records[event.kind]?.id!==event.id)event.superseded=true;
  }

  // Lo próximo.
  const goal=ORDER_MILESTONES.find(value=>value>orders),reached=[...ORDER_MILESTONES].reverse().find(value=>value<=orders)||0;
  const since=iso(time(today)-29*DAY),recent=withSales.filter(day=>day.date>=since).reduce((sum,day)=>sum+day.orders,0);
  const month=today.slice(0,7),current=monthTotals.get(month)||0;
  const past=[...monthTotals.entries()].filter(([key,total])=>key<month&&total>0),target=past.length?past.reduce((a,b)=>b[1]>a[1]?b:a):null;
  return {
    events:events.sort((a,b)=>b.date.localeCompare(a.date)||order(b.kind)-order(a.kind)),
    records,totalOrders:orders,firstSale:withSales[0].date,
    next:goal?{goal,remaining:goal-orders,progress:Math.max(0,Math.min(1,(orders-reached)/(goal-reached))),days:recent>0?Math.ceil((goal-orders)/(recent/30)):null}:null,
    monthRace:target?{month,current,best:target[1],bestMonth:target[0],remaining:Math.max(0,target[1]-current),progress:Math.min(1,current/target[1]),beaten:current>target[1]}:null,
    streakNow:{days:run,best:Math.max(longest?.value||0,run)},
  };
}

// Dentro del mismo día, primero lo más importante.
const order=(kind:AchievementKind)=>({goal:9,orders:8,profit:7,month:6,week:5,growth:4,streak:3,day:2,sales:1})[kind];
