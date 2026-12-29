import { database } from './client';
import { ARGENTINA_MONTH_SQL } from '../lib/local-date';
import { asUsdRateKind, type RatePoint, type UsdRateKind } from '../lib/ad-currency';
import type { ManualAdChannel, ManualAdCurrency, ManualAdEntry } from '../lib/manual-ads';

// Publicidad que descuenta la ganancia: cuentas de Meta que suma la tienda (la elegida y las marcadas),
// con qué dólar se pasan las cuentas en dólares, meses confirmados sin publicidad y cotizaciones diarias.
export const MAX_INCLUDED_META_ACCOUNTS=5;
const COUNTED_META="(a.selected=1 OR a.included=1)";

export type CountedMetaAccount={external_account_id:string;name:string;currency:string;selected:number;included:number};

export async function getCountedMetaAccounts(userId:string) {
  const rows=await database().prepare(`SELECT a.external_account_id,a.name,a.currency,a.selected,a.included FROM meta_ad_accounts a WHERE a.user_id=? AND ${COUNTED_META} ORDER BY a.selected DESC,a.name`).bind(userId).all<CountedMetaAccount>();
  return rows.results.map(row=>({...row,selected:Number(row.selected),included:Number(row.included)}));
}

// Todas las cuentas de Meta, con lo que gastaron en los últimos 30 días, entre qué días tienen gasto y cuánto
// gastaron en el mes de su último gasto (para una cuenta vieja, «gasto en mayo»).
export async function getMetaAccountsForSpend(userId:string,recentFrom:string) {
  const [rows,months]=await Promise.all([
    database().prepare("SELECT a.external_account_id,a.name,a.currency,a.selected,a.included,a.lifetime_spend,COALESCE(SUM(CASE WHEN i.insight_date>=? THEN i.spend ELSE 0 END),0) AS recent_spend,MIN(CASE WHEN i.spend>0 THEN i.insight_date END) AS first_spend,MAX(CASE WHEN i.spend>0 THEN i.insight_date END) AS last_spend FROM meta_ad_accounts a LEFT JOIN meta_insights_daily i ON i.user_id=a.user_id AND i.external_account_id=a.external_account_id WHERE a.user_id=? GROUP BY a.id ORDER BY a.selected DESC,a.name").bind(recentFrom,userId).all<Record<string,unknown>>(),
    database().prepare("SELECT external_account_id,left(insight_date,7) AS month,COALESCE(SUM(spend),0) AS spend FROM meta_insights_daily WHERE user_id=? GROUP BY 1,2").bind(userId).all<Record<string,unknown>>(),
  ]);
  const monthly=new Map(months.results.map(row=>[`${row.external_account_id}|${row.month}`,Number(row.spend||0)]));
  return rows.results.map(row=>{
    const lastSpend=row.last_spend?String(row.last_spend):null;
    return {external_account_id:String(row.external_account_id),name:String(row.name||row.external_account_id),currency:String(row.currency||''),selected:Number(row.selected)===1,included:Number(row.included)===1,hasSpend:row.lifetime_spend===null||row.lifetime_spend===undefined?null:Number(row.lifetime_spend)>0,recentSpend:Number(row.recent_spend||0),firstSpend:row.first_spend?String(row.first_spend):null,lastSpend,lastMonthSpend:lastSpend?monthly.get(`${row.external_account_id}|${lastSpend.slice(0,7)}`)||0:0};
  });
}

export async function setMetaAccountIncluded(userId:string,accountId:string,included:boolean) {
  const exists=await database().prepare("SELECT selected FROM meta_ad_accounts WHERE user_id=? AND external_account_id=?").bind(userId,accountId).first<{selected:number}>();
  if(!exists)return 'invalid_account' as const;
  if(included){
    const count=await database().prepare("SELECT COUNT(*) AS total FROM meta_ad_accounts WHERE user_id=? AND included=1 AND external_account_id<>?").bind(userId,accountId).first<{total:number}>();
    if(Number(count?.total||0)>=MAX_INCLUDED_META_ACCOUNTS)return 'too_many' as const;
  }
  await database().prepare("UPDATE meta_ad_accounts SET included=? WHERE user_id=? AND external_account_id=?").bind(included?1:0,userId,accountId).run();
  return 'ok' as const;
}

