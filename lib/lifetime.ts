// Cuánto vale un cliente: lo que deja cada uno desde su primera compra (con sus costos reales, antes de publicidad y de gastos
// fijos), lo que costó conseguirlo y hasta cuánto conviene pagar. Siempre compara a las mismas personas: las que compraron por
// primera vez desde `start`, contra la publicidad de esos mismos días. Usa el código seudónimo del comprador.
import {argentinaDay, argentinaMonth} from './local-date';

const DAY=86_400_000;
export type LifeOrder={provider:string;orderId:string;customerKey:string|null;createdAt:string;firstOrderAt:string|null;total:number;profit?:number|null};
export type LifeItem={provider:string;orderId:string;productId:string|null;name:string;quantity:number;revenue:number};
export type AdDay={date:string;spend:number};
// first: lo que deja la primera compra; later: lo que dejan después las que siguen. Promedios por cliente; null sin costos cargados.
export type Worth={customers:number;known:number;spend:number;cost:number|null;first:number|null;later:number|null;worth:number|null;left:number|null};
// recovered: 0 = con la primera compra; 1 = el mismo mes con otra compra; 2 en adelante = tantos meses después más 1; null = todavía no.
export type MonthWorth=Worth&{month:string;current:boolean;recovered:number|null};
export type Cohort={month:string;customers:number;small:boolean;months:Array<{back:number;value:number|null}>};
export type EntryWorth={name:string;image:string|null;customers:number;first:number;later:number;worth:number};

// RECENT: los clientes "de ahora". MATURE: hace cuánto tiene que haber comprado alguien para saber si vuelve.
export const RECENT_DAYS=90,MATURE_DAYS=90,SMALL_GROUP=10,FEW_CUSTOMERS=30,MIN_BACK=3,MIN_PRODUCT=5;
const MIN_RECENT=10,MIN_MATURE=20,MIN_NOW=5;
const median=(values:number[])=>{const sorted=[...values].sort((a,b)=>a-b),middle=Math.floor(sorted.length/2);return sorted.length%2?sorted[middle]:(sorted[middle-1]+sorted[middle])/2;};
const sum=<T>(rows:T[],value:(row:T)=>number)=>rows.reduce((total,row)=>total+value(row),0);
const average=<T>(rows:T[],value:(row:T)=>number)=>rows.length?sum(rows,value)/rows.length:null;
const monthsBetween=(from:string,to:string)=>{const [a,b]=from.split('-').map(Number),[c,d]=to.split('-').map(Number);return (c-a)*12+(d-b);};
const nextMonth=(month:string)=>{const [year,number]=month.split('-').map(Number);return new Date(Date.UTC(year,number,1)).toISOString().slice(0,7);};

/** El primer día que se mira: el 1° de hace 11 meses, así cada mes se compara entero con su publicidad. */
export function lifetimeStart(today:string,visible:string|null=null) {
  const [year,month]=today.split('-').map(Number),start=new Date(Date.UTC(year,month-12,1)).toISOString().slice(0,10);
  return visible&&visible>start?visible:start;
}

export type Buyer={key:string;time:number;month:string;orders:LifeOrder[];first:number|null;later:number|null;total:number};
export function buyers(orders:LifeOrder[],start:string):Buyer[] {
  const groups=new Map<string,LifeOrder[]>();
  for(const order of orders) {
    // Quien ya había comprado antes de start no cuenta: no se sabe cuánto costó conseguirlo.
    if(!order.customerKey||!order.firstOrderAt||argentinaDay(order.firstOrderAt)<start)continue;
    const key=`${order.provider}:${order.customerKey}`,list=groups.get(key);
    if(list)list.push(order);else groups.set(key,[order]);
  }
  return [...groups].map(([key,list])=>{
    list.sort((a,b)=>Date.parse(a.createdAt)-Date.parse(b.createdAt));
    const known=list.every(order=>typeof order.profit==='number'),first=known?list[0].profit!:null;
    return {key,time:Date.parse(list[0].createdAt),month:argentinaMonth(list[0].createdAt),orders:list,first,later:known?sum(list.slice(1),order=>order.profit!):null,total:sum(list,order=>order.total)};
  });
}

