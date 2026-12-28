import { incomeStatement, monthRange, previousMonth, roundStatement, type StatementLine, type StatementMetrics } from './income-statement';
import { roundInto } from './rounding';

// Informes: qué días entran en cada informe, contra qué se compara, qué dejó cada canal y qué conviene avisar antes
// de mandarlo. Cálculos puros: los usan la pantalla, el PDF y el Excel.

export type ReportKind='week'|'month'|'quarter'|'year'|'custom';
export type DayRange={start:string;end:string};
export type ReportLanguage='es'|'en'|'pt';

const DAY=86400000;
const pad=(value:number)=>String(value).padStart(2,'0');
const time=(day:string)=>Date.parse(`${day}T00:00:00Z`);
const iso=(value:number)=>new Date(value).toISOString().slice(0,10);
export const addDays=(day:string,days:number)=>iso(time(day)+days*DAY);
export const rangeDays=(range:DayRange)=>Math.round((time(range.end)-time(range.start))/DAY)+1;
const monthEnd=(month:string)=>monthRange(month,'9999-12-31').end;
const shiftMonth=(month:string,by:number)=>{const [year,index]=month.split('-').map(Number);return new Date(Date.UTC(year,index-1+by,1)).toISOString().slice(0,7);};
const monday=(day:string)=>addDays(day,-((new Date(time(day)).getUTCDay()+6)%7));

// Cada período se nombra por su primer día o mes: semana «2026-12-21», mes «2026-12», trimestre «2026-10», año «2026».
export function currentKey(kind:Exclude<ReportKind,'custom'>,today:string) {
  const month=today.slice(0,7);
  if(kind==='week')return monday(today);
  if(kind==='month')return month;
  if(kind==='year')return today.slice(0,4);
  return `${today.slice(0,4)}-${pad(Math.floor((Number(month.slice(5))-1)/3)*3+1)}`;
}
export function fullRange(kind:Exclude<ReportKind,'custom'>,key:string):DayRange {
  if(kind==='week')return {start:key,end:addDays(key,6)};
  if(kind==='year')return {start:`${key}-01-01`,end:`${key}-12-31`};
  return {start:`${key}-01`,end:monthEnd(kind==='month'?key:shiftMonth(key,2))};
}
function before(kind:Exclude<ReportKind,'custom'>,key:string) {
  if(kind==='week')return addDays(key,-7);
  if(kind==='year')return String(Number(key)-1);
  return kind==='month'?previousMonth(key):shiftMonth(key,-3);
}

// Períodos para elegir, del más nuevo al más viejo: desde la primera venta y solo los que el plan deja ver enteros.
const LIMIT={week:26,month:36,quarter:12,year:5};
export function periodChoices(kind:Exclude<ReportKind,'custom'>,today:string,firstMonth:string|null,visibleFrom:string|null):string[] {
  const out:string[]=[];
  const limit=firstMonth?LIMIT[kind]:{week:12,month:12,quarter:4,year:1}[kind];
  for(let key=currentKey(kind,today);out.length<limit;key=before(kind,key)) {
    const range=fullRange(kind,key);
    if(out.length&&((firstMonth&&range.end<`${firstMonth}-01`)||(visibleFrom&&range.start<visibleFrom)))break;
    out.push(key);
  }
  return out;
}

// Días del informe y del período contra el que se compara. Si todavía está en curso, se compara con los mismos días
// del anterior: un mes a medias contra uno entero siempre da mal.
export type ReportPeriod={range:DayRange;previous:DayRange;partial:boolean};
export function reportPeriod(kind:ReportKind,key:string,today:string,custom?:DayRange):ReportPeriod {
  if(kind==='custom') {
    const range={start:custom!.start,end:custom!.end>today?today:custom!.end},days=rangeDays(range);
    return {range,previous:{start:addDays(range.start,-days),end:addDays(range.start,-1)},partial:false};
  }
  const full=fullRange(kind,key),old=fullRange(kind,before(kind,key));
  if(full.end<today||full.end===today)return {range:full,previous:old,partial:false};
  const range={start:full.start,end:today};
  if(kind==='year'){const day=`${Number(key)-1}${today.slice(4)}`;return {range,previous:{start:old.start,end:day.endsWith('02-29')?day.replace('02-29','02-28'):day},partial:true};}
  const same=addDays(old.start,rangeDays(range)-1);
  return {range,previous:{start:old.start,end:same>old.end?old.end:same},partial:true};
}