// Cuentas marcadas para sumar que no son la elegida: la sincronización de Meta también trae su gasto.
export async function getIncludedMetaAccountIds(userId:string) {
  const rows=await database().prepare("SELECT external_account_id FROM meta_ad_accounts WHERE user_id=? AND included=1 AND selected=0 ORDER BY name LIMIT ?").bind(userId,MAX_INCLUDED_META_ACCOUNTS).all<{external_account_id:string}>();
  return rows.results.map(row=>String(row.external_account_id));
}

// Gasto diario de cada cuenta que suma la tienda, en la moneda de esa cuenta.
export async function getCountedMetaDaily(userId:string,since:string,until:string) {
  const rows=await database().prepare(`SELECT i.external_account_id AS account,i.insight_date AS date,COALESCE(SUM(i.spend),0) AS spend,COALESCE(SUM(i.purchase_value),0) AS purchase_value,COALESCE(SUM(i.purchases),0) AS purchases FROM meta_insights_daily i JOIN meta_ad_accounts a ON a.user_id=i.user_id AND a.external_account_id=i.external_account_id AND ${COUNTED_META} WHERE i.user_id=? AND i.insight_date>=? AND i.insight_date<? GROUP BY i.external_account_id,i.insight_date ORDER BY i.insight_date`)
    .bind(userId,since,until).all<Record<string,unknown>>();
  return rows.results.map(row=>({account:String(row.account),date:String(row.date),spend:Number(row.spend||0),value:Number(row.purchase_value||0),purchases:Number(row.purchases||0)}));
}

// Campañas de las cuentas que suma la tienda, con su gasto del período (en la moneda de su cuenta).
export async function getCountedMetaCampaigns(userId:string,since:string,until:string) {
  const rows=await database().prepare(`SELECT c.external_account_id,c.external_campaign_id,c.name,c.status,c.effective_status,c.daily_budget,c.adset_daily_budget,COALESCE(SUM(i.spend),0) AS spend,COALESCE(SUM(i.purchases),0) AS purchases,COALESCE(SUM(i.purchase_value),0) AS purchase_value FROM meta_campaigns c JOIN meta_ad_accounts a ON a.user_id=c.user_id AND a.external_account_id=c.external_account_id AND ${COUNTED_META} LEFT JOIN meta_insights_daily i ON i.user_id=c.user_id AND i.external_account_id=c.external_account_id AND i.external_campaign_id=c.external_campaign_id AND i.insight_date>=? AND i.insight_date<? WHERE c.user_id=? GROUP BY c.id ORDER BY spend DESC,c.name LIMIT 500`)
    .bind(since,until,userId).all<Record<string,unknown>>();
  return rows.results.map(row=>({account:String(row.external_account_id),external_campaign_id:String(row.external_campaign_id),name:String(row.name||'Campaña sin nombre'),status:row.status===null||row.status===undefined?null:String(row.status),effective_status:row.effective_status===null||row.effective_status===undefined?null:String(row.effective_status),daily_budget:Number(row.daily_budget||0),adset_daily_budget:Number(row.adset_daily_budget||0),spend:Number(row.spend||0),purchases:Number(row.purchases||0),purchase_value:Number(row.purchase_value||0)}));
}

export async function getAdSpendSettings(userId:string):Promise<{usdRate:UsdRateKind}> {
  const row=await database().prepare("SELECT usd_rate FROM ad_spend_settings WHERE user_id=?").bind(userId).first<{usd_rate:string}>();
  return {usdRate:asUsdRateKind(row?.usd_rate)};
}

export async function saveAdSpendSettings(userId:string,usdRate:UsdRateKind) {
  await database().prepare("INSERT INTO ad_spend_settings (user_id,usd_rate,updated_at) VALUES (?,?,?) ON CONFLICT(user_id) DO UPDATE SET usd_rate=excluded.usd_rate,updated_at=excluded.updated_at").bind(userId,usdRate,new Date().toISOString()).run();
}

export async function getReviewedAdMonths(userId:string) {
  const rows=await database().prepare("SELECT month FROM ad_spend_month_reviews WHERE user_id=? ORDER BY month").bind(userId).all<{month:string}>();
  return rows.results.map(row=>String(row.month));
}

// "Esos meses no hice publicidad": se guarda por tienda y mes; se puede deshacer.
export async function setReviewedAdMonths(userId:string,months:string[],reviewed:boolean,by:string|null) {
  const now=new Date().toISOString();
  await database().batch(months.map(month=>reviewed
    ?database().prepare("INSERT INTO ad_spend_month_reviews (user_id,month,decided_by,created_at) VALUES (?,?,?,?) ON CONFLICT(user_id,month) DO NOTHING").bind(userId,month,by,now)
    :database().prepare("DELETE FROM ad_spend_month_reviews WHERE user_id=? AND month=?").bind(userId,month)));
}

