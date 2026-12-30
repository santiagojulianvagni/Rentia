import {getSettings,getCostRules,getPaidOrderTotals,getOrderArrivals} from '../db/database';
import {getOriginSettings} from '../db/customer-origin';
import {planAnalyticsRange} from './analytics-window';
import {costSettings,orderCosts,withProfit,type AnalyticsOrder} from '../lib/order-calculations';
import type {CostRule} from '../lib/cost-engine';
import {orKnown,saleArrival} from '../lib/sale-origin';
import {adBucket,carriesDayAds,isSort,isSplit,isView,unpackAdDays,type AdContext,type AdDays,type AdSpendByChannel} from '../lib/order-list';

const text=(value:unknown)=>value===null||value===undefined?null:String(value);

// Lo que comparten la lista de Órdenes y su Excel: el período, el filtro y la cuenta de cada venta.
// hidden: quien no ve la ganancia tampoco puede deducirla ordenando o filtrando por ella.
export async function ordersContext(userId:string,url:URL,hidden=false) {
  const param=(name:string)=>(url.searchParams.get(name)||'').trim();
  const {days,range}=await planAnalyticsRange(userId,url),query=param('q').slice(0,256);
  const view=param('view'),sort=param('sort'),split=param('split');
  const moneyView=view==='pierden'||view==='falta',moneySort=sort.startsWith('ganancia');
  const filter={view:isView(view)&&!(hidden&&moneyView)?view:'todas' as const,sort:isSort(sort)&&!(hidden&&moneySort)?sort:'recientes' as const,channel:param('channel').slice(0,64)};
  const [settings,rulesData,totals,origin,arrived]=await Promise.all([getSettings(userId),getCostRules(userId),getPaidOrderTotals(userId,days,range),getOriginSettings(userId),getOrderArrivals(userId,days,range)]);
  const rules=rulesData.results as unknown as CostRule[],config=costSettings(settings as Record<string,unknown>|null);
  const arrivals:AdSpendByChannel={meta:0,google:0,tiktok:0,mercadolibre:0},carriers:AdDays={stores:{},meli:{}};
  for(const row of arrived){
    const sale={provider:row.provider,arrival:orKnown(saleArrival({provider:row.provider,storefront:row.storefront,landingUtm:row.landing_utm,syncedAt:null},origin.sourceMap),row.bought_before)};
    const bucket=adBucket(sale);
    if(bucket)arrivals[bucket]+=row.total;
    if(carriesDayAds(sale)){const side=carriers[row.provider==='mercadolibre'?'meli':'stores'];side[row.day]=(side[row.day]||0)+row.total;}
  }
  // La publicidad del período es la que ya calculó el panel (la misma de las tarjetas): total, Meta, Google, TikTok y Mercado Ads.
  const [total,meta,google,tiktok,mercadolibre]=Array.from({length:5},(_,index)=>{const value=Number(param('ads').split(',')[index]);return Number.isFinite(value)&&value>0?value:0;});
  const ads:AdContext={mode:isSplit(split)?split:'dia',total,orders:totals.orders-totals.renewals.orders,revenue:totals.revenue-totals.renewals.revenue,spend:{meta,google,tiktok,mercadolibre},arrivals,days:{spend:unpackAdDays(param('adays')),carriers}};
  const price=(row:AnalyticsOrder)=>{
    const {landing_utm,storefront,synced_at,bought_before,...order}=row;
    // Por dónde llegó, ya resuelto: el link de entrada no sale del servidor.
    const arrival=orKnown(saleArrival({provider:order.provider,storefront:text(storefront),landingUtm:text(landing_utm),syncedAt:text(synced_at),subscription:text(order.subscription)},origin.sourceMap),bought_before);
    const priced=withProfit(orderCosts(order as AnalyticsOrder,config,rules));
    return {...priced,arrival,payment_status:String(priced.payment_status||''),status:text(priced.status),total:Number(priced.total||0)};
  };
  return {days,range,query,filter,ads,arrivals,carriers,renewals:totals.renewals,price};
}
