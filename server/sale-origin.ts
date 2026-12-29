import { analyticsWindow, getAccount, getCostRules, getIntegrationCredentials, getSettings, type AnalyticsDateRange } from '../db/database';
import { countPendingOrigins, getOriginSettings, getPaidTotals, iterateOriginOrders } from '../db/customer-origin';
import { firstCustomerOrderAt, getCustomerItems, getProductStates } from '../db/customers';
import { calculateVariableAdditionalCosts, type CostRule } from '../lib/cost-engine';
import { allocateOrderCosts, costSettings, orderCosts } from '../lib/order-calculations';
import { argentinaDay, argentinaDayStart } from '../lib/local-date';
import type { AnalyticsWindow } from '../lib/analytics-range';
import type { AdChannel, OriginInput, SourceMap } from '../lib/customer-origin';
import { lifetimeStart } from '../lib/lifetime';
import { originWorth } from '../lib/origin-worth';
import { arrivalReport, arrivalSummary, type ArrivalItem, type ArrivalOrder } from '../lib/sale-origin';
import { visibleHistoryFrom } from './analytics-window';
import { adSpendDetail } from './customer-origin';

const DAY=86_400_000;
const text=(value:unknown)=>value===null||value===undefined||value===''?null:String(value);
const currencyOf=async(userId:string)=>String((await getAccount(userId))?.currency||'ARS').toUpperCase();

function firstOrder(raw:string|null):(OriginInput&{at:string})|null {
  if(!raw)return null;
  try {const row=JSON.parse(raw) as Record<string,unknown>;return {at:String(row.at),provider:String(row.provider),storefront:text(row.storefront),landingUtm:row.landingUtm===null?null:String(row.landingUtm),syncedAt:text(row.syncedAt)};}
  catch {return null;}
}

// Las ventas pagas con la marca de su link y la misma ganancia por venta que muestra Órdenes (antes de publicidad y gastos fijos).
async function arrivalOrders(userId:string,since:string,until:string,days:number,items?:Map<string,ArrivalItem[]>):Promise<ArrivalOrder[]> {
  const [store,rulesData,totals]=await Promise.all([getSettings(userId),getCostRules(userId),getPaidTotals(userId,since,until)]);
  const cost=costSettings(store as Record<string,unknown>|null),rules=rulesData.results as unknown as CostRule[];
  const additional=calculateVariableAdditionalCosts(totals.revenue,days,rules,new Date(Math.min(Date.now(),Date.parse(until))));
  const orders:ArrivalOrder[]=[];
  for await(const raw of iterateOriginOrders(userId,since,until)){
    const order=allocateOrderCosts(orderCosts(raw,cost,rules),totals.revenue,totals.orders,additional),first=firstOrder(raw.first_order);
    orders.push({provider:raw.provider,storefront:raw.storefront,landingUtm:raw.landing_utm,syncedAt:raw.synced_at,subscription:text(raw.subscription),id:raw.external_order_id,number:raw.order_number?String(raw.order_number):null,createdAt:raw.source_created_at,total:Number(raw.total||0),profit:order.profit,costsMissing:!(Number(raw.item_count)>0&&Number(raw.missing_product_costs)===0),
      customerKey:raw.customer_key,firstOrderAt:first?.at??null,first,items:items?.get(`${raw.provider}:${raw.external_order_id}`)});
  }
  return orders;
}

async function report(userId:string,input:{since:string;until:string;firstDay:string;lastDay:string;days:number;currency:string;sourceMap:SourceMap;items?:Map<string,ArrivalItem[]>;maxSales?:number}) {
  const [orders,ads]=await Promise.all([arrivalOrders(userId,input.since,input.until,input.days,input.items),adSpendDetail(userId,input.firstDay,input.lastDay,input.currency)]);
  return arrivalReport({orders,sourceMap:input.sourceMap,spend:ads.spend,campaigns:ads.campaigns,metaPurchases:ads.metaPurchases,daily:ads.daily,maxSales:input.maxSales});
}

