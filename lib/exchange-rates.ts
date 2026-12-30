export type RateType = 'official' | 'blue' | 'mep' | 'card' | 'ccl' | 'wholesale' | 'crypto' | 'manual';
export type MarketType=Exclude<RateType,'manual'>;
export type RateSettings = {rate_type:string;base_rate:number;adjustment_percent:number;updated_at:string|null};
export type MarketQuote = {buy:number|null;sell:number;updatedAt:string|null};
export type QuotePoint = {date:string;sell:number};
export type LiveRates = {
  rates:{ARS:number;USD?:number;EUR?:number};source:string;updatedAt:string|null;fetchedAt:string;
  quotes:Partial<Record<RateType,MarketQuote>>;baseRate:number|null;effectiveRate:number|null;
  rateType:RateType;adjustmentPercent:number;status:'live'|'cached'|'fallback'|'manual'|'unavailable';
  weekAgo?:number|null;
};
export const rateLabels:Record<RateType,string>={official:'Oficial',blue:'Blue',mep:'MEP',card:'Tarjeta',ccl:'Contado con liqui',wholesale:'Mayorista',crypto:'Cripto',manual:'Manual'};
// Cómo se llama cada dólar en DolarApi y ArgentinaDatos.
export const rateHouses:Record<MarketType,string>={official:'oficial',blue:'blue',mep:'bolsa',card:'tarjeta',ccl:'contadoconliqui',wholesale:'mayorista',crypto:'cripto'};
export const MARKET_TYPES=Object.keys(rateHouses) as MarketType[];
export const defaultRateSettings:RateSettings={rate_type:'official',base_rate:0,adjustment_percent:0,updated_at:null};
export function asRateType(value:string):RateType {return Object.hasOwn(rateLabels,value)?value as RateType:'official';}
export function adjustedRate(base:number|null,adjustment:number):number|null {
  const value=base===null?0:base*(1+adjustment/100);
  return Number.isFinite(value)&&value>0?value:null;
}
export function parseMarketQuotes(data:unknown):LiveRates['quotes'] {
  if(!Array.isArray(data))throw new Error('Invalid quotes response');
  const quotes:LiveRates['quotes']={};
  for(const [type,house] of Object.entries(rateHouses)) {
    const raw=data.find(row=>row?.casa===house);
    if(raw&&Number.isFinite(Number(raw.venta))&&Number(raw.venta)>0) {
      quotes[type as RateType]={sell:Number(raw.venta),buy:Number.isFinite(Number(raw.compra))&&raw.compra!=null?Number(raw.compra):null,updatedAt:typeof raw.fechaActualizacion==='string'&&!Number.isNaN(Date.parse(raw.fechaActualizacion))?raw.fechaActualizacion:null};
    }
  }
  if(!Object.keys(quotes).length)throw new Error('No valid quotes');
  return quotes;
}
// El dólar para rehacer costos y gastos guardados: si no hay cotización y lo único que queda es un precio de hace más de
// una semana, no se toca nada.
const TRUST_MS=7*24*60*60*1000;
export function trustedRate(live:Pick<LiveRates,'effectiveRate'|'status'|'updatedAt'>,now=Date.now()):number|null {
  if(live.status==='fallback'&&!(live.updatedAt&&now-Date.parse(live.updatedAt)<=TRUST_MS))return null;
  return live.effectiveRate;
}
