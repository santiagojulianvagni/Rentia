// Qué lado trae mejores clientes: las mismas personas y las mismas cuentas que "Cuánto vale un cliente" (lib/lifetime.ts),
// separadas según por dónde llegaron a su primera compra. El costo de cada lado es su publicidad ÷ los clientes que vimos
// llegar por ahí; si hay clientes que no se sabe por dónde llegaron, pudo costar menos (costIfUnknown).
import type {AdChannel, SourceMap} from './customer-origin';
import {SMALL_GROUP, buyers, worthOf, type LifeOrder, type Worth} from './lifetime';
import {ARRIVAL_INFO, ARRIVAL_KEYS, saleArrival, type Arrival, type ArrivalKey, type ArrivalOrder} from './sale-origin';

export type OriginWorth=Worth&{key:ArrivalKey;label:string;color:string;ad:AdChannel|null;back:number;small:boolean;costIfUnknown:number|null};
export type OriginSource={source:string;customers:number;key:ArrivalKey};

export function originWorth(input:{orders:ArrivalOrder[];sourceMap?:SourceMap;spend:Record<AdChannel,number>;start:string}) {
  const arrivals=new Map<string,Arrival>(),orders:LifeOrder[]=[];
  for(const order of input.orders) {
    const arrival=saleArrival(order,input.sourceMap);
    if(!arrival)continue;
    arrivals.set(`${order.provider}:${order.id}`,arrival);
    orders.push({provider:order.provider,orderId:order.id,customerKey:order.customerKey??null,createdAt:order.createdAt,firstOrderAt:order.firstOrderAt??null,total:order.total,profit:order.costsMissing?null:order.profit});
  }
  const groups=new Map<ArrivalKey,ReturnType<typeof buyers>>(),sources=new Map<string,OriginSource>();
  for(const person of buyers(orders,input.start)) {
    const first=person.orders[0],arrival=arrivals.get(`${first.provider}:${first.orderId}`)!,list=groups.get(arrival.key)||[];
    list.push(person);groups.set(arrival.key,list);
    if(arrival.source){const item=sources.get(arrival.source)||{source:arrival.source,customers:0,key:arrival.key};item.customers++;sources.set(arrival.source,item);}
  }
  const paying=(Object.keys(input.spend) as AdChannel[]).filter(channel=>input.spend[channel]>0),unknown=groups.get('none')?.length||0;
  const rows=ARRIVAL_KEYS.flatMap((key):OriginWorth[]=>{
    const people=groups.get(key)||[],info=ARRIVAL_INFO[key],spend=info.ad?input.spend[info.ad]:0;
    if(!people.length&&spend<=0)return [];
    return [{...worthOf(people,spend),key,label:info.label,color:info.color,ad:info.ad,back:people.length?people.filter(person=>person.orders.length>1).length/people.length:0,small:people.length<SMALL_GROUP,
      costIfUnknown:spend>0&&people.length&&unknown&&paying.length===1?spend/(people.length+unknown):null}];
  }).sort((a,b)=>Number(a.key==='none')-Number(b.key==='none')||b.customers-a.customers);
  // Se comparan solo los lados que se conocen y tienen una cantidad de clientes que diga algo.
  const solid=rows.filter(row=>row.key!=='none'&&!row.small&&row.worth!==null).sort((a,b)=>b.worth!-a.worth!),best=solid[0],next=solid[1];
  return {customers:rows.reduce((sum,row)=>sum+row.customers,0),unknown,rows,best:best&&next&&best.worth!>=next.worth!*1.05?{label:best.label,other:next.label,extra:best.worth!-next.worth!}:null,
    sources:[...sources.values()].sort((a,b)=>b.customers-a.customers||a.source.localeCompare(b.source)).slice(0,20)};
}
export type OriginWorthReport=ReturnType<typeof originWorth>;
