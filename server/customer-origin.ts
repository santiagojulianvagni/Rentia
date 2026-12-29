import { analyticsWindow, getAccount, getCostRules, getGoogleAdsData, getIntegrationCredentials, getOrCreateSubscription, getSettings, getTiktokAdsData } from '../db/database';
import { countPendingOrigins, getOriginSettings, getPaidTotals, getPriorCustomerKeys, iterateOriginOrders } from '../db/customer-origin';
import { listManualAdSpend } from '../db/ad-spend';
import { countedMetaAds } from './counted-ads';
import { countPlatformAds } from '../lib/counted-ads';
import { spreadManualAds } from '../lib/manual-ads';
import { allocateOrderCosts, costSettings, orderCosts } from '../lib/order-calculations';
import { calculateVariableAdditionalCosts, type CostRule } from '../lib/cost-engine';
import { customerOrigins, originReport, windowStartDay, type AdChannel, type OriginOrder } from '../lib/customer-origin';
import type { ArrivalCampaign } from '../lib/sale-origin';
import { argentinaDay, argentinaDayStart } from '../lib/local-date';
import { billingEnforced } from '../lib/billing';
import { historyEntitlement, historyStartDate } from '../lib/plans';

const DAY=24*60*60*1000;
type ChannelSpend={spend:number;platform:number;manual:number;connected:boolean;missingDays:number};

// Lo invertido en cada plataforma entre dos días (Argentina), en la moneda de la tienda: las mismas cuentas
// y el mismo dólar que descuenta el Dashboard, más lo cargado a mano para ese canal.
export async function adSpendBetween(userId:string,startDay:string,endDay:string,storeCurrency:string):Promise<Record<AdChannel,ChannelSpend>> {return (await adSpendDetail(userId,startDay,endDay,storeCurrency)).spend;}

// Lo mismo, con el gasto de cada día (los tres canales juntos) y de cada campaña, en la moneda de la tienda, y las
// compras que se atribuye Meta (null sin cuenta de Meta).
export async function adSpendDetail(userId:string,startDay:string,endDay:string,storeCurrency:string):Promise<{spend:Record<AdChannel,ChannelSpend>;daily:Array<{date:string;spend:number}>;campaigns:ArrivalCampaign[];metaPurchases:number|null}> {
  const empty=():ChannelSpend=>({spend:0,platform:0,manual:0,connected:false,missingDays:0});
  if(startDay>endDay)return {spend:{meta:empty(),google:empty(),tiktok:empty()},daily:[],campaigns:[],metaPurchases:null};
  const range={start:startDay,end:endDay},window=analyticsWindow(1,0,range);
  const [tiktok,google,entries]=await Promise.all([getTiktokAdsData(userId,1,0,range),getGoogleAdsData(userId,1,0,range),listManualAdSpend(userId,startDay.slice(0,7),endDay.slice(0,7))]);
  const counted=await countedMetaAds(userId,window.sinceDate,window.untilDate,storeCurrency,[tiktok.selected?.currency,google.selected?.currency]);
  const platform=(selected:{currency?:string|null}|null|undefined,daily:Array<{date:string;spend:number}>)=>countPlatformAds({currency:selected?.currency,daily:selected?daily.map(row=>({date:row.date,spend:row.spend})):[],storeCurrency,points:counted.rates.points,kind:counted.rates.kind,today:counted.today});
  const manual=(channel:AdChannel)=>spreadManualAds({entries:entries.filter(entry=>entry.channel===channel),since:window.sinceDate,until:window.untilDate,today:counted.today,storeCurrency,points:counted.rates.points,kind:counted.rates.kind});
  const days=new Map<string,number>(),addDays=(rows:Array<{date:string;spend:number}>)=>{for(const row of rows)days.set(row.date,(days.get(row.date)||0)+row.spend);};
  const build=(connected:boolean,fromPlatform:{spend:number;missingDays:number},channel:AdChannel):ChannelSpend=>{const hand=manual(channel);addDays(hand.daily);return {spend:fromPlatform.spend+hand.spend,platform:fromPlatform.spend,manual:hand.spend,connected,missingDays:fromPlatform.missingDays+hand.missingDays};};
  const googleAds=platform(google.selected,google.daily),tiktokAds=platform(tiktok.selected,tiktok.daily);
  addDays(counted.daily);if(google.selected)addDays(googleAds.daily);if(tiktok.selected)addDays(tiktokAds.daily);
  const list=(channel:AdChannel,rows:Array<{external_campaign_id:string;name:string;spend:number}>,factor:number|null=1):ArrivalCampaign[]=>factor===null?[]:rows.map(row=>({channel,id:row.external_campaign_id,name:row.name,spend:row.spend*factor}));
  return {spend:{
    meta:build(counted.accounts.length>0,{spend:counted.spend,missingDays:counted.missingDays},'meta'),
    google:build(Boolean(google.selected),googleAds,'google'),
    tiktok:build(Boolean(tiktok.selected),tiktokAds,'tiktok'),
  },daily:[...days].sort(([a],[b])=>a.localeCompare(b)).map(([date,spend])=>({date,spend})),campaigns:[...list('meta',counted.campaigns),...list('google',google.selected?google.campaigns:[],googleAds.factors.spend),...list('tiktok',tiktok.selected?tiktok.campaigns:[],tiktokAds.factors.spend)],metaPurchases:counted.accounts.length?counted.purchases:null};
}