export function worthOf(people:Buyer[],spend:number):Worth {
  const known=people.filter(person=>person.first!==null),first=average(known,person=>person.first!),later=average(known,person=>person.later!);
  const worth=first===null?null:first+later!,cost=spend>0&&people.length?spend/people.length:null;
  return {customers:people.length,known:known.length,spend,cost,first,later,worth,left:worth===null||cost===null?null:worth-cost};
}

// Lo que dejó cada cliente del grupo, en promedio, hasta `offset` meses después de su primera compra.
const valueUntil=(people:Buyer[],month:string,offset:number)=>average(people.filter(person=>person.first!==null),person=>sum(person.orders.filter(order=>monthsBetween(month,argentinaMonth(order.createdAt))<=offset),order=>order.profit!));

export function customerWorth(input:{orders:LifeOrder[];ads:AdDay[];items?:LifeItem[];products?:Map<string,{image:string|null}>;start:string;now:number}) {
  const {start,now}=input,today=argentinaDay(new Date(now).toISOString()),thisMonth=today.slice(0,7),people=buyers(input.orders,start);
  const ads=input.ads.filter(day=>day.date>=start&&day.date<=today),spendIn=(since:string,until:string)=>sum(ads.filter(day=>day.date>=since&&day.date<=until),day=>day.spend);
  const dayAgo=(days:number)=>argentinaDay(new Date(now-(days-1)*DAY).toISOString()),since=(days:number)=>people.filter(person=>argentinaDay(person.orders[0].createdAt)>=dayAgo(days));

  // Mes por mes, desde el primero con clientes o con publicidad.
  const months:MonthWorth[]=[],cohorts:Cohort[]=[];
  for(let month=start.slice(0,7);month<=thisMonth;month=nextMonth(month)) {
    const group=people.filter(person=>person.month===month),spend=spendIn(`${month}-01`,`${month}-31`);
    if(!months.length&&!group.length&&spend<=0)continue;
    const row=worthOf(group,spend),age=monthsBetween(month,thisMonth);
    let recovered:number|null=null;
    if(row.cost!==null&&row.first!==null) {
      if(row.first>=row.cost)recovered=0;
      else for(let offset=0;offset<=age&&recovered===null;offset++)if(valueUntil(group,month,offset)!>=row.cost)recovered=offset+1;
    }
    months.push({...row,month,current:month===thisMonth,recovered});
    if(group.length)cohorts.push({month,customers:group.length,small:group.length<SMALL_GROUP,months:Array.from({length:age+1},(_,offset)=>({
      back:group.filter(person=>person.orders.slice(1).some(order=>monthsBetween(month,argentinaMonth(order.createdAt))===offset)).length,
      value:valueUntil(group,month,offset),
    }))});
  }

  const total=worthOf(people,sum(ads,day=>day.spend)),repeat=people.filter(person=>person.orders.length>1),knownRepeat=repeat.filter(person=>person.first!==null);
  const gaps=people.flatMap(person=>person.orders.slice(1).map((order,index)=>(Date.parse(order.createdAt)-Date.parse(person.orders[index].createdAt))/DAY));
  const back=(days:number)=>{const eligible=people.filter(person=>now-person.time>=days*DAY),returned=eligible.filter(person=>person.orders.slice(1).some(order=>Date.parse(order.createdAt)-person.time<=days*DAY));return {days,eligible:eligible.length,rate:eligible.length?returned.length/eligible.length:null};};

  // Hasta cuánto pagar hoy: la primera compra de los que llegan ahora, más lo que dejan después los que ya tuvieron tiempo de volver.
  const recent=since(RECENT_DAYS).filter(person=>person.first!==null),all=people.filter(person=>person.first!==null),mature=all.filter(person=>now-person.time>=MATURE_DAYS*DAY);
  const isRecent=recent.length>=MIN_RECENT,first=average(isRecent?recent:all,person=>person.first!),later=average(mature.length>=MIN_MATURE?mature:all,person=>person.later!);
  const nowDays=since(30).length>=MIN_NOW?30:since(90).length>=MIN_NOW?90:null,nowSpend=nowDays?spendIn(dayAgo(nowDays),today):0,nowCustomers=nowDays?since(nowDays).length:0;
  const max=first===null?null:first+later!,cost=nowDays&&nowSpend>0?nowSpend/nowCustomers:null;
  const limit=max===null||max<=0?null:{first:first!,later:later!,max,good:max/2,isRecent,now:{days:nowDays,spend:nowSpend,customers:nowCustomers,cost},state:cost===null?null:cost<=max/2?'g' as const:cost<=max?'a' as const:'r' as const};

  return {
    start,total,months,cohorts,limit,
    repeat:{customers:repeat.length,rate:people.length?repeat.length/people.length:0,days:gaps.length>=5?median(gaps):null,windows:[30,60,90,180].map(back),counts:[1,2,3].map(count=>people.filter(person=>count<3?person.orders.length===count:person.orders.length>=3).length)},
    // Lo que deja, en total, cada persona que vuelve con sus compras siguientes. Con menos de 3 no se puede suponer nada.
    whatIf:total.worth!==null&&knownRepeat.length>=MIN_BACK?{rate:repeat.length/people.length,perReturn:sum(knownRepeat,person=>person.later!)/knownRepeat.length,customers:people.length,first:total.first!}:null,
    products:entryWorth(people,input.items||[],input.products||new Map()),
  };
}
export type CustomerWorth=ReturnType<typeof customerWorth>;

