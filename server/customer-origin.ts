import { analyticsWindow, getGoogleAdsData, getTiktokAdsData } from '../db/database';
import { listManualAdSpend } from '../db/ad-spend';
import { countedMetaAds } from './counted-ads';
import { countPlatformAds } from '../lib/counted-ads';
import { spreadManualAds } from '../lib/manual-ads';
import type { AdChannel } from '../lib/customer-origin';
import type { ArrivalCampaign } from '../lib/sale-origin';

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
  const list=(channel:AdChannel,rows:Array<{external_campaign_id:string;name:string;spend:number;purchases?:number;conversions?:number}>,factor:number|null=1):ArrivalCampaign[]=>factor===null?[]:rows.map(row=>({channel,id:row.external_campaign_id,name:row.name,spend:row.spend*factor,claimed:row.purchases??row.conversions??0}));
  return {spend:{
    meta:build(counted.accounts.length>0,{spend:counted.spend,missingDays:counted.missingDays},'meta'),
    google:build(Boolean(google.selected),googleAds,'google'),
    tiktok:build(Boolean(tiktok.selected),tiktokAds,'tiktok'),
  },daily:[...days].sort(([a],[b])=>a.localeCompare(b)).map(([date,spend])=>({date,spend})),campaigns:[...list('meta',counted.campaigns),...list('google',google.selected?google.campaigns:[],googleAds.factors.spend),...list('tiktok',tiktok.selected?tiktok.campaigns:[],tiktokAds.factors.spend)],metaPurchases:counted.accounts.length?counted.purchases:null};
}
