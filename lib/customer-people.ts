// Clientes: a quién conviene escribirle hoy, a quién ya se le escribió, quiénes compraron más y con qué producto entran y
// vuelven. Trabaja con el código seudónimo del comprador: acá no hay nombres ni teléfonos.
import type {CustomerOrder} from './customer-insights';

const DAY=86_400_000;
export type PersonOrder=CustomerOrder&{orderId:string;number:string|null};
export type PersonItem={provider:string;orderId:string;productId:string|null;name:string;quantity:number;revenue:number};
export type Mark={at:string;by:string|null;via:string|null};
// bought: la compra que hizo hasta 30 días después de que se le escribió.
export type Person={provider:string;orderId:string;number:string|null;orders:number;total:number;profit:number|null;firstAt:string;lastAt:string;province:string|null;product:string|null;more:number;image:string|null;outOfStock:boolean;mark:Mark|null;bought:{number:string|null;at:string;total:number}|null};
export type WriteGroup='ahora'|'hace-mucho';

// Con menos recompras que esto no se sabe cada cuánto vuelven: se usa un mes y medio.
export const MIN_GAPS=5,DEFAULT_RHYTHM=45,BOUGHT_DAYS=30,QUIET_DAYS=90;
const median=(values:number[])=>{const sorted=[...values].sort((a,b)=>a-b),middle=Math.floor(sorted.length/2);return sorted.length%2?sorted[middle]:(sorted[middle-1]+sorted[middle])/2;};

/** Cada cuántos días vuelven a comprar, según las compras de toda la tienda (mismo cálculo que Cuánto vale un cliente). */
export function buyingRhythm(orders:Array<{customerKey:string;createdAt:string}>) {
  const last=new Map<string,number>(),gaps:number[]=[];
  for(const order of [...orders].sort((a,b)=>Date.parse(a.createdAt)-Date.parse(b.createdAt))) {
    const time=Date.parse(order.createdAt),before=last.get(order.customerKey);
    if(before!==undefined)gaps.push((time-before)/DAY);
    last.set(order.customerKey,time);
  }
  const known=gaps.length>=MIN_GAPS;
  return {days:known?Math.min(180,Math.max(14,Math.round(median(gaps)))):DEFAULT_RHYTHM,known,sample:gaps.length};
}

/** Cuándo conviene escribirle: cuando ya debería estar por volver. Antes de eso, null. */
export function writeGroup(lastAt:string,rhythm:number,now:number):WriteGroup|null {
  const days=(now-Date.parse(lastAt))/DAY;
  return days<rhythm*.85?null:days<=rhythm*2?'ahora':'hace-mucho';
}

export function customerPeople(input:{orders:PersonOrder[];items:PersonItem[];marks:Map<string,Mark>;products:Map<string,{image:string|null;out:boolean}>;rhythm:number;now:number;limit?:number}) {
  const {rhythm,now,limit=200}=input,items=new Map<string,PersonItem[]>();
  for(const item of input.items){const key=`${item.provider}:${item.orderId}`,list=items.get(key);if(list)list.push(item);else items.set(key,[item]);}
  const byPerson=new Map<string,PersonOrder[]>();
  for(const order of input.orders){if(!order.customerKey)continue;const key=`${order.provider}:${order.customerKey}`,list=byPerson.get(key);if(list)list.push(order);else byPerson.set(key,[order]);}

  const people:Person[]=[...byPerson].map(([key,list])=>{
    list.sort((a,b)=>Date.parse(a.createdAt)-Date.parse(b.createdAt));
    const last=list[list.length-1],bag=[...(items.get(`${last.provider}:${last.orderId}`)||[])].sort((a,b)=>b.revenue-a.revenue),main=bag[0],product=main?.productId?input.products.get(`${last.provider}:${main.productId}`):undefined;
    const mark=input.marks.get(key)||null,at=mark?Date.parse(mark.at):NaN;
    const bought=mark?list.find(order=>{const time=Date.parse(order.createdAt);return time>at&&time<=at+BOUGHT_DAYS*DAY;}):undefined;
    const known=list.every(order=>typeof order.profit==='number');
    return {provider:last.provider,orderId:last.orderId,number:last.number,orders:list.length,total:list.reduce((sum,order)=>sum+order.total,0),profit:known?list.reduce((sum,order)=>sum+order.profit!,0):null,firstAt:list[0].createdAt,lastAt:last.createdAt,province:last.province,product:main?.name||null,more:Math.max(0,bag.length-1),image:product?.image||null,outOfStock:Boolean(product?.out),mark,bought:bought?{number:bought.number,at:bought.createdAt,total:bought.total}:null};
  });
  // Ya se le escribió y todavía no compró: no se le vuelve a sugerir hasta que pasen 90 días.
  const quiet=(person:Person)=>Boolean(person.mark&&Date.parse(person.mark.at)>Date.parse(person.lastAt)&&now-Date.parse(person.mark.at)<QUIET_DAYS*DAY);
  const byValue=(a:Person,b:Person)=>b.orders-a.orders||b.total-a.total,open=people.filter(person=>!quiet(person));
  const group=(kind:WriteGroup)=>open.filter(person=>writeGroup(person.lastAt,rhythm,now)===kind).sort(byValue);
  const nowList=group('ahora'),old=group('hace-mucho');
  const written=people.filter(quiet).sort((a,b)=>Date.parse(b.mark!.at)-Date.parse(a.mark!.at)),bought=people.filter(person=>person.bought).sort((a,b)=>Date.parse(b.bought!.at)-Date.parse(a.bought!.at));
  const best=[...people].sort((a,b)=>b.total-a.total),revenue=people.reduce((sum,person)=>sum+person.total,0),top=best.slice(0,10);
  return {
    count:people.length,all:best,
    write:{now:nowList.slice(0,limit),nowCount:nowList.length,old:old.slice(0,limit),oldCount:old.length},
    written:written.slice(0,limit),writtenCount:written.length,
    bought:bought.slice(0,limit),boughtCount:bought.length,boughtTotal:bought.reduce((sum,person)=>sum+person.bought!.total,0),
    best:best.slice(0,50),topShare:revenue&&people.length>10?top.reduce((sum,person)=>sum+person.total,0)/revenue:null,
  };
}