// «Noviembre de 2026», «Octubre – diciembre de 2026», «21 – 27 de dic de 2026», «2026»: ya en el idioma del panel.
const LOCALES={es:'es-AR',en:'en-US',pt:'pt-BR'} as const;
export function periodLabel(kind:ReportKind,range:DayRange,language:ReportLanguage='es') {
  if(kind==='year')return range.start.slice(0,4);
  const at=(day:string)=>new Date(`${day}T12:00:00Z`),locale=LOCALES[language];
  const options:Intl.DateTimeFormatOptions=kind==='month'||kind==='quarter'?{month:'long',year:'numeric',timeZone:'UTC'}:{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'};
  const format=new Intl.DateTimeFormat(locale,options);
  const text=kind==='month'||range.start===range.end?format.format(at(range.start)):format.formatRange(at(range.start),at(kind==='quarter'?`${shiftMonth(range.start.slice(0,7),2)}-01`:range.end));
  return text.charAt(0).toUpperCase()+text.slice(1);
}
export const reportTitle=(kind:ReportKind)=>({week:'Informe semanal',month:'Informe mensual',quarter:'Informe trimestral',year:'Informe anual',custom:'Informe'})[kind];

// El período anterior sirve para comparar si está completo: ni de antes de la primera venta ni cortado por el plan.
export const canCompare=(previous:DayRange,firstMonth:string|null,visibleFrom:string|null)=>!(firstMonth&&previous.start<`${firstMonth}-01`)&&!(visibleFrom&&previous.start<visibleFrom);
// Meses («AAAA-MM») que toca un período.
export const monthsIn=(range:DayRange,months:string[])=>months.filter(month=>month>=range.start.slice(0,7)&&month<=range.end.slice(0,7)).sort();

// ——— Canales ———
export type ReportChannel={provider:string;label:string;orders:number;revenue:number;productCost?:number;shipping?:number;commissions?:number;taxes?:number;additional?:number;refundLoss?:number;completeOrders?:number};
export type ChannelResult={provider:string;label:string;orders:number;revenue:number;costs:number;left:number};
const channelCosts=(row:ReportChannel)=>(row.productCost||0)+(row.shipping||0)+(row.commissions||0)+(row.taxes||0)+(row.additional||0)+(row.refundLoss||0);

// Lo que dejó cada canal antes de publicidad y gastos fijos. Sumados dan justo el «Margen antes de publicidad» del
// Estado de resultados; restando publicidad y gastos fijos queda la ganancia. Las ventas sin costos cargados (otros
// canales) no entran en ninguna de las dos cuentas.
export function channelResults(channels:ReportChannel[],beforeAds:number,unit=1):ChannelResult[] {
  const rows=channels.filter(row=>row.provider!=='external'&&(row.orders>0||(row.refundLoss||0)>0)).sort((a,b)=>b.revenue-a.revenue);
  const lefts=rows.map(row=>row.revenue-channelCosts(row));
  const shown=Math.abs(lefts.reduce((sum,value)=>sum+value,0)-beforeAds)<unit*(rows.length+1)?roundInto(lefts,beforeAds,unit):lefts.map(value=>Math.round(value/unit)*unit);
  return rows.map((row,index)=>{const revenue=Math.round(row.revenue/unit)*unit;return {provider:row.provider,label:row.label,orders:row.orders,revenue,costs:revenue-shown[index],left:shown[index]};});
}
// Los mismos renglones del Estado de resultados, para todo el negocio o para un solo canal (sin publicidad ni gastos
// fijos, que son del negocio entero).
export function reportMetrics(metrics:StatementMetrics,channels:ReportChannel[],channel:string):StatementMetrics {
  if(channel==='combined')return metrics;
  const row=channels.find(item=>item.provider===channel),left=row?row.revenue-channelCosts(row):0;
  return {revenue:row?.revenue||0,refundLoss:row?.refundLoss||0,productCost:row?.productCost||0,shipping:row?.shipping||0,commissions:row?.commissions||0,taxes:row?.taxes||0,additional:row?.additional||0,profitBeforeAds:left,totalAdSpend:0,fixedCosts:0,profit:left,orders:row?.orders||0};
}
export const reportLines=(metrics:StatementMetrics,unit=1):StatementLine[]=>roundStatement(incomeStatement(metrics),unit);
export const lineAmount=(lines:StatementLine[],key:string)=>lines.find(line=>line.key===key)?.amount||0;

// ——— Comparación ———
// percent: cuánto cambió (null si antes era cero o negativo: un porcentaje no diría nada).
export type Change={now:number;before:number;difference:number;percent:number|null};
export const changeOf=(now:number,before:number):Change=>({now,before,difference:now-before,percent:before>0?(now-before)/before:null});

// ——— Avisos ———
export type ReportNote={id:'taxes'|'ads'|'adsBefore'|'costs'|'refunds'|'external'|'plan'|'partial';text:string;fix:boolean};
export type NotesInput={partial:string|null;taxPending:boolean;adMonths:string|null;adMonthsBefore:string|null;incomplete:number;refundsPending:number;externalRevenue:string|null;planFrom:string|null};
// Lo que tiene que saber quien lo reciba. fix: se puede completar en Rentia.
export function reportNotes(input:NotesInput):ReportNote[] {
  const notes:ReportNote[]=[];
  if(input.taxPending)notes.push({id:'taxes',text:'Los impuestos todavía no están confirmados: la ganancia puede ser menor.',fix:true});
  if(input.adMonths)notes.push({id:'ads',text:`No figura publicidad en ${input.adMonths}. Si hiciste, la ganancia es menor.`,fix:true});
  // Sin la publicidad del período anterior, la comparación siempre da peor.
  if(input.adMonthsBefore)notes.push({id:'adsBefore',text:`En el período anterior no figura publicidad en ${input.adMonthsBefore}: la comparación puede engañar.`,fix:true});
  if(input.incomplete>0)notes.push({id:'costs',text:input.incomplete===1?'A 1 venta le falta algún costo.':`A ${input.incomplete.toLocaleString('es-AR')} ventas les falta algún costo.`,fix:true});
  if(input.refundsPending>0)notes.push({id:'refunds',text:input.refundsPending===1?'Hay 1 reembolso sin cerrar: falta decir qué pasó con el producto.':`Hay ${input.refundsPending.toLocaleString('es-AR')} reembolsos sin cerrar: falta decir qué pasó con los productos.`,fix:true});
  if(input.externalRevenue)notes.push({id:'external',text:`Hay ${input.externalRevenue} de otros canales sin costos cargados: no están incluidos.`,fix:false});
  if(input.planFrom)notes.push({id:'plan',text:`Tu plan muestra datos desde el ${input.planFrom}: lo anterior no está incluido.`,fix:false});
  if(input.partial)notes.push({id:'partial',text:`Va hasta el ${input.partial}: el período todavía no terminó.`,fix:false});
  return notes;
}