// Facturación cobrada por mes (hora argentina), para comparar contra la publicidad de cada mes.
export async function getMonthlyRevenue(userId:string,since:string) {
  const rows=await database().prepare(`SELECT ${ARGENTINA_MONTH_SQL('source_created_at')} AS month,COALESCE(SUM(total),0) AS revenue FROM orders WHERE user_id=? AND payment_status='paid' AND status!='cancelled' AND source_created_at>=? GROUP BY 1 ORDER BY 1`).bind(userId,since).all<{month:string;revenue:number}>();
  return rows.results.map(row=>({month:String(row.month),revenue:Number(row.revenue||0)}));
}

// Gasto diario de la cuenta elegida de TikTok y de Google, con su moneda (para el aviso de meses sin publicidad).
export async function getSelectedAdDaily(userId:string,platform:'tiktok'|'google',since:string) {
  const [accounts,insights]=platform==='tiktok'?['tiktok_ad_accounts','tiktok_insights_daily']:['google_ads_accounts','google_ads_insights_daily'];
  const rows=await database().prepare(`SELECT i.insight_date AS date,a.currency,COALESCE(SUM(i.spend),0) AS spend FROM ${insights} i JOIN ${accounts} a ON a.user_id=i.user_id AND a.external_account_id=i.external_account_id AND a.selected=1 WHERE i.user_id=? AND i.insight_date>=? GROUP BY i.insight_date,a.currency ORDER BY i.insight_date`).bind(userId,since).all<{date:string;currency:string;spend:number}>();
  return rows.results.map(row=>({date:String(row.date),currency:String(row.currency||''),spend:Number(row.spend||0)}));
}

export async function getExchangeRatePoints(house:string,from:string,to:string):Promise<RatePoint[]> {
  const rows=await database().prepare("SELECT rate_date,sell FROM exchange_rate_daily WHERE house=? AND rate_date>=? AND rate_date<=? ORDER BY rate_date").bind(house,from,to).all<{rate_date:string;sell:number}>();
  return rows.results.map(row=>({date:String(row.rate_date),sell:Number(row.sell)}));
}

export async function getExchangeRateCoverage(house:string) {
  const row=await database().prepare("SELECT MIN(rate_date) AS first,MAX(rate_date) AS last,MAX(fetched_at) AS fetched FROM exchange_rate_daily WHERE house=?").bind(house).first<{first:string|null;last:string|null;fetched:string|null}>();
  return {first:row?.first||null,last:row?.last||null,fetchedAt:row?.fetched||null};
}

export async function saveExchangeRatePoints(house:string,points:RatePoint[]) {
  const now=new Date().toISOString();
  const statements=points.map(point=>database().prepare("INSERT INTO exchange_rate_daily (house,rate_date,sell,fetched_at) VALUES (?,?,?,?) ON CONFLICT(house,rate_date) DO UPDATE SET sell=excluded.sell,fetched_at=excluded.fetched_at").bind(house,point.date,point.sell,now));
  for(let index=0;index<statements.length;index+=200)await database().batch(statements.slice(index,index+200));
}

// Publicidad cargada a mano (por tienda): un monto por mes, canal y moneda.
const MANUAL_COLUMNS='id,month,channel,name,currency,amount';
const manualRow=(row:Record<string,unknown>):ManualAdEntry=>({id:Number(row.id),month:String(row.month),channel:String(row.channel) as ManualAdChannel,name:row.name===null||row.name===undefined||row.name===''?null:String(row.name),currency:String(row.currency) as ManualAdCurrency,amount:Number(row.amount)});
export const MAX_MANUAL_AD_ENTRIES=500;

export async function listManualAdSpend(userId:string,fromMonth?:string,toMonth?:string) {
  const rows=fromMonth&&toMonth
    ?await database().prepare(`SELECT ${MANUAL_COLUMNS} FROM manual_ad_spend WHERE user_id=? AND month>=? AND month<=? ORDER BY month DESC,id`).bind(userId,fromMonth,toMonth).all<Record<string,unknown>>()
    :await database().prepare(`SELECT ${MANUAL_COLUMNS} FROM manual_ad_spend WHERE user_id=? ORDER BY month DESC,id`).bind(userId).all<Record<string,unknown>>();
  return rows.results.map(manualRow);
}