export type EntryProduct={name:string;image:string|null;customers:number;revenue:number;eligible:number;back:number};
export type RepeatProduct={name:string;image:string|null;orders:number;units:number};
// Cuántos clientes hacen falta para decir qué parte vuelve, y desde cuándo se mira (el que compró ayer todavía no pudo volver).
export const MIN_ELIGIBLE=10;
/** Con qué producto entran los clientes nuevos (y cuántos de ellos volvieron) y qué llevan los que vuelven. */
export function customerProducts(input:{orders:PersonOrder[];items:PersonItem[];products:Map<string,{image:string|null;out:boolean}>;rhythm:number;now:number}) {
  const items=new Map<string,PersonItem[]>();
  for(const item of input.items){const key=`${item.provider}:${item.orderId}`,list=items.get(key);if(list)list.push(item);else items.set(key,[item]);}
  const person=(order:PersonOrder)=>`${order.provider}:${order.customerKey}`,first=new Map<string,PersonOrder>(),counts=new Map<string,number>();
  const orders=input.orders.filter(order=>order.customerKey).sort((a,b)=>Date.parse(a.createdAt)-Date.parse(b.createdAt));
  for(const order of orders){counts.set(person(order),(counts.get(person(order))||0)+1);if(order.createdAt===order.firstOrderAt&&!first.has(person(order)))first.set(person(order),order);}
  // Se junta por el nombre: el mismo producto puede estar en Tiendanube y en Shopify, con códigos distintos.
  const bag=(order:PersonOrder)=>{const map=new Map<string,{name:string;image:string|null;units:number;revenue:number}>();for(const item of items.get(`${order.provider}:${order.orderId}`)||[]){const key=item.name.trim().toLowerCase(),row=map.get(key)||{name:item.name,image:item.productId?input.products.get(`${item.provider}:${item.productId}`)?.image||null:null,units:0,revenue:0};row.units+=item.quantity;row.revenue+=item.revenue;map.set(key,row);}return map;};
  const entry=new Map<string,EntryProduct>(),repeat=new Map<string,RepeatProduct>();
  let eligible=0,back=0,repeatOrders=0;
  for(const order of orders) {
    if(first.get(person(order))===order) {
      const old=input.now-Date.parse(order.createdAt)>=input.rhythm*1.5*DAY,returned=(counts.get(person(order))||0)>1;
      if(old){eligible++;if(returned)back++;}
      for(const [key,item] of bag(order)){const row=entry.get(key)||{name:item.name,image:item.image,customers:0,revenue:0,eligible:0,back:0};row.customers++;row.revenue+=item.revenue;if(old){row.eligible++;if(returned)row.back++;}entry.set(key,row);}
    } else {
      repeatOrders++;
      for(const [key,item] of bag(order)){const row=repeat.get(key)||{name:item.name,image:item.image,orders:0,units:0};row.orders++;row.units+=item.units;repeat.set(key,row);}
    }
  }
  const entryList=[...entry.values()].sort((a,b)=>b.customers-a.customers||b.revenue-a.revenue),rate=eligible?back/eligible:null;
  // El producto que trae clientes que vuelven bastante más que el promedio (con una cantidad que diga algo).
  const best=rate?entryList.filter(row=>row.eligible>=MIN_ELIGIBLE*2&&row.back>=3&&row.back/row.eligible>=rate*1.3).sort((a,b)=>b.back/b.eligible-a.back/a.eligible)[0]||null:null;
  return {entry:entryList,repeat:[...repeat.values()].sort((a,b)=>b.orders-a.orders||b.units-a.units),newCustomers:first.size,repeatOrders,rate,eligible,best};
}
