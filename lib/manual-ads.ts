import { convertDaily, type RatePoint, type UsdRateKind } from './ad-currency';
import { parseCost } from './amount-input';

// Publicidad cargada a mano: un monto por mes que se reparte parejo entre los días del mes. Solo suman los
// días que ya pasaron (hasta hoy, hora argentina) y los que caen dentro del período que se mira. Los dólares
// se pasan a la moneda de la tienda con el dólar de cada día, igual que las cuentas conectadas.
export const MANUAL_AD_CHANNELS=['meta','google','tiktok','mercadolibre','otra'] as const;
export type ManualAdChannel=typeof MANUAL_AD_CHANNELS[number];
export const manualChannelLabels:Record<ManualAdChannel,string>={meta:'Meta (Facebook, Instagram)',google:'Google',tiktok:'TikTok',mercadolibre:'Mercado Libre',otra:'Otra'};
export const MANUAL_AD_CURRENCIES=['ARS','USD'] as const;
export type ManualAdCurrency=typeof MANUAL_AD_CURRENCIES[number];
export type ManualAdEntry={id:number;month:string;channel:ManualAdChannel;name:string|null;currency:ManualAdCurrency;amount:number};
export const MAX_MANUAL_AD_AMOUNT=1e12;
export const FIRST_MANUAL_AD_MONTH='2015-01';

export const daysInMonth=(month:string)=>new Date(Date.UTC(Number(month.slice(0,4)),Number(month.slice(5,7)),0)).getUTCDate();
const dayOf=(month:string,day:number)=>`${month}-${String(day).padStart(2,'0')}`;

// Días del mes que suman: dentro de [since, until) y hasta hoy inclusive.
export function countedDays(month:string,since:string,until:string,today:string):string[] {
  const days:string[]=[];
  for(let day=1,total=daysInMonth(month);day<=total;day++){const date=dayOf(month,day);if(date>=since&&date<until&&date<=today)days.push(date);}
  return days;
}

export type SpreadEntry=ManualAdEntry&{days:number;totalDays:number;raw:number;spend:number;missingDays:number;converted:boolean};
export type ManualAds={spend:number;daily:Array<{date:string;spend:number}>;entries:SpreadEntry[];missingDays:number;converted:boolean};

// Reparte cada monto entre los días del mes y lo pasa a la moneda de la tienda. raw: lo que suma en la moneda
// del monto; spend: en la moneda de la tienda. Un día sin cotización no se suma y queda en missingDays.
export function spreadManualAds(input:{entries:ManualAdEntry[];since:string;until:string;today:string;storeCurrency:string;points:RatePoint[];kind:UsdRateKind}):ManualAds {
  const store=String(input.storeCurrency||'ARS').toUpperCase();
  const days=new Map<string,number>(),missing=new Set<string>();
  const out:ManualAds={spend:0,daily:[],entries:[],missingDays:0,converted:false};
  for(const entry of input.entries){
    const dates=countedDays(entry.month,input.since,input.until,input.today),total=daysInMonth(entry.month),perDay=entry.amount/total;
    const raw=dates.length===total?entry.amount:entry.amount*dates.length/total;
    const foreign=entry.currency.toUpperCase()!==store;
    let spend=raw,missingDays=0;
    if(foreign){
      const converted=convertDaily(dates.map(date=>({date,spend:perDay})),entry.currency,store,input.points,input.kind);
      spend=converted.spend;missingDays=converted.missingDays.length;
      for(const day of converted.missingDays)missing.add(day);
      for(const row of converted.daily)days.set(row.date,(days.get(row.date)||0)+row.spend);
      out.converted||=spend>0;
    } else for(const date of dates)days.set(date,(days.get(date)||0)+perDay);
    out.spend+=spend;
    out.entries.push({...entry,days:dates.length,totalDays:total,raw,spend,missingDays,converted:foreign});
  }
  out.daily=[...days].sort(([a],[b])=>a.localeCompare(b)).map(([date,spend])=>({date,spend}));
  out.missingDays=missing.size;
  return out;
}

// Lo que suma cada mes hasta hoy, en la moneda de la tienda (para el aviso de meses sin publicidad).
export function manualMonthTotals(input:{entries:ManualAdEntry[];today:string;storeCurrency:string;points:RatePoint[];kind:UsdRateKind}) {
  const totals=new Map<string,number>();
  for(const entry of spreadManualAds({...input,since:'0000-01-01',until:'9999-12-31'}).entries)totals.set(entry.month,(totals.get(entry.month)||0)+entry.spend);
  return totals;
}

// Para no contar dos veces: lo que ya trae una cuenta conectada del mismo canal en ese mes (moneda de la tienda).
export type ConnectedMonthSpend=Record<string,Partial<Record<Exclude<ManualAdChannel,'otra'>,number>>>;
export function manualOverlap(entry:Pick<ManualAdEntry,'month'|'channel'>,connected:ConnectedMonthSpend):number {
  if(entry.channel==='otra')return 0;
  return Math.max(0,Number(connected[entry.month]?.[entry.channel]||0));
}

// Monto escrito a la manera argentina: "1.500.000", "1500000,50", "$ 2.300" o "450.5" (punto decimal), con
// las mismas reglas que los costos (parseCost): lo que no se puede leer sin adivinar da null y se pide
// revisar el número. Además, una coma seguida de justo 3 cifras ("1,500" o "US$ 1,500") puede ser mil
// quinientos escrito a la manera de Estados Unidos: tampoco se adivina (si no, se cargaría 1000 veces menos).
export function parseAmountInput(text:string):number|null {
  const clean=String(text||'').replace(/US/gi,'').replace(/[$\s\u00a0]/g,'');
  if(!clean||/^\d{1,3}(,\d{3})+$/.test(clean))return null;
  const value=parseCost(clean);
  return Number.isFinite(value)&&value>0&&value<=MAX_MANUAL_AD_AMOUNT?Math.round(value*100)/100:null;
}

// Meses que se pueden cargar: desde 2015 hasta el mes en curso (no se carga publicidad del futuro).
export const validManualMonth=(month:string,today:string)=>/^\d{4}-(0[1-9]|1[0-2])$/.test(month)&&month>=FIRST_MANUAL_AD_MONTH&&month<=today.slice(0,7);
