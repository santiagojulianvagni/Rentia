// Ayudas de los gráficos chicos del panel (Resumen semanal, Informes, Carritos y los de abajo del
// Dashboard): todos los días del período aunque no haya pasado nada, promedio por día, montos
// cortos en el eje y la explicación de un día con pérdida.

const DAY=24*60*60*1000;
const MAX_DAYS=3660;
const isoDay=(time:number)=>new Date(time).toISOString().slice(0,10);
const dayTime=(day:string)=>Date.parse(`${day}T00:00:00Z`);

export type ChartPeriod={start:string;end:string};
export type ChartUnit='día'|'semana'|'mes';

// Primer y último día (en hora argentina) de la ventana que arma analyticsWindow: periodEnd es el
// comienzo del día siguiente al último, así que el último día es el anterior.
export function windowPeriod(window:{sinceDate:string;periodEnd:string}):ChartPeriod {
  return {start:window.sinceDate,end:isoDay(dayTime(window.periodEnd.slice(0,10))-DAY)};
}

// Agrega en cero los días del período que no tienen datos, para que el gráfico no junte días
// separados como si fueran seguidos. Sin período (o con uno inválido) deja las filas como están.
export function fillDays<T extends {date:string}>(rows:T[],period:ChartPeriod|null|undefined,empty:(date:string)=>T):T[] {
  const sorted=[...rows].sort((a,b)=>a.date.localeCompare(b.date));
  if(!period)return sorted;
  const start=dayTime(period.start),end=dayTime(period.end);
  if(!Number.isFinite(start)||!Number.isFinite(end)||end<start||(end-start)/DAY+1>MAX_DAYS)return sorted;
  const byDate=new Map(sorted.map(row=>[row.date,row]));
  const filled:T[]=[];
  for(let time=start;time<=end;time+=DAY){const date=isoDay(time);filled.push(byDate.get(date)||empty(date));byDate.delete(date);}
  // Si llegara alguna fila fuera del período, no se pierde.
  return [...filled,...byDate.values()].sort((a,b)=>a.date.localeCompare(b.date));
}

export const emptyTimelinePoint=(date:string)=>({date,orders:0,storeRevenue:0,externalRevenue:0,profit:0,adSpend:0,operatingCosts:0});

export const seriesTotal=(values:number[])=>values.reduce((sum,value)=>sum+(Number.isFinite(value)?value:0),0);
// Promedio por punto del gráfico (con los días sin datos en cero, es el promedio por día del período).
export const seriesAverage=(values:number[])=>values.length?seriesTotal(values)/values.length:0;

// Agrupa días por semana (de lunes a domingo) o por mes: devuelve el primer día del grupo.
export function bucketStart(date:string,unit:ChartUnit) {
  if(unit==='mes')return `${date.slice(0,7)}-01`;
  if(unit==='semana'){const time=dayTime(date);return isoDay(time-((new Date(time).getUTCDay()+6)%7)*DAY);}
  return date;
}
// Suma los días de cada semana o mes en una sola fila (con la fecha del primer día del grupo).
export function groupDays<T extends {date:string}>(rows:T[],unit:ChartUnit,add:(total:T,row:T)=>T):T[] {
  const groups=new Map<string,T>();
  for(const row of [...rows].sort((a,b)=>a.date.localeCompare(b.date))){const key=bucketStart(row.date,unit),current=groups.get(key);groups.set(key,current?add(current,row):{...row,date:key});}
  return [...groups.values()];
}
// Igual que los otros gráficos del panel: por día hasta un mes, por semana hasta medio año, después por mes.
export const unitForDays=(days:number):ChartUnit=>days>=180?'mes':days>31?'semana':'día';

