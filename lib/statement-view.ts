import { incomeStatement, lineShare, monthRange, previousMonth, recentMonths, type StatementLine, type StatementMetrics } from './income-statement';

// Estado de resultados: qué meses se muestran, contra qué se compara cada uno, qué cambió y el detalle
// de cada renglón. Cálculos puros: los usan la pantalla, el Excel, el PDF y la ruta /api/finance/statement.

// Parte de un renglón: quién cobró la comisión, en qué plataforma fue la publicidad, cada costo fijo.
// own: el nombre lo puso la tienda (no se traduce). estimated: cuánto de ese monto es una estimación.
export type DetailRow={label:string;amount:number;estimated?:number;own?:boolean};
export type StatementDetail=Partial<Record<string,DetailRow[]>>;

const pad=(value:number)=>String(value).padStart(2,'0');
const lastDay=(month:string)=>Number(monthRange(month,'9999-12-31').end.slice(8));

// Contra qué días se compara el mes elegido: un mes cerrado, con el anterior completo; el mes en curso, con los
// mismos días del anterior (until = último día que entra; null = todo el mes).
export function comparison(month:string,today:string):{month:string;until:string|null;sameDays:boolean} {
  const previous=previousMonth(month);
  if(month!==today.slice(0,7)||Number(today.slice(8))>=lastDay(month))return {month:previous,until:null,sameDays:false};
  const day=Math.min(Number(today.slice(8)),lastDay(previous));
  return {month:previous,until:day<lastDay(previous)?`${previous}-${pad(day)}`:null,sameDays:true};
}

// Un mes se muestra desde la primera venta y si el plan lo deja ver entero: el que queda cortado por el plan daría
// un resultado a medias. El mes en curso siempre se muestra.
const visibleMonth=(month:string,current:string,firstMonth:string|null,visibleFrom:string|null)=>month===current||((!firstMonth||month>=firstMonth)&&(!visibleFrom||`${month}-01`>=visibleFrom));

// Meses para elegir, del más nuevo al más viejo (hasta 36; 12 si todavía no se sabe cuál es el primero).
export function monthChoices(today:string,firstMonth:string|null,visibleFrom:string|null):string[] {
  const current=today.slice(0,7);
  return recentMonths(current,firstMonth?36:12).filter(month=>visibleMonth(month,current,firstMonth,visibleFrom));
}
// Por qué el mes anterior no sirve para comparar: es de antes de la primera venta o el plan lo muestra cortado.
export function noComparison(month:string,firstMonth:string|null,visibleFrom:string|null):'first'|'plan'|null {
  const previous=previousMonth(month);
  if(firstMonth&&previous<firstMonth)return 'first';
  return visibleFrom&&`${previous}-01`<visibleFrom?'plan':null;
}

// Vista de varios meses, del más viejo al más nuevo: «12» son los últimos 12 y «2026», ese año.
export function spanMonths(span:string,today:string,firstMonth:string|null,visibleFrom:string|null):string[] {
  const current=today.slice(0,7);
  const all=/^\d{4}$/.test(span)?Array.from({length:12},(_,index)=>`${span}-${pad(index+1)}`).filter(month=>month<=current):recentMonths(current).reverse();
  return all.filter(month=>visibleMonth(month,current,firstMonth,visibleFrom));
}
// Años para elegir: los que tienen algún mes para mostrar.
export const spanYears=(today:string,firstMonth:string|null,visibleFrom:string|null)=>[...new Set(monthChoices(today,firstMonth,visibleFrom).map(month=>month.slice(0,4)))];

// Total de varios meses ya redondeados: suma lo que se ve en cada columna, así cierra a mano.
export function sumStatements(months:StatementLine[][]):StatementLine[] {
  const order=incomeStatement({revenue:1,refundLoss:1,productCost:1,shipping:1,commissions:1,taxes:1,additional:1,profitBeforeAds:1,totalAdSpend:1,fixedCosts:1,profit:1});
  return order.flatMap(base=>{
    const found=months.flatMap(lines=>lines.filter(line=>line.key===base.key));
    return found.length?[{...base,amount:found.reduce((sum,line)=>sum+line.amount,0)+0}]:[];
  });
}

