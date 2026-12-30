import { getExchangeRateSettings } from '../db/database';
import { rateOn } from '../lib/ad-currency';
import { getLiveRates } from '../lib/exchange-rate-provider';
import { adjustedRate, asRateType, rateHouses, type LiveRates, type MarketType } from '../lib/exchange-rates';
import { argentinaDay } from '../lib/local-date';
import { housePoints } from './exchange-history';

// El dólar de la tienda. Si la fuente del precio de hoy no contesta, usa el último que quedó guardado de ese mismo dólar.
const lastKnown=async(type:MarketType)=>(await housePoints(rateHouses[type])).at(-1)||null;
export const storeRates=async(userId:string):Promise<LiveRates>=>getLiveRates(await getExchangeRateSettings(userId),lastKnown);

// A cuánto estaba hace una semana, con el ajuste de la tienda (para avisar si se movió fuerte). Manual: no hay historial.
export async function rateWeekAgo(live:Pick<LiveRates,'rateType'|'adjustmentPercent'>,now=new Date()):Promise<number|null> {
  const type=asRateType(live.rateType);
  if(type==='manual')return null;
  const day=argentinaDay(new Date(now.getTime()-7*86_400_000).toISOString());
  return adjustedRate(rateOn(await housePoints(rateHouses[type],now).catch(()=>[]),day),live.adjustmentPercent);
}
