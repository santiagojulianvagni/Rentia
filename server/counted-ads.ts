import { getAdSpendSettings, getCountedMetaAccounts, getCountedMetaCampaigns, getCountedMetaDaily, listManualAdSpend } from '../db/ad-spend';
import { type RatePoint, type UsdRateKind } from '../lib/ad-currency';
import { countAccountsAds } from '../lib/counted-ads';
import { argentinaDay } from '../lib/local-date';
import { spreadManualAds } from '../lib/manual-ads';
import { usdRatePoints } from './exchange-history';

// Cotizaciones solo si hace falta: alguna cuenta publicitaria está en otra moneda que la tienda.
export async function ratesFor(userId:string,currencies:Array<string|null|undefined>,storeCurrency:string):Promise<{kind:UsdRateKind;points:RatePoint[]}> {
  const {usdRate}=await getAdSpendSettings(userId);
  const store=String(storeCurrency||'ARS').toUpperCase();
  // Una moneda vacía (cuenta sin dato) no se puede convertir igual: no pide cotizaciones.
  const foreign=currencies.some(currency=>{const value=String(currency??'').trim().toUpperCase();return Boolean(value)&&value!==store;});
  return {kind:usdRate,points:foreign?await usdRatePoints(usdRate).catch(()=>[]):[]};
}

// Meta: la cuenta elegida más las que la tienda marcó para sumar, todo en la moneda de la tienda. También trae
// la publicidad cargada a mano del período (manual), repartida por día y pasada con el mismo dólar.
export async function countedMetaAds(userId:string,since:string,until:string,storeCurrency:string,extraCurrencies:Array<string|null|undefined>=[]) {
  const [accounts,daily,campaigns,manualEntries]=await Promise.all([getCountedMetaAccounts(userId),getCountedMetaDaily(userId,since,until),getCountedMetaCampaigns(userId,since,until),listManualAdSpend(userId,since.slice(0,7),until.slice(0,7))]);
  const rates=await ratesFor(userId,[...accounts.map(account=>account.currency),...extraCurrencies,...manualEntries.map(entry=>entry.currency)],storeCurrency);
  const today=argentinaDay(new Date().toISOString());
  const manual=spreadManualAds({entries:manualEntries,since,until,today,storeCurrency,points:rates.points,kind:rates.kind});
  return {...countAccountsAds({accounts,daily,campaigns,storeCurrency,points:rates.points,kind:rates.kind,today}),rates,today,manual};
}