export type ManualAdInput={month:string;channel:ManualAdChannel;name:string|null;currency:ManualAdCurrency;amount:number};
// Crea (sin id) o cambia (con id) un monto. Solo toca los montos de la misma tienda.
export async function saveManualAdSpend(userId:string,input:ManualAdInput,by:string|null,id?:number) {
  const now=new Date().toISOString(),name=input.name?.trim()||null;
  if(id!==undefined){
    const result=await database().prepare("UPDATE manual_ad_spend SET month=?,channel=?,name=?,currency=?,amount=?,updated_at=? WHERE id=? AND user_id=?").bind(input.month,input.channel,name,input.currency,input.amount,now,id,userId).run();
    return result.meta.changes>0?{status:'ok' as const,id}:{status:'not_found' as const};
  }
  const count=await database().prepare("SELECT COUNT(*) AS total FROM manual_ad_spend WHERE user_id=?").bind(userId).first<{total:number}>();
  if(Number(count?.total||0)>=MAX_MANUAL_AD_ENTRIES)return {status:'too_many' as const};
  const row=await database().prepare("INSERT INTO manual_ad_spend (user_id,month,channel,name,currency,amount,created_by,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?) RETURNING id").bind(userId,input.month,input.channel,name,input.currency,input.amount,by,now,now).first<{id:number}>();
  return {status:'ok' as const,id:Number(row?.id)};
}

export async function deleteManualAdSpend(userId:string,id:number) {
  const result=await database().prepare("DELETE FROM manual_ad_spend WHERE id=? AND user_id=?").bind(id,userId).run();
  return result.meta.changes>0;
}

// Gasto por mes de cada canal conectado, en la moneda de su cuenta: Meta (las cuentas que suma la tienda),
// TikTok y Google (la cuenta elegida) y Mercado Libre Product Ads (el anunciante elegido). Para avisar si un
// monto cargado a mano se superpone con una cuenta conectada.
export async function getConnectedMonthlySpend(userId:string,since:string) {
  const month=(column:string)=>`left(${column},7)`;
  const [meta,tiktok,google,meli]=await Promise.all([
    database().prepare(`SELECT ${month('i.insight_date')} AS month,a.currency,COALESCE(SUM(i.spend),0) AS spend FROM meta_insights_daily i JOIN meta_ad_accounts a ON a.user_id=i.user_id AND a.external_account_id=i.external_account_id AND ${COUNTED_META} WHERE i.user_id=? AND i.insight_date>=? GROUP BY 1,2`).bind(userId,since).all<Record<string,unknown>>(),
    database().prepare(`SELECT ${month('i.insight_date')} AS month,a.currency,COALESCE(SUM(i.spend),0) AS spend FROM tiktok_insights_daily i JOIN tiktok_ad_accounts a ON a.user_id=i.user_id AND a.external_account_id=i.external_account_id AND a.selected=1 WHERE i.user_id=? AND i.insight_date>=? GROUP BY 1,2`).bind(userId,since).all<Record<string,unknown>>(),
    database().prepare(`SELECT ${month('i.insight_date')} AS month,a.currency,COALESCE(SUM(i.spend),0) AS spend FROM google_ads_insights_daily i JOIN google_ads_accounts a ON a.user_id=i.user_id AND a.external_account_id=i.external_account_id AND a.selected=1 WHERE i.user_id=? AND i.insight_date>=? GROUP BY 1,2`).bind(userId,since).all<Record<string,unknown>>(),
    database().prepare(`SELECT ${month('d.date')} AS month,a.currency,COALESCE(SUM(d.cost_cents),0)/100.0 AS spend FROM meli_ads_daily d JOIN meli_ads_accounts a ON a.user_id=d.user_id AND a.seller_id=d.seller_id AND a.advertiser_id=d.advertiser_id AND a.selected=1 WHERE d.user_id=? AND d.date>=? GROUP BY 1,2`).bind(userId,since).all<Record<string,unknown>>(),
  ]);
  const rows=(channel:'meta'|'tiktok'|'google'|'mercadolibre',result:{results:Record<string,unknown>[]})=>result.results.map(row=>({channel,month:String(row.month),currency:String(row.currency||''),spend:Number(row.spend||0)}));
  return [...rows('meta',meta),...rows('tiktok',tiktok),...rows('google',google),...rows('mercadolibre',meli)].filter(row=>row.spend>0);
}
