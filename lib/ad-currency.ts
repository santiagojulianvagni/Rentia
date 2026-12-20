// Publicidad en otra moneda: cada día se pasa a la moneda de la tienda con el dólar de ese mismo día
// (no con el de hoy). También el aviso de meses con ventas y publicidad en $ 0.

export type UsdRateKind='tarjeta'|'oficial'|'mep';
export const USD_RATE_KINDS:UsdRateKind[]=['tarjeta','oficial','mep'];
export const usdRateLabels:Record<UsdRateKind,string>={tarjeta:'Dólar tarjeta',oficial:'Dólar oficial',mep:'Dólar MEP'};
// Dólar tarjeta: el oficial más la percepción del 30 % que se cobra al pagar con tarjeta en el exterior.
export const CARD_SURCHARGE=0.3;
// Si un día no tiene cotización (fin de semana o feriado) se usa la del último día hábil, hasta 10 días antes.
export const MAX_RATE_GAP_DAYS=10;
export const asUsdRateKind=(value:unknown):UsdRateKind=>USD_RATE_KINDS.includes(value as UsdRateKind)?value as UsdRateKind:'tarjeta';
// Casa de ArgentinaDatos de la que sale cada dólar (el de tarjeta se arma con el oficial).
export const rateHouse=(kind:UsdRateKind)=>kind==='mep'?'bolsa':'oficial';

export type RatePoint={date:string;sell:number};

const dayNumber=(date:string)=>Math.round(Date.parse(`${date}T12:00:00Z`)/86400000);

// Cotización de un día en una lista ordenada por fecha: la de ese día o la anterior más cercana (hasta
// 10 días). Si no hay ninguna anterior (el día es más viejo que la lista), la siguiente más cercana.
export function rateOn(points:RatePoint[],date:string,maxGap=MAX_RATE_GAP_DAYS):number|null {
  if(!points.length)return null;
  let low=0,high=points.length-1,found=-1;
  while(low<=high){const mid=(low+high)>>1;if(points[mid].date<=date){found=mid;low=mid+1;}else high=mid-1;}
  const target=dayNumber(date);
  if(found>=0&&target-dayNumber(points[found].date)<=maxGap)return points[found].sell;
  if(found===-1&&dayNumber(points[0].date)-target<=maxGap)return points[0].sell;
  return null;
}

export function usdRateOn(points:RatePoint[],date:string,kind:UsdRateKind):number|null {
  const base=rateOn(points,date);
  return base===null?null:kind==='tarjeta'?base*(1+CARD_SURCHARGE):base;
}

// Cuánto vale 1 unidad de la moneda de la cuenta en la moneda de la tienda ese día. null: no se puede pasar.
export function conversionFactor(from:string,to:string,date:string,points:RatePoint[],kind:UsdRateKind):number|null {
  const source=String(from||'').toUpperCase(),target=String(to||'ARS').toUpperCase();
  if(source===target)return 1;
  if(!source)return null;
  if(!(source==='USD'&&target==='ARS')&&!(source==='ARS'&&target==='USD'))return null;
  const usd=usdRateOn(points,date,kind);
  if(!usd)return null;
  return source==='USD'?usd:1/usd;
}

export type DailyAdRow={date:string;spend:number;value?:number};
export type ConvertedDaily={daily:Array<{date:string;spend:number;value:number;rate:number}>;spend:number;value:number;rawSpend:number;rawValue:number;missingDays:string[]};

// Pasa el gasto (y el valor atribuido) de cada día a la moneda de la tienda. Los días sin cotización no
// se suman y quedan en missingDays, para avisar en vez de inventar un número.
export function convertDaily(rows:DailyAdRow[],from:string,to:string,points:RatePoint[],kind:UsdRateKind):ConvertedDaily {
  const out:ConvertedDaily={daily:[],spend:0,value:0,rawSpend:0,rawValue:0,missingDays:[]};
  for(const row of rows){
    const spend=Number(row.spend||0),value=Number(row.value||0);
    out.rawSpend+=spend;out.rawValue+=value;
    const factor=conversionFactor(from,to,row.date,points,kind);
    if(factor===null){if(spend>0||value>0)out.missingDays.push(row.date);continue;}
    out.daily.push({date:row.date,spend:spend*factor,value:value*factor,rate:factor});
    out.spend+=spend*factor;out.value+=value*factor;
  }
  return out;
}

// Las campañas se pasan con el dólar promedio del período de su cuenta, ponderado por lo que se gastó cada
// día: así la suma de las campañas da exactamente el total convertido.
export function periodFactors(converted:Pick<ConvertedDaily,'spend'|'value'|'rawSpend'|'rawValue'>,fallback:number|null) {
  const spend=converted.rawSpend>0?converted.spend/converted.rawSpend:fallback;
  const value=converted.rawValue>0?converted.value/converted.rawValue:spend;
  return {spend,value};
}

// Aviso del Estado de resultados: meses con ventas y publicidad en $ 0, cuando en otros meses la
// publicidad fue más del 10 % de lo vendido. Lo más probable es que falte una cuenta publicitaria.
export const AD_GAP_SHARE=0.1;
export type MonthAds={month:string;revenue:number;adSpend:number};
export function adSpendGaps(months:MonthAds[],reviewed:Iterable<string>=[],share=AD_GAP_SHARE) {
  const skip=new Set(reviewed);
  const reference=months.filter(row=>row.revenue>0&&row.adSpend/row.revenue>share).map(row=>({month:row.month,share:row.adSpend/row.revenue})).sort((a,b)=>b.month.localeCompare(a.month));
  const zero=months.filter(row=>row.revenue>0&&Math.abs(row.adSpend)<0.5);
  if(!reference.length)return {flagged:[] as string[],reviewed:[] as string[],reference};
  return {flagged:zero.filter(row=>!skip.has(row.month)).map(row=>row.month).sort(),reviewed:zero.filter(row=>skip.has(row.month)).map(row=>row.month).sort(),reference};
}

// Historial de ArgentinaDatos ([{casa,fecha,venta}]) desde una fecha: valores positivos, fechas reales, ordenados.
export function parseRateHistory(data:unknown,house:string,from:string,today:string):RatePoint[] {
  if(!Array.isArray(data))throw new Error('Invalid historical response');
  const points=new Map<string,number>();
  for(const row of data){
    if(row?.casa!==house||typeof row.fecha!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(row.fecha))continue;
    const sell=Number(row.venta),stamp=Date.parse(`${row.fecha}T12:00:00Z`);
    if(!Number.isFinite(sell)||sell<=0||!Number.isFinite(stamp)||new Date(stamp).toISOString().slice(0,10)!==row.fecha)continue;
    if(row.fecha>=from&&row.fecha<=today)points.set(row.fecha,sell);
  }
  return [...points].sort(([a],[b])=>a.localeCompare(b)).map(([date,sell])=>({date,sell}));
}