// Valor por origen de los clientes nuevos de los últimos N meses (lo guardado por la tienda, o months si
// se pide otro plazo sin guardarlo). Con el cobro activo, no mira antes del historial visible del plan.
export async function customerOriginPayload(userId:string,monthsOverride?:number,now=new Date()) {
  const settings=await getOriginSettings(userId);
  const months=monthsOverride??settings.windowMonths;
  const today=argentinaDay(now.toISOString());
  let startDay=windowStartDay(today,months),historyFrom:string|null=null;
  if(billingEnforced()){
    const {months:visible}=historyEntitlement(await getOrCreateSubscription(userId));
    if(visible!==null){const first=historyStartDate(visible,now);if(first>startDay){startDay=first;historyFrom=first;}}
  }
  const since=argentinaDayStart(startDay),until=now.toISOString();
  const [store,rules,prior,paid,account]=await Promise.all([getSettings(userId),getCostRules(userId),getPriorCustomerKeys(userId,since),getPaidTotals(userId,since,until),getAccount(userId)]);
  const cost=costSettings(store as Record<string,unknown>|null),ruleList=rules.results as unknown as CostRule[];
  // Gastos variables (por venta o % de la facturación) repartidos como en el Dashboard; los fijos no.
  const days=Math.max(1,Math.round((now.getTime()-Date.parse(since))/DAY));
  const additionalTotal=calculateVariableAdditionalCosts(paid.revenue,days,ruleList,now);
  const orders:OriginOrder[]=[];
  for await(const raw of iterateOriginOrders(userId,since,until)){
    const order=allocateOrderCosts(orderCosts(raw,cost,ruleList),paid.revenue,paid.orders,additionalTotal);
    orders.push({provider:String(raw.provider),storefront:raw.storefront?String(raw.storefront):null,landingUtm:raw.landing_utm===null||raw.landing_utm===undefined?null:String(raw.landing_utm),syncedAt:raw.synced_at?String(raw.synced_at):null,customerKey:raw.customer_key?String(raw.customer_key):null,createdAt:String(raw.source_created_at),total:Number(raw.total||0),profit:order.profit,costsMissing:!(Number(raw.item_count)>0&&Number(raw.missing_product_costs)===0)});
  }
  const data=customerOrigins({orders,priorCustomers:prior,windowStart:since,now:until,sourceMap:settings.sourceMap});
  const storeCurrency=String(account?.currency||'ARS').toUpperCase();
  const spend=await adSpendBetween(userId,data.costSince,today,storeCurrency);
  const report=originReport(data,{meta:spend.meta.spend,google:spend.google.spend,tiktok:spend.tiktok.spend},{meta:spend.meta.connected,google:spend.google.connected,tiktok:spend.tiktok.connected});
  // Ventas viejas a las que todavía se les puede buscar el origen (hace falta la tienda conectada).
  const pendingOrigins=report.coverage.unknown&&await getIntegrationCredentials(userId,'tiendanube')?await countPendingOrigins(userId):0;
  return {pendingOrigins,settings:{windowMonths:settings.windowMonths,sourceMap:settings.sourceMap},months,historyFrom,storeCurrency,spend,...report};
}

export type CustomerOriginPayload=Awaited<ReturnType<typeof customerOriginPayload>>;
