import {analyticsWindow,getAccount,getDashboardData,getIntegrations,getGoogleAdsData,getMetaAnalyticsData,getTiktokAdsData} from '../db/database';
import {listChannels} from '../db/own-channels';
import {mergeChannels,splitStoreSales} from '../lib/own-channels';
import type {CostRule} from '../lib/cost-engine';
import {planAnalyticsRange} from './analytics-window';
import {costSettings} from '../lib/order-calculations';
import {summarizeOrders} from '../lib/order-summary';
import {taxSetupView} from '../lib/tax-setup';
import {salesChannels} from '../lib/sales-channels';
import {getMeliAds} from '../lib/meli-ads';
import {reportedAdMetrics} from '../lib/panel-channels';
import {countedMetaAds} from './counted-ads';
import {countPlatformAds} from '../lib/counted-ads';
import {windowPeriod} from '../lib/chart-series';

// Todo lo que muestra el dashboard para un período. Lo usa la ruta /api/dashboard y el resumen
// semanal por mail, para que los números sean exactamente los mismos.
export async function dashboardPayload(userId:string,url:URL) {
  const {days,range,historyFrom}=await planAnalyticsRange(userId,url);
  const requestedOffset=Number(url.searchParams.get('offset')||0);
  const offset=!range&&Number.isSafeInteger(requestedOffset)&&requestedOffset>=0?requestedOffset:0;
  const [data,meta,account,integrations,stores,tiktok,google]=await Promise.all([getDashboardData(userId,days,offset,range),getMetaAnalyticsData(userId,days,offset,range),getAccount(userId),getIntegrations(userId),listChannels(userId),getTiktokAdsData(userId,days,offset,range),getGoogleAdsData(userId,days,offset,range)]);
  const costConfig=costSettings(data.settings as Record<string,unknown>|null);
  const summary=await summarizeOrders(data.orders,costConfig,data.costRules as unknown as CostRule[],days,Boolean(Number(data.settings?.onboarding_complete||0)),new Date(analyticsWindow(days,offset,range).periodEnd));
  const {shipping,additional,refundLoss,fixed}=summary.totals;
  // Los totales por día con costo conocido suman en su canal; el resto queda como facturación sin costos.
  const locals=splitStoreSales(data.externalRevenue,stores,{percent:costConfig.tax_percent,history:costConfig.tax_history});
  const paidOrders=summary.totals.orders+locals.totals.orders,revenue=summary.totals.revenue+locals.totals.revenue,productCost=summary.totals.productCost+locals.totals.productCost;
  const commissions=summary.totals.commissions+locals.totals.fees,taxes=summary.totals.taxes+locals.totals.taxes;
  const meliAds=await getMeliAds(userId,days,offset,range);
  const meliAdsComparable=Boolean(meliAds.selected?.last_completed_at)&&meliAds.selected?.currency===(account?.currency||'ARS');
  const meliAdSpend=meliAds.summary.spend;
  const profitBeforeAds=revenue-productCost-shipping-commissions-taxes-additional-refundLoss;
  const adSpend=Number(meta.summary.spend||0),metaReportedRevenue=Number(meta.summary.purchase_value||0),metaPurchases=Number(meta.summary.purchases||0);
  const metaCurrency=String(meta.selected?.currency||account?.currency||'ARS');
  const adSpendComparable=Boolean(meta.selected)&&metaCurrency===(account?.currency||'ARS');
  // TikTok Ads, igual que Meta: la inversión solo se descuenta si la cuenta está en la moneda de la tienda.
  const tiktokConnected=integrations.results.some(row=>row.provider==='tiktok'&&row.status==='connected');
  const tiktokAdSpend=tiktok.summary.spend,tiktokReportedRevenue=tiktok.summary.purchaseValue,tiktokPurchases=tiktok.summary.purchases;
  const tiktokCurrency=String(tiktok.selected?.currency||'');
  const tiktokAdsComparable=Boolean(tiktok.selected)&&tiktokCurrency===(account?.currency||'ARS');
  // Google Ads, con la misma regla: solo cuenta si la cuenta de Google está en la moneda de la tienda.
  const googleAdsConnected=integrations.results.some(row=>row.provider==='google_ads'&&row.status==='connected');
  const googleAdSpend=google.summary.spend,googleReportedRevenue=google.summary.conversionsValue,googleConversions=google.summary.conversions;
  const googleCurrency=String(google.selected?.currency||'');
  const googleAdsComparable=Boolean(google.selected)&&googleCurrency===(account?.currency||'ARS');
  // Publicidad que se descuenta de la ganancia, en la moneda de la tienda: todas las cuentas de Meta que suma
  // la tienda y la cuenta elegida de TikTok y de Google. Las cuentas en dólares se pasan con el dólar de cada día.
  const storeCurrency=account?.currency||'ARS',adWindow=analyticsWindow(days,offset,range);
  const counted=await countedMetaAds(userId,adWindow.sinceDate,adWindow.untilDate,storeCurrency,[tiktok.selected?.currency,google.selected?.currency]);
  const tiktokCounted=countPlatformAds({currency:tiktok.selected?.currency,daily:tiktok.selected?tiktok.daily.map(row=>({date:row.date,spend:row.spend,value:row.purchaseValue})):[],storeCurrency,points:counted.rates.points,kind:counted.rates.kind,today:counted.today});
  const googleCounted=countPlatformAds({currency:google.selected?.currency,daily:google.selected?google.daily.map(row=>({date:row.date,spend:row.spend,value:row.conversionsValue})):[],storeCurrency,points:counted.rates.points,kind:counted.rates.kind,today:counted.today});
  const scaled=<T extends {spend:number}>(rows:T[],factors:{spend:number|null;value:number|null},valueKey:keyof T)=>{const spend=factors.spend;return spend===null?[]:rows.map(row=>({...row,spend:row.spend*spend,[valueKey]:Number(row[valueKey]||0)*(factors.value??spend)}));};
  // ROAS y CPA que informa cada plataforma, en la moneda de su cuenta (como los de Meta).
  const {roas:tiktokRoas,cpa:tiktokCpa}=reportedAdMetrics(tiktokAdSpend,tiktokReportedRevenue,tiktokPurchases);
  const {roas:googleRoas,cpa:googleCpa}=reportedAdMetrics(googleAdSpend,googleReportedRevenue,googleConversions);
  // Serie diaria de cada plataforma para las miniaturas de sus tarjetas: inversión en adSpend y
  // ventas que atribuye en storeRevenue.
  const adTimeline=(daily:Array<{date:string;spend:number;purchaseValue?:number;conversionsValue?:number}>)=>daily.map(row=>({date:row.date,orders:0,storeRevenue:Number(row.purchaseValue??row.conversionsValue??0),externalRevenue:0,profit:0,adSpend:row.spend,operatingCosts:0}));
  // Más la publicidad cargada a mano (plataformas o meses que Rentia no trae), repartida por día hasta hoy.
  const totalAdSpend=counted.spend+(meliAdsComparable?meliAdSpend:0)+tiktokCounted.spend+googleCounted.spend+counted.manual.spend;
  // Ganancia del negocio: contribución de las ventas menos publicidad y gastos fijos del período.
  const profit=profitBeforeAds-totalAdSpend-fixed;
  let externalRevenue=0,externalOrders=0;
  const timelineMap=summary.timeline;
  for(const row of locals.unpriced) {
    const date=row.date,entryRevenue=row.revenue,entryOrders=row.orders;
    externalRevenue+=entryRevenue;externalOrders+=entryOrders;
    const point=timelineMap.get(date)||{date,orders:0,storeRevenue:0,externalRevenue:0,profit:0,adSpend:0,operatingCosts:0};point.orders+=entryOrders;point.externalRevenue+=entryRevenue;timelineMap.set(date,point);
  }
  for(const day of locals.priced) {
    const point=timelineMap.get(day.date)||{date:day.date,orders:0,storeRevenue:0,externalRevenue:0,profit:0,adSpend:0,operatingCosts:0};
    point.orders+=day.orders;point.storeRevenue+=day.revenue;point.profit+=day.profit;point.operatingCosts+=day.productCost+day.fees+day.taxes;timelineMap.set(day.date,point);
    const series=summary.channelTimelines[day.provider]||(summary.channelTimelines[day.provider]=[]),own=series.find(item=>item.date===day.date);
    if(own){own.orders+=day.orders;own.storeRevenue+=day.revenue;own.profit+=day.profit;own.operatingCosts+=day.productCost+day.fees+day.taxes;}
    else series.push({date:day.date,orders:day.orders,storeRevenue:day.revenue,externalRevenue:0,profit:day.profit,adSpend:0,operatingCosts:day.productCost+day.fees+day.taxes});
  }
  for(const store of stores)summary.channelTimelines[store.provider]?.sort((a,b)=>a.date.localeCompare(b.date));
  for(const row of counted.daily) {
    const date=row.date,point=timelineMap.get(date)||{date,orders:0,storeRevenue:0,externalRevenue:0,profit:0,adSpend:0,operatingCosts:0};
    point.adSpend+=row.spend;point.profit-=row.spend;point.adsDeducted=(point.adsDeducted||0)+row.spend;timelineMap.set(date,point);
  }
  const totalRevenue=revenue+externalRevenue,totalOrders=paidOrders+externalOrders,netRevenue=revenue-shipping-commissions-taxes;
  for(const row of meliAds.daily) {
    if(!meliAdsComparable)continue;
    const date=row.date,point=timelineMap.get(date)||{date,orders:0,storeRevenue:0,externalRevenue:0,profit:0,adSpend:0,operatingCosts:0};point.adSpend+=row.spend;point.profit-=row.spend;point.adsDeducted=(point.adsDeducted||0)+row.spend;timelineMap.set(date,point);
    const series=summary.channelTimelines.mercadolibre||(summary.channelTimelines.mercadolibre=[]),channelPoint=series.find(p=>p.date===date);
    if(channelPoint){channelPoint.adSpend+=row.spend;channelPoint.profit-=row.spend;}else series.push({date,orders:0,storeRevenue:0,externalRevenue:0,profit:-row.spend,adSpend:row.spend,operatingCosts:0});
  }
  summary.channelTimelines.mercadolibre?.sort((a,b)=>a.date.localeCompare(b.date));
  for(const row of tiktokCounted.daily) {
    const point=timelineMap.get(row.date)||{date:row.date,orders:0,storeRevenue:0,externalRevenue:0,profit:0,adSpend:0,operatingCosts:0};point.adSpend+=row.spend;point.profit-=row.spend;point.adsDeducted=(point.adsDeducted||0)+row.spend;timelineMap.set(row.date,point);
  }
  for(const row of [...googleCounted.daily,...counted.manual.daily]) {
    const point=timelineMap.get(row.date)||{date:row.date,orders:0,storeRevenue:0,externalRevenue:0,profit:0,adSpend:0,operatingCosts:0};point.adSpend+=row.spend;point.profit-=row.spend;point.adsDeducted=(point.adsDeducted||0)+row.spend;timelineMap.set(row.date,point);
  }
  const channelNames=Object.fromEntries(stores.map(store=>[store.provider,store.name]));
  const channels=[...salesChannels(mergeChannels([...summary.channels,...locals.channels]),integrations.results).map(row=>({...row,label:channelNames[row.provider]||row.label})).map(row=>row.provider==='mercadolibre'?{...row,profitBeforeAds:row.profit,profit:row.profit===null?null:row.profit-(meliAdsComparable?meliAdSpend:0),adSpend:meliAdsComparable?meliAdSpend:undefined,adsCoverage:meliAdsComparable&&meliAds.coverage.complete}:row),{provider:'external',label:'Facturación externa',orders:externalOrders,revenue:externalRevenue,netRevenue:externalRevenue,profit:null,aov:externalOrders?externalRevenue/externalOrders:0,costCoverage:false}];
  const exchangeRate=data.exchangeRate?{...data.exchangeRate,effective_rate:Number(data.exchangeRate.base_rate||0)*(1+Number(data.exchangeRate.adjustment_percent||0)/100)}:null;
  return {channelNames,historyFrom:historyFrom||null,period:windowPeriod(analyticsWindow(days,offset,range)),tiktokAds:{connected:tiktokConnected&&Boolean(tiktok.selected),selected:tiktok.selected,sync:tiktok.sync,summary:tiktok.summary,campaigns:tiktok.campaigns},googleAds:{connected:googleAdsConnected&&Boolean(google.selected),selected:google.selected,sync:google.sync,summary:google.summary,campaigns:google.campaigns},metrics:{refundLoss,meliAdSpend,tiktokAdSpend,tiktokAdsComparable,tiktokReportedRevenue,tiktokPurchases,tiktokCurrency,tiktokRoas,tiktokCpa,googleAdSpend,googleAdsComparable,googleReportedRevenue,googleConversions,googleCurrency,googleRoas,googleCpa,totalAdSpend,meliAdsComparable,revenue,externalRevenue,totalRevenue,profitBeforeAds,profit,margin:revenue?profit/revenue*100:0,orders:paidOrders,externalOrders,totalOrders,aov:paidOrders?revenue/paidOrders:0,totalAov:totalOrders?totalRevenue/totalOrders:0,netRevenue,productCost,shipping,commissions,taxes,additional,fixedCosts:fixed,marginBeforeFixed:revenue?(profit+fixed)/revenue*100:0,adSpend,metaReportedRevenue,metaPurchases,reportedRoas:adSpend?metaReportedRevenue/adSpend:0,blendedRoas:totalAdSpend?revenue/totalAdSpend:0,cpa:metaPurchases?adSpend/metaPurchases:0,adSpendComparable,metaCurrency,metaAdSpend:counted.spend,metaAdsCounted:counted.accounts.length>0,tiktokAdSpendStore:tiktokCounted.spend,googleAdSpendStore:googleCounted.spend,manualAdSpend:counted.manual.spend},adConversion:{usdRate:counted.rates.kind,converted:counted.converted||tiktokCounted.converted||googleCounted.converted||counted.manual.converted,missingDays:counted.missingDays+tiktokCounted.missingDays+googleCounted.missingDays+counted.manual.missingDays,accounts:counted.accounts,manual:counted.manual.entries},countedCampaigns:{meta:counted.campaigns,tiktok:scaled(tiktok.campaigns,tiktokCounted.factors,'purchase_value'),google:scaled(google.campaigns,googleCounted.factors,'conversions_value')},meliAds,ads:{connected:Boolean(meta.selected),selected:meta.selected,sync:meta.sync},orders:summary.latest,paymentMethods:data.paymentMethods,products:data.products,sync:data.sync,metaTimeline:meta.daily.map(row=>({date:String(row.date),orders:0,storeRevenue:0,externalRevenue:0,profit:0,adSpend:Number(row.spend||0),operatingCosts:0})),googleTimeline:adTimeline(google.daily),tiktokTimeline:adTimeline(tiktok.daily),timeline:[...timelineMap.values()].sort((a,b)=>a.date.localeCompare(b.date)),channelTimelines:summary.channelTimelines,channels,exchangeRate,quality:summary.quality,taxSetup:taxSetupView(data.settings as Record<string,unknown>|null,summary.totals)};
}
