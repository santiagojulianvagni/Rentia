import { getExchangeRateSettings } from '../db/database';
import { getExchangeRateCoverage, getExchangeRatePoints, saveExchangeRatePoints } from '../db/ad-spend';
import { parseRateHistory, rateOn, type RatePoint } from '../lib/ad-currency';
import { fetchRateJson, getLiveRates } from '../lib/exchange-rate-provider';
import { adjustedRate, asRateType, rateHouses } from '../lib/exchange-rates';
import type { ImportPayment } from '../lib/imports';
import { argentinaDay } from '../lib/local-date';

// A cuánto estaba el dólar de la tienda (oficial, blue o MEP, con su ajuste) el día en que pagó cada parte de una
// importación. Con cotización manual no hay historial: se usa la que tiene cargada.
const HISTORY_DAYS=800,STALE_MS=3*60*60*1000;
const back=(day:string,days:number)=>new Date(Date.parse(`${day}T12:00:00Z`)-days*86_400_000).toISOString().slice(0,10);

async function points(house:string,today:string):Promise<RatePoint[]> {
  const from=back(today,HISTORY_DAYS),covered=await getExchangeRateCoverage(house);
  const stale=!covered.last||(covered.last<back(today,2)&&(!covered.fetchedAt||Date.now()-Date.parse(covered.fetchedAt)>STALE_MS));
  if(stale)try {
    const fresh=parseRateHistory(await fetchRateJson(`https://api.argentinadatos.com/v1/cotizaciones/dolares/${house}`),house,from,today);
    if(fresh.length)await saveExchangeRatePoints(house,fresh);
  } catch(error) {console.warn('Import rates unavailable',error instanceof Error?error.message:'unknown');}
  return getExchangeRatePoints(house,from,today);
}

export type ImportRates={today:number|null;on:(day:string)=>number|null};
export async function importRates(userId:string,now=new Date()):Promise<ImportRates> {
  const settings=await getExchangeRateSettings(userId),today=argentinaDay(now.toISOString()),type=asRateType(settings?.rate_type||'official');
  const live=(await getLiveRates(settings||null).catch(()=>null))?.effectiveRate??null;
  if(type==='manual')return {today:live,on:()=>live};
  const list=await points(rateHouses[type],today).catch(()=>[]),adjust=Number(settings?.adjustment_percent)||0;
  return {today:live,on:day=>day>=today?live:adjustedRate(rateOn(list,day),adjust)??live};
}

// Completa el dólar de los pagos hechos que no lo tienen. Si la tienda escribió el suyo, se respeta.
export function withRates(payments:ImportPayment[],rates:ImportRates,today:string):ImportPayment[] {
  return payments.map(payment=>{
    if(!payment.paid)return {...payment,paidOn:null,rate:null};
    // Sin fecha no se sabe a qué dólar se pagó: queda sin fijar y se usa el de hoy.
    const paidOn=payment.paidOn||(payment.date&&payment.date<=today?payment.date:null);
    return {...payment,paidOn,rate:payment.rate&&payment.rate>0?payment.rate:paidOn?rates.on(paidOn):null};
  });
}
export const needsRates=(payments:ImportPayment[])=>payments.some(payment=>payment.paid&&!(Number(payment.rate)>0)&&Boolean(payment.paidOn||payment.date));