async function soldItems(userId:string,since:string,until:string) {
  const [items,products]=await Promise.all([getCustomerItems(userId,since,until,true),getProductStates(userId)]),out=new Map<string,ArrivalItem[]>();
  for(const item of items){const key=`${item.provider}:${item.orderId}`,list=out.get(key)||[];list.push({name:item.name,image:item.productId?products.get(`${item.provider}:${item.productId}`)?.image||null:null,quantity:item.quantity,revenue:item.revenue});out.set(key,list);}
  return out;
}

const dayBefore=(day:string,back:number)=>new Date(Date.parse(`${day}T12:00:00Z`)-back*DAY).toISOString().slice(0,10);

// Por dónde llegaron las ventas pagas del período elegido en el panel, contra el mismo gasto en anuncios que descuenta el
// Dashboard y contra el período anterior. all: además, todas las ventas (para el Excel).
export async function saleOriginPayload(userId:string,{days,range}:AnalyticsWindow&{range:AnalyticsDateRange|undefined},options:{all?:boolean}={}) {
  const window=analyticsWindow(days,0,range),today=argentinaDay(new Date().toISOString()),firstDay=window.sinceDate,lastDay=range&&range.end<today?range.end:today;
  const length=Math.round((Date.parse(`${lastDay}T12:00:00Z`)-Date.parse(`${firstDay}T12:00:00Z`))/DAY)+1,before={first:dayBefore(firstDay,length),last:dayBefore(firstDay,1)};
  const [currency,{sourceMap},items,firstSale,connected]=await Promise.all([currencyOf(userId),getOriginSettings(userId),soldItems(userId,window.since,window.until),firstCustomerOrderAt(userId),getIntegrationCredentials(userId,'tiendanube')]);
  // Se compara solo si ya había ventas con comprador al empezar el período anterior.
  const beforeSince=argentinaDayStart(before.first),comparable=!options.all&&Boolean(firstSale&&Date.parse(firstSale)<=Date.parse(beforeSince)+DAY);
  const [current,previous]=await Promise.all([
    report(userId,{since:window.since,until:window.until,firstDay,lastDay,days,currency,sourceMap,items,maxSales:options.all?20_000:undefined}),
    comparable?report(userId,{since:beforeSince,until:window.since,firstDay:before.first,lastDay:before.last,days:length,currency,sourceMap}):null,
  ]);
  // Ventas viejas a las que todavía se les puede buscar la marca (hace falta la tienda conectada).
  const pending=current.unknown&&connected?await countPendingOrigins(userId):0;
  return {...current,since:firstDay,until:lastDay,previous:previous&&arrivalSummary(previous),pending};
}
export type SaleOriginView=Awaited<ReturnType<typeof saleOriginPayload>>;

// Qué lado trae mejores clientes: los últimos 12 meses enteros (o lo que muestra el plan), igual que "Cuánto vale un cliente".
export async function originWorthPayload(userId:string,now=Date.now()) {
  const today=argentinaDay(new Date(now).toISOString()),start=lifetimeStart(today,await visibleHistoryFrom(userId)),since=argentinaDayStart(start),until=new Date(now).toISOString();
  const [currency,{sourceMap}]=await Promise.all([currencyOf(userId),getOriginSettings(userId)]);
  const [orders,ads]=await Promise.all([arrivalOrders(userId,since,until,Math.max(1,Math.round((now-Date.parse(since))/DAY))),adSpendDetail(userId,start,today,currency)]);
  const spend=Object.fromEntries(Object.entries(ads.spend).map(([channel,value])=>[channel,value.spend])) as Record<AdChannel,number>;
  return {...originWorth({orders,sourceMap,spend,start}),start,sourceMap};
}
export type OriginWorthView=Awaited<ReturnType<typeof originWorthPayload>>;
