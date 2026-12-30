import {billingCategory,type BillingCategory} from './meli-billing-data';

// Cargos de Mercado Libre: cuánto se queda de cada venta, mes por mes, y qué trae la factura. Solo cuentas: los datos
// salen de server/meli-charges-view.ts.
export type MonthSales={month:string;orders:number;revenue:number;commissions:number;shipping:number;missing:number};
// ads null: no se sabe cuánto se gastó en Product Ads ese mes.
export type MonthCharges=MonthSales&{ads:number|null;total:number;rate:number|null};
export type Span={orders:number;revenue:number;commissions:number;shipping:number;ads:number|null;total:number;missing:number;rate:number|null};
export type Trend={diff:number;before:number;cause:'commissions'|'shipping'|'ads'|null};
export type Keeps={scope:'recent'|'year';now:Span;trend:Trend|null;few:boolean};

/** Con menos ventas que estas, un promedio se mueve mucho con cada una. */
export const FEW_SALES=10;
const ENOUGH=5;
const cents=(value:number)=>Math.round(value*100)/100;

export function lastMonths(today:string,count:number) {
  const [year,month]=today.split('-').map(Number);
  return Array.from({length:count},(_,index)=>new Date(Date.UTC(year,month-1-index,1)).toISOString().slice(0,7));
}

/** Gasto de Product Ads por mes. Un mes sin gasto y sin todos sus días leídos no se sabe: null. */
export function adsByMonth(months:string[],daily:Array<{date:string;spend:number}>,covered:Array<{from:string;to:string}>,yesterday:string):Map<string,number|null> {
  const next=(date:string)=>new Date(Date.parse(`${date}T00:00:00Z`)+86400000).toISOString().slice(0,10),sorted=[...covered].sort((a,b)=>a.from.localeCompare(b.from));
  return new Map(months.map(month=>{
    const spend=cents(daily.filter(row=>row.date.startsWith(month)).reduce((sum,row)=>sum+row.spend,0));
    if(spend>0)return [month,spend];
    const [year,number]=month.split('-').map(Number),end=new Date(Date.UTC(year,number,0)).toISOString().slice(0,10),last=end<yesterday?end:yesterday;
    let pending=`${month}-01`;
    for(const range of sorted)if(range.from<=pending&&range.to>=pending)pending=next(range.to);
    return [month,pending>last?0:null];
  }));
}

export function monthCharges(rows:MonthSales[],ads:Map<string,number|null>,months:string[]):MonthCharges[] {
  const known=new Map(rows.map(row=>[row.month,row]));
  return months.flatMap(month=>{
    const row=known.get(month)||{month,orders:0,revenue:0,commissions:0,shipping:0,missing:0},spend=ads.has(month)?ads.get(month)!:null;
    if(!row.orders&&!spend)return [];
    const total=cents(row.commissions+row.shipping+(spend||0));
    return [{...row,ads:spend,total,rate:row.revenue>0?total/row.revenue*100:null}];
  });
}

function spanOf(rows:MonthCharges[]):Span {
  const sum=(key:'orders'|'revenue'|'commissions'|'shipping'|'missing')=>rows.reduce((total,row)=>total+row[key],0),revenue=sum('revenue');
  const known=rows.filter(row=>row.ads!==null),ads=known.length||!rows.length?cents(known.reduce((total,row)=>total+(row.ads||0),0)):null;
  const commissions=cents(sum('commissions')),shipping=cents(sum('shipping')),total=cents(commissions+shipping+(ads||0));
  return {orders:sum('orders'),revenue:cents(revenue),commissions,shipping,ads,total,missing:sum('missing'),rate:revenue>0?total/revenue*100:null};
}

