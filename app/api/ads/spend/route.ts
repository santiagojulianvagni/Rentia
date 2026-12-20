import { z } from 'zod';
import { getAccount } from '../../../../db/database';
import { getCountedMetaDaily, getCountedMetaAccounts, getMetaAccountsForSpend, getMonthlyRevenue, getReviewedAdMonths, getSelectedAdDaily, listManualAdSpend, saveAdSpendSettings, setMetaAccountIncluded, setReviewedAdMonths } from '../../../../db/ad-spend';
import { manualMonthTotals } from '../../../../lib/manual-ads';
import { adSpendGaps, USD_RATE_KINDS, type MonthAds } from '../../../../lib/ad-currency';
import { countAccountsAds, countPlatformAds } from '../../../../lib/counted-ads';
import { syncMetaAds } from '../../../../lib/meta';
import { AD_SYNC_BUSY_MESSAGE, adSyncAllowed } from '../../../../lib/ad-sync-limits';
import { argentinaDay } from '../../../../lib/local-date';
import { ratesFor } from '../../../../server/counted-ads';
import { HttpError, route } from '../../../../server/http/route';

const shiftDay=(day:string,days:number)=>{const date=new Date(`${day}T12:00:00Z`);date.setUTCDate(date.getUTCDate()+days);return date.toISOString().slice(0,10);};

// Cuentas de Meta que suma la tienda, con qué dólar se pasan las cuentas en dólares y los meses con
// ventas y publicidad en $ 0 (para el aviso del Estado de resultados).
export const GET=route({},async({user})=>{
  const today=argentinaDay(new Date().toISOString());
  const since=`${shiftDay(`${today.slice(0,7)}-01`,-370).slice(0,7)}-01`;
  const account=await getAccount(user.id);
  const storeCurrency=account?.currency||'ARS';
  const [accounts,counted,metaDaily,tiktok,google,revenue,reviewed,manual]=await Promise.all([
    getMetaAccountsForSpend(user.id,shiftDay(today,-29)),getCountedMetaAccounts(user.id),getCountedMetaDaily(user.id,since,'9999-12-31'),
    getSelectedAdDaily(user.id,'tiktok',since),getSelectedAdDaily(user.id,'google',since),getMonthlyRevenue(user.id,`${since}T03:00:00.000Z`),getReviewedAdMonths(user.id),listManualAdSpend(user.id,since.slice(0,7),today.slice(0,7)),
  ]);
  const rates=await ratesFor(user.id,[...counted.map(row=>row.currency),tiktok[0]?.currency,google[0]?.currency,...manual.map(row=>row.currency)],storeCurrency);
  const spend=new Map<string,number>();
  const add=(rows:Array<{date:string;spend:number}>)=>{for(const row of rows)spend.set(row.date.slice(0,7),(spend.get(row.date.slice(0,7))||0)+row.spend);};
  add(countAccountsAds({accounts:counted,daily:metaDaily,storeCurrency,points:rates.points,kind:rates.kind,today}).daily);
  for(const platform of [tiktok,google])add(countPlatformAds({currency:platform[0]?.currency,daily:platform,storeCurrency,points:rates.points,kind:rates.kind,today}).daily);
  // La publicidad cargada a mano también cuenta: un mes con un monto cargado ya no se marca.
  for(const [month,value] of manualMonthTotals({entries:manual,today,storeCurrency,points:rates.points,kind:rates.kind}))spend.set(month,(spend.get(month)||0)+value);
  const months:MonthAds[]=revenue.map(row=>({month:row.month,revenue:row.revenue,adSpend:spend.get(row.month)||0}));
  return {storeCurrency,usdRate:rates.kind,accounts,gaps:{...adSpendGaps(months,reviewed),months}};
});

const Body=z.discriminatedUnion('action',[
  z.object({action:z.literal('include'),accountId:z.string().min(1).max(64),included:z.boolean()}),
  z.object({action:z.literal('usd-rate'),usdRate:z.enum(USD_RATE_KINDS as [string,...string[]])}),
  z.object({action:z.literal('no-ads'),months:z.array(z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/)).min(1).max(24),value:z.boolean()}),
]);

export const PUT=route({access:'manager',origin:'same',body:Body,invalidBody:'invalid_request'},async({user,body})=>{
  if(body.action==='usd-rate'){await saveAdSpendSettings(user.id,body.usdRate as (typeof USD_RATE_KINDS)[number]);return {ok:true};}
  if(body.action==='no-ads'){await setReviewedAdMonths(user.id,[...new Set(body.months)],body.value,user.clerkUserId||user.email||null);return {ok:true};}
  if(body.included&&!await adSyncAllowed(user.id,'meta'))throw new HttpError(429,AD_SYNC_BUSY_MESSAGE);
  const result=await setMetaAccountIncluded(user.id,body.accountId,body.included);
  if(result==='invalid_account')throw new HttpError(400,'invalid_account');
  if(result==='too_many')throw new HttpError(400,'too_many_accounts');
  if(!body.included)return {ok:true};
  // Al marcar una cuenta se trae su gasto enseguida; si Meta falla, la marca queda y se trae en la próxima actualización.
  try {await syncMetaAds(user.id);return {ok:true};}
  catch(error){return {ok:true,syncError:error instanceof Error?error.message:'sync_failed'};}
});
