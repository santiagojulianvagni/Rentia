import { alertEmailUsers, getAlertSettings } from '../db/database';
import { getMeliReputation } from '../db/mercadolibre';
import { alertEmailFor, pesos, type LoadedAlerts } from '../lib/alert-notices';
import type { AlertInput } from '../lib/alerts';
import { campaignMargins, campaignProfits } from '../lib/campaign-profit';
import { sendEmail } from '../lib/email/send';
import { argentinaDay } from '../lib/local-date';
import { reputationNotice } from '../lib/meli-reputation-notice';
import { metaAccountProblem } from '../lib/meta-account-status';
import type { Sender } from '../lib/notifications';
import { sharedStockRows } from '../lib/stock-packs';
import { dashboardPayload } from './dashboard-payload';
import { productAnalytics } from './product-analytics';

// Los números de una tienda para el mail de cosas urgentes: los mismos que ve la campanita. Los despachos, los pagos de
// importaciones y los anuncios creados desde Rentia no van acá porque ya tienen su propio mail.
const DAY=86_400_000,iso=(value:number)=>new Date(value).toISOString().slice(0,10);

async function loadAlerts(userId:string,now:Date):Promise<LoadedAlerts> {
  const today=argentinaDay(now.toISOString()),base=Date.parse(`${today}T00:00:00Z`),at=(from:number,to:number)=>dashboardPayload(userId,new URL(`https://rentia.local/api/dashboard?start=${iso(base-from*DAY)}&end=${iso(base-to*DAY)}`));
  const [current,previous,products,settings,reputation]=await Promise.all([at(29,0),at(59,30),productAnalytics(userId,new URL('https://rentia.local/api/products/analytics?days=30')),getAlertSettings(userId),getMeliReputation(userId).catch(()=>null)]);
  const m=current.metrics,p=previous.metrics,margins=campaignMargins(current as unknown as Parameters<typeof campaignMargins>[0]);
  const metrics=(value:typeof m)=>({revenue:Number(value.totalRevenue||0),profit:Number(value.profit||0),margin:Number(value.margin||0),orders:Number(value.totalOrders||0)});
  const active=(products.products as Array<Parameters<typeof sharedStockRows>[0][number]&{rentia_archived:number;effective_cost:number;profit:number}>).filter(row=>!Number(row.rentia_archived));
  const quality=current.quality,sync=(current.sync as {status?:string}).status,stored=reputation?.reputation_json?JSON.parse(reputation.reputation_json):null;
  return {reputation:Boolean(stored),syncDone:sync==='success',input:{
    metrics:metrics(m),previous:metrics(p),quality:{completeOrders:quality.completeOrders,totalOrders:quality.totalOrders},
    adsConnected:Boolean(current.ads?.connected),metaProblem:current.ads?.connected?metaAccountProblem(current.ads.selected):undefined,syncError:sync==='error',
    products:sharedStockRows(active,products.stockLinks||[]) as unknown as AlertInput['products'],missingCosts:active.filter(row=>!(Number(row.effective_cost)>0)).length,
    campaigns:campaignProfits({meta:current.countedCampaigns?.meta||[],mercadolibre:m.meliAdsComparable?current.meliAds?.campaigns||[]:[],tiktok:current.countedCampaigns?.tiktok||[],google:current.countedCampaigns?.google||[],metaMargin:margins.meta,meliMargin:margins.mercadolibre} as Parameters<typeof campaignProfits>[0]),
    settings,money:pesos,reputation:reputationNotice(stored,reputation?.site_id??null),today,
  }};
}

const TIME_LIMIT=30_000;
export async function dailyAlertEmails(now=new Date(),send:Sender=sendEmail) {
  const result={checked:0,sent:0,failed:0},started=Date.now();
  for(const userId of await alertEmailUsers()) {
    if(Date.now()-started>TIME_LIMIT)break;
    result.checked++;
    try { if((await alertEmailFor(userId,{now,send,load:loadAlerts})).sent)result.sent++; } catch { result.failed++; }
  }
  return result;
}
