import {analyticsWindow, getAccount, getCostRules, getLifetimeOrders, getSettings, type AnalyticsDateRange} from '../db/database';
import {firstCustomerOrderAt, getContactMarks, getCustomerItems, getCustomerMessage, getProductStates, iterateCustomerOrders} from '../db/customers';
import {getPaidTotals} from '../db/customer-origin';
import {dispatchConnections} from '../db/dispatch';
import {customerCounts, customerInsights} from '../lib/customer-insights';
import {buyingRhythm, customerPeople, customerProducts, type Person, type PersonOrder} from '../lib/customer-people';
import {calculateVariableAdditionalCosts, type CostRule} from '../lib/cost-engine';
import {argentinaDay, argentinaDayStart} from '../lib/local-date';
import {allocateOrderCosts, costSettings, orderCosts} from '../lib/order-calculations';
import {findPlace} from '../lib/place-lookup';
import {saleLink} from '../lib/store-dispatch';
import {adSpendBetween} from './customer-origin';
import {visibleHistoryFrom} from './analytics-window';

const DAY=86_400_000;
const text=(value:unknown)=>value===null||value===undefined||value===''?null:String(value);

// Las ventas pagas con comprador, lugar y lo que dejó cada una antes de publicidad (las mismas cuentas que el Dashboard:
// producto, envío, comisiones, impuestos y gastos variables; los gastos fijos no). Sin todos sus costos, queda en null.
export async function customerOrders(userId:string,since:string,until:string):Promise<PersonOrder[]> {
  const [store,rules,paid]=await Promise.all([getSettings(userId),getCostRules(userId),getPaidTotals(userId,since,until)]);
  const cost=costSettings(store as Record<string,unknown>|null),ruleList=rules.results as unknown as CostRule[],end=new Date(Math.min(Date.now(),Date.parse(until)));
  const days=Math.max(1,Math.round((end.getTime()-Date.parse(since))/DAY)),additional=calculateVariableAdditionalCosts(paid.revenue,days,ruleList,end);
  const orders:PersonOrder[]=[];
  for await(const row of iterateCustomerOrders(userId,since,until)) {
    const complete=Number(row.item_count)>0&&Number(row.missing_product_costs)===0;
    orders.push({provider:String(row.provider),orderId:String(row.external_order_id),number:text(row.order_number),customerKey:text(row.customer_key),firstOrderAt:text(row.first_order_at),province:text(row.ship_province),city:text(row.ship_city),shippingMethod:text(row.shipping_method),paymentMethod:text(row.payment_method),paymentType:text(row.payment_type),installments:row.payment_installments===null||row.payment_installments===undefined?null:Number(row.payment_installments),createdAt:String(row.source_created_at),total:Number(row.total||0),storefront:text(row.storefront),profit:complete?allocateOrderCosts(orderCosts(row,cost,ruleList),paid.revenue,paid.orders,additional).profit:null});
  }
  return orders;
}

// Perfil del período: quiénes compraron, cuánto dejan los nuevos y los que vuelven, desde dónde, cómo y cuándo.
export async function customersView(userId:string,days:number,range:AnalyticsDateRange|undefined) {
  const {since,until}=analyticsWindow(days,0,range);
  const length=range?Date.parse(until)-Date.parse(since):0;
  const before=range?{since:new Date(Date.parse(since)-length).toISOString(),until:since}:analyticsWindow(days,days);
  const [orders,first,account]=await Promise.all([customerOrders(userId,since,until),firstCustomerOrderAt(userId),getAccount(userId)]);
  // Se compara solo si ya había historial con comprador al empezar el período anterior.
  const comparable=Boolean(first&&Date.parse(first)<=Date.parse(before.since)+DAY);
  const lastDay=argentinaDay(new Date(Math.min(Date.now(),Date.parse(until)-1)).toISOString());
  const [previousOrders,spend]=await Promise.all([comparable?customerOrders(userId,before.since,before.until):null,adSpendBetween(userId,argentinaDay(since),lastDay,String(account?.currency||'ARS').toUpperCase())]);
  const previous=previousOrders&&customerCounts(previousOrders,before.since);
  return {
    ...customerInsights(orders,since,findPlace),
    previous:previous&&{orders:previousOrders.length,total:previous.total,newCount:previous.newCount,returningCount:previous.returningCount,revenuePerCustomer:previous.revenuePerCustomer},
    // Lo invertido en Meta, Google y TikTok en esos días (Product Ads vende en Mercado Libre, donde no se conoce al comprador).
    adSpend:spend.meta.spend+spend.google.spend+spend.tiktok.spend,
    historySince:first,
  };
}
export type CustomersView=Awaited<ReturnType<typeof customersView>>;

// La lista de personas: siempre con los últimos 12 meses (o lo que muestra el plan). all: además, todas, para el Excel.
export async function peopleView(userId:string,options:{canContact:boolean;all?:boolean},now=Date.now()) {
  const yearAgo=argentinaDay(new Date(now-364*DAY).toISOString()),visible=await visibleHistoryFrom(userId),start=visible&&visible>yearAgo?visible:yearAgo;
  const since=argentinaDayStart(start),until=new Date(now).toISOString();
  const [orders,items,products,marks,history,hosts,message,account]=await Promise.all([customerOrders(userId,since,until),getCustomerItems(userId,since,until),getProductStates(userId),getContactMarks(userId),getLifetimeOrders(userId),dispatchConnections(userId),getCustomerMessage(userId),getAccount(userId)]);
  const rhythm=buyingRhythm(history),{all,...people}=customerPeople({orders,items,marks,products,rhythm:rhythm.days,now});
  const link=(person:Person)=>({...person,link:person.provider==='tiendanube'||person.provider==='shopify'?saleLink(person.provider,person.orderId,hosts.get(person.provider)?.host??null):null});
  const list=(rows:Person[])=>rows.map(link);
  return {
    ...people,write:{...people.write,now:list(people.write.now),old:list(people.write.old)},written:list(people.written),bought:list(people.bought),best:list(people.best),
    all:options.all?all:null,
    products:(({entry,repeat,...rest})=>({...rest,entry:entry.slice(0,options.all?500:8),repeat:repeat.slice(0,options.all?500:8)}))(customerProducts({orders,items,products,rhythm:rhythm.days,now})),
    rhythm,since:start,canContact:options.canContact,message,storeName:String(account?.store_name||'nuestra tienda'),
    connected:{tiendanube:hosts.has('tiendanube'),shopify:hosts.has('shopify')},
  };
}
export type PeopleView=Awaited<ReturnType<typeof peopleView>>;