const LOCALES={es:'es-AR',pt:'pt-BR',en:'en-US'} as const;
// Monto corto para el eje ($ 240 mil, $ 1,5 M) a partir del formato de moneda del panel, así
// respeta la moneda y la conversión elegidas. Debajo de mil queda el monto completo.
export function compactMoney(value:number,money:(value:number)=>string,language:'es'|'pt'|'en'='es') {
  const text=money(value);
  const match=/\d[\d.,]*/.exec(text);
  if(!match)return text;
  const decimals=/[.,](\d{1,2})$/.exec(match[0]);
  const whole=(decimals?match[0].slice(0,-decimals[0].length):match[0]).replace(/\D/g,'');
  const amount=Number(`${whole||'0'}${decimals?`.${decimals[1]}`:''}`);
  if(!Number.isFinite(amount)||amount<1000)return text;
  const locale=LOCALES[language]||LOCALES.es;
  const millions=amount>=999500;
  const scaled=millions?(amount/1e6).toLocaleString(locale,{maximumFractionDigits:1}):Math.round(amount/1000).toLocaleString(locale);
  const suffix=millions?' M':language==='en'?'k':' mil';
  return `${text.slice(0,match.index)}${scaled}${suffix}${text.slice(match.index+match[0].length)}`;
}

const UNIT_WORDS:Record<ChartUnit,{this:string;of:string}>={
  'día':{this:'Este día',of:'del día'},
  semana:{this:'Esta semana',of:'de la semana'},
  mes:{this:'Este mes',of:'del mes'},
};
// Explicación de una barra o punto: por qué dio pérdida, con la regla de la ganancia del panel
// (ventas − costos − publicidad descontada − gastos fijos del día).
export function profitNote(point:{revenue:number;profit:number;adsDeducted?:number;fixedCosts?:number},unit:ChartUnit='día'):string|null {
  const words=UNIT_WORDS[unit];
  const revenue=Number(point.revenue)||0,profit=Number(point.profit)||0,ads=Number(point.adsDeducted)||0,fixed=Number(point.fixedCosts)||0;
  if(profit<0) {
    if(revenue>0) {
      // Sin la publicidad no habría pérdida: la publicidad costó más de lo que dejaron las ventas.
      if(ads>0&&profit+ads>=0)return `Las ventas no alcanzaron a cubrir la publicidad ${words.of}.`;
      if(ads>0)return `Las ventas no alcanzaron a cubrir la publicidad y los costos ${words.of}.`;
      return `Las ventas no alcanzaron a cubrir los costos ${words.of}.`;
    }
    if(ads>0)return 'No hubo ventas, pero la publicidad siguió corriendo.';
    if(fixed>0)return `No hubo ventas y quedaron los gastos fijos ${words.of} sin cubrir.`;
    return 'No hubo ventas y quedaron costos sin cubrir.';
  }
  if(profit>0)return `${words.this} dejó ganancia.`;
  return null;
}

// Hoy todavía no terminó: el día (o la semana o el mes que lo incluye) ya carga los gastos fijos de
// todo el día, pero las ventas siguen entrando. Por eso ese punto se marca "en curso" y no se pinta
// como pérdida (los montos no cambian: siguen cerrando con las tarjetas).
export const argentinaToday=(now=Date.now())=>isoDay(now-3*60*60*1000);
const isIsoDay=(value:unknown):value is string=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value);
// Último punto del gráfico si contiene a hoy; la unidad sale de la distancia entre los dos últimos puntos
// (1 día, 7 días o un mes). Los puntos traen su fecha en key (Informes) o en date.
export function ongoingPoint(points:ReadonlyArray<object>,today:string):{index:number;unit:ChartUnit}|null {
  const keyOf=(point:object|undefined)=>{const row=point as {key?:unknown;date?:unknown}|undefined;return isIsoDay(row?.key)?row!.key as string:isIsoDay(row?.date)?row!.date as string:null;};
  const index=points.length-1,last=keyOf(points[index]);
  if(!last||!isIsoDay(today)||last>today)return null;
  const before=keyOf(points[index-1]),gap=before?Math.round((dayTime(last)-dayTime(before))/DAY):1;
  const unit:ChartUnit=gap<=1?'día':gap<=7?'semana':'mes';
  const inside=unit==='día'?last===today:unit==='semana'?(dayTime(today)-dayTime(last))/DAY<7:last.slice(0,7)===today.slice(0,7);
  return inside?{index,unit}:null;
}
export const ONGOING_LABEL:Record<ChartUnit,string>={'día':'Hoy, en curso',semana:'Semana en curso',mes:'Mes en curso'};
export const ONGOING_NOTE='Todavía en curso: los gastos fijos de hoy ya se cuentan completos y las ventas de hoy siguen entrando.';