export type ChangeStory={revenue:number;profit:number;cost:null|{key:string;up:boolean;difference:number;before:number;now:number};keptNow:number|null;keptBefore:number|null};
// Qué cambió entre dos períodos: cuánto se movieron la venta y la ganancia, y el costo que más cambió. Sin ventas
// en alguno de los dos no hay nada para comparar.
export function explainChange(current:StatementLine[],previous:StatementLine[]):ChangeStory|null {
  const get=(lines:StatementLine[],key:string)=>lines.find(line=>line.key===key)?.amount||0;
  const revenueNow=get(current,'revenue'),revenueBefore=get(previous,'revenue');
  if(!(revenueNow>0)||!(revenueBefore>0))return null;
  const keys=[...new Set([...current,...previous].filter(line=>line.kind==='cost').map(line=>line.key))];
  const top=keys.map(key=>({key,now:Math.abs(get(current,key)),before:Math.abs(get(previous,key))})).sort((a,b)=>Math.abs(b.now-b.before)-Math.abs(a.now-a.before))[0];
  return {revenue:revenueNow-revenueBefore,profit:get(current,'net')-get(previous,'net'),cost:top&&top.now!==top.before?{...top,up:top.now>top.before,difference:Math.abs(top.now-top.before)}:null,
    keptNow:lineShare({amount:get(current,'net'),kind:'total'},revenueNow),keptBefore:lineShare({amount:get(previous,'net'),kind:'total'},revenueBefore)};
}

// Un mes sin ventas ni publicidad que da pérdida solo por los costos fijos.
export function onlyFixedCosts(lines:StatementLine[]) {
  const get=(key:string)=>lines.find(line=>line.key===key)?.amount||0;
  return get('revenue')===0&&get('ads')===0&&get('fixed')<0;
}

// Partes de un renglón redondeadas para que sumen justo el renglón: la diferencia va a la más grande.
export function fitDetail(rows:DetailRow[],total:number,unit=1):DetailRow[] {
  const round=(value:number)=>Math.round(value/unit)*unit;
  const out=rows.map(row=>({...row,amount:round(row.amount)}));
  const gap=Math.abs(total)-out.reduce((sum,row)=>sum+row.amount,0);
  // Más de lo que explica el redondeo no se reparte: se muestra como está.
  if(out.length&&gap&&Math.abs(gap)<=unit*(out.length+1)){const top=out.reduce((best,row)=>row.amount>best.amount?row:best);top.amount+=gap;}
  return out.filter(row=>row.amount!==0);
}

export type DetailChannel={label:string;orders:number;revenue:number;productCost?:number;shipping?:number;commissions?:number;taxes?:number;profitBeforeAds?:number|null};
type AdSpends={metaAdSpend?:number;googleAdSpendStore?:number;tiktokAdSpendStore?:number;meliAdSpend?:number;meliAdsComparable?:boolean;manualAdSpend?:number};
export type CommissionPart={label:string;amount:number;estimated:number};

// El detalle de cada renglón del mes. Los que tienen una sola parte igual se muestran (dicen cuál es), salvo las
// ventas, los productos y los envíos, que se abren por canal solo si hay más de uno.
export function statementDetail(metrics:StatementMetrics&AdSpends,channels:DetailChannel[],commissions:CommissionPart[],fixed:Array<{name:string;amount:number}>):StatementDetail {
  const rows=(items:DetailRow[])=>items.filter(row=>row.amount>.005).sort((a,b)=>b.amount-a.amount);
  const active=channels.filter(row=>row.orders>0);
  const byChannel=(pick:(row:DetailChannel)=>number|undefined)=>active.length>1?rows(active.map(row=>({label:row.label,amount:pick(row)||0}))):[];
  const charged=commissions.reduce((sum,row)=>sum+row.amount,0),rest=metrics.commissions-charged;
  return {
    revenue:byChannel(row=>row.revenue),productCost:byChannel(row=>row.productCost),shipping:byChannel(row=>row.shipping),
    commissions:rows([...commissions.map(row=>({label:row.label,amount:row.amount,estimated:row.estimated})),...(rest>.5?[{label:'Locales físicos y otras',amount:rest}]:[])]),
    ads:rows([
      {label:'Meta Ads',amount:metrics.metaAdSpend||0},{label:'Google Ads',amount:metrics.googleAdSpendStore||0},{label:'TikTok Ads',amount:metrics.tiktokAdSpendStore||0},
      {label:'Mercado Libre Product Ads',amount:metrics.meliAdsComparable?metrics.meliAdSpend||0:0},{label:'Publicidad cargada a mano',amount:metrics.manualAdSpend||0},
    ]),
    fixed:rows(fixed.map(row=>({label:row.name,amount:row.amount,own:true}))),
  };
}