/** De cada $ 100 vendidos, cuánto se queda Mercado Libre: los últimos 3 meses contra los 3 anteriores. */
export function keeps(rows:MonthCharges[],today:string):Keeps|null {
  const months=lastMonths(today,6),recentRows=rows.filter(row=>months.slice(0,3).includes(row.month)),beforeRows=rows.filter(row=>months.slice(3).includes(row.month));
  const recent=spanOf(recentRows),scope=recent.orders?'recent' as const:'year' as const,now=recent.orders?recent:spanOf(rows);
  if(!now.orders||now.rate===null)return null;
  const before=spanOf(beforeRows);let trend:Trend|null=null;
  if(scope==='recent'&&recent.orders>=ENOUGH&&before.orders>=ENOUGH&&before.revenue>0) {
    // Si de algún mes no se sabe la publicidad, se compara sin ella: si no, parecería que subió.
    const withAds=[...recentRows,...beforeRows].every(row=>row.ads!==null),per=(span:Span,key:'commissions'|'shipping'|'ads')=>(span[key]||0)/span.revenue*100;
    const keys=withAds?['commissions','shipping','ads'] as const:['commissions','shipping'] as const;
    const changes=keys.map(key=>({key,diff:per(recent,key)-per(before,key)})),diff=changes.reduce((sum,row)=>sum+row.diff,0);
    const main=changes.filter(row=>row.diff*diff>0).sort((a,b)=>Math.abs(b.diff)-Math.abs(a.diff))[0];
    trend={diff,before:keys.reduce((sum,key)=>sum+per(before,key),0),cause:Math.abs(diff)>=.5?main?.key||null:null};
  }
  return {scope,now,trend,few:now.orders<FEW_SALES};
}

// Los cargos de la factura, juntos por tipo y con su devolución al lado.
export type ChargeLine={name:string;amount:number;direction:'charge'|'credit'|'unknown';original?:string|null};
export type ChargeGroup={category:BillingCategory;label:string;charged:number;returned:number;concepts:Array<{name:string;charged:number;returned:number}>};
export const CHARGE_GROUPS:Record<BillingCategory,string>={sales:'Comisiones por venta',financing:'Cuotas',shipping:'Envíos',logistics:'Depósito de Full',advertising:'Publicidad',payments:'Comisión de Mercado Pago',taxes:'Impuestos',other:'Otros cargos'};
const ORDER=Object.keys(CHARGE_GROUPS) as BillingCategory[];
/** «Bonificación por cargo por venta» es la devolución de «Cargo por venta»: va en el mismo renglón. */
export function chargeName(line:ChargeLine) {
  if(line.direction!=='credit')return line.name;
  if(line.original)return line.original;
  const clean=line.name.replace(/^(anulaci[oó]n|bonificaci[oó]n|devoluci[oó]n|reintegro|cancelaci[oó]n)( parcial| total)?( por| del| de la| de los| de las| de)?\s+/i,'');
  return clean.charAt(0).toUpperCase()+clean.slice(1);
}
export function groupCharges(lines:ChargeLine[]):ChargeGroup[] {
  const groups=new Map<BillingCategory,Map<string,{name:string;charged:number;returned:number}>>();
  for(const line of lines) {
    const name=chargeName(line),category=billingCategory(name),concepts=groups.get(category)||new Map<string,{name:string;charged:number;returned:number}>(),key=name.toLowerCase(),concept=concepts.get(key)||{name,charged:0,returned:0};
    if(line.direction==='credit')concept.returned+=line.amount;else concept.charged+=line.amount;
    concepts.set(key,concept);groups.set(category,concepts);
  }
  return ORDER.flatMap(category=>{
    const concepts=[...groups.get(category)?.values()||[]].sort((a,b)=>b.charged-b.returned-(a.charged-a.returned)||a.name.localeCompare(b.name));
    return concepts.length?[{category,label:CHARGE_GROUPS[category],charged:concepts.reduce((sum,row)=>sum+row.charged,0),returned:concepts.reduce((sum,row)=>sum+row.returned,0),concepts}]:[];
  });
}

/** Cargos sin una venta de Mercado Libre. Rentia resta sola la publicidad, si pudo leer lo que gastaste, y la comisión de
 * Mercado Pago en cada venta de la tienda: cargarla como gasto la restaría dos veces. */
export type LooseCharge={label:string;category:BillingCategory;amount:number;deducted:boolean};
export function looseCharges(lines:ChargeLine[],adsRead:boolean):LooseCharge[] {
  return groupCharges(lines).filter(group=>group.category!=='taxes'&&group.charged-group.returned>0).map(group=>({label:group.label,category:group.category,amount:group.charged-group.returned,deducted:group.category==='payments'||group.category==='advertising'&&adsRead}));
}

// Lo facturado por cada venta contra lo que Rentia restó en ella. diff positivo: te facturaron de más.
export type ControlRow={orderId:string;orderNumber:string|null;date:string;ours:number;billed:number;diff:number};
export type Control={orders:number;different:number;extra:number;rows:ControlRow[]};
/** Diferencias menores son redondeos. */
export const CONTROL_TOLERANCE=50;