/** Si volvieran `rate` de cada 1 en lugar de los que volvieron: lo que habría quedado de más y lo que valdría cada cliente. */
export function ifTheyReturned(base:NonNullable<CustomerWorth['whatIf']>,rate:number) {
  return {people:Math.round(base.customers*rate),extra:(rate-base.rate)*base.customers*base.perReturn,worth:base.first+rate*base.perReturn};
}

// Cuánto deja cada cliente según con qué producto entró (contando todas sus compras, no solo ese producto). El mismo producto en
// Tiendanube y en Shopify se junta por el nombre; quien llevó dos cosas cuenta en las dos.
function entryWorth(people:Buyer[],items:LifeItem[],products:Map<string,{image:string|null}>) {
  const bags=new Map<string,Map<string,LifeItem>>();
  for(const item of items){const key=`${item.provider}:${item.orderId}`,bag=bags.get(key)||new Map<string,LifeItem>(),name=item.name.trim().toLowerCase();if(!bag.has(name))bag.set(name,item);bags.set(key,bag);}
  const groups=new Map<string,{item:LifeItem;people:Buyer[]}>();
  for(const person of people)for(const [name,item] of bags.get(`${person.orders[0].provider}:${person.orders[0].orderId}`)||[]){const group=groups.get(name)||{item,people:[]};group.people.push(person);groups.set(name,group);}
  const rows:EntryWorth[]=[];let few=0;
  for(const {item,people:group} of groups.values()) {
    const worth=worthOf(group,0);
    if(worth.known<MIN_PRODUCT){few++;continue;}
    rows.push({name:item.name,image:item.productId?products.get(`${item.provider}:${item.productId}`)?.image||null:null,customers:group.length,first:worth.first!,later:worth.later!,worth:worth.worth!});
  }
  rows.sort((a,b)=>b.worth-a.worth);
  const typical=worthOf(people,0).worth,top=rows[0];
  // Se recomienda solo si deja bastante más que el promedio y con una cantidad que diga algo.
  return {rows,few,best:rows.length>1&&typical!==null&&top.customers>=SMALL_GROUP*2&&top.worth>=typical*1.15?top:null};
}
