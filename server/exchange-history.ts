import { getExchangeRateCoverage, getExchangeRatePoints, saveExchangeRatePoints } from '../db/ad-spend';
import { parseRateHistory, rateHouse, type RatePoint, type UsdRateKind } from '../lib/ad-currency';
import { fetchRateJson } from '../lib/exchange-rate-provider';
import { argentinaDay } from '../lib/local-date';

// Precio de cada dólar día por día (publicidad en dólares, importaciones, Cotización dólar). Se guarda en exchange_rate_daily (es
// público y lo comparten todas las tiendas) y se baja de ArgentinaDatos cuando falta lo más reciente.
const HISTORY_DAYS=800,STALE_MS=3*60*60*1000,CACHE_MS=10*60*1000;
const cache=new Map<string,{points:RatePoint[];loadedAt:number}>();
const pending=new Map<string,Promise<void>>();
// Último intento fallido por casa: si la fuente está caída no se vuelve a esperar en cada pedido.
const failedAt=new Map<string,number>();
const shiftDay=(day:string,days:number)=>{const date=new Date(`${day}T12:00:00Z`);date.setUTCDate(date.getUTCDate()+days);return date.toISOString().slice(0,10);};

async function refresh(house:string,today:string) {
  const raw=await fetchRateJson(`https://api.argentinadatos.com/v1/cotizaciones/dolares/${house}`);
  const points=parseRateHistory(raw,house,shiftDay(today,-HISTORY_DAYS),today);
  if(!points.length)throw new Error('Empty quote history');
  await saveExchangeRatePoints(house,points);
}

// Una sola bajada a la vez por casa; si falla, se anota y no se reintenta hasta dentro de 3 horas.
function startRefresh(house:string,today:string) {
  if(!pending.has(house))pending.set(house,refresh(house,today).then(()=>{failedAt.delete(house);cache.delete(house);}).catch(error=>{failedAt.set(house,Date.now());console.warn('Exchange history unavailable',error instanceof Error?error.message:'unknown');}).finally(()=>pending.delete(house)));
  return pending.get(house)!;
}

export const usdRatePoints=(kind:UsdRateKind,now=new Date())=>housePoints(rateHouse(kind),now);
export async function housePoints(house:string,now=new Date()):Promise<RatePoint[]> {
  const today=argentinaDay(now.toISOString());
  const cached=cache.get(house);
  if(cached&&Date.now()-cached.loadedAt<CACHE_MS)return cached.points;
  const coverage=await getExchangeRateCoverage(house);
  // La fuente publica cada día al cerrar: se baja de nuevo si falta el de ayer y pasaron 3 horas.
  const stale=!coverage.last||(coverage.last<shiftDay(today,-1)&&(!coverage.fetchedAt||Date.now()-Date.parse(coverage.fetchedAt)>STALE_MS));
  const failed=failedAt.get(house);
  if(stale&&!(failed!==undefined&&Date.now()-failed<STALE_MS)){
    // Con cotizaciones guardadas se usan esas y se actualiza en segundo plano; solo se espera si no hay ninguna.
    const running=startRefresh(house,today);
    if(!coverage.last)await running;
  }
  const points=await getExchangeRatePoints(house,shiftDay(today,-HISTORY_DAYS),today);
  cache.set(house,{points,loadedAt:Date.now()});
  return points;
}
