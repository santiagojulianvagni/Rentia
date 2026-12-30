import { getExchangeRateSettings } from '../db/database';
import { rateOn } from '../lib/ad-currency';
import { adjustedRate, asRateType, rateHouses } from '../lib/exchange-rates';
import type { ImportPayment } from '../lib/imports';
import { argentinaDay } from '../lib/local-date';
import { housePoints } from './exchange-history';
import { storeRates } from './store-rate';

// A cuánto estaba el dólar de la tienda (con su ajuste) el día en que pagó cada parte de una
// importación. Con cotización manual no hay historial: se usa la que tiene cargada.
export type ImportRates={today:number|null;on:(day:string)=>number|null};
export async function importRates(userId:string,now=new Date()):Promise<ImportRates> {
  const settings=await getExchangeRateSettings(userId),today=argentinaDay(now.toISOString()),type=asRateType(settings?.rate_type||'official');
  const live=(await storeRates(userId).catch(()=>null))?.effectiveRate??null;
  if(type==='manual')return {today:live,on:()=>live};
  const list=await housePoints(rateHouses[type],now).catch(()=>[]),adjust=Number(settings?.adjustment_percent)||0;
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
