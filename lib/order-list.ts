// Lista de Órdenes: qué ventas entran en cada filtro, en qué orden van, cuánta publicidad carga cada una y la cuenta
// de arriba para lo que se está viendo. Lo usan la pantalla, el servidor y el Excel: así dan siempre lo mismo.
import { orderCounting } from './sales-channels';
import type { ArrivalKey } from './sale-origin';

export const ORDER_VIEWS=['todas','cobradas','pierden','falta','pendientes','anuladas','devueltas'] as const;
export type OrderView=typeof ORDER_VIEWS[number];
export const ORDER_VIEW_LABELS:Record<OrderView,string>={todas:'Todas',cobradas:'Cobradas',pierden:'Perdieron plata',falta:'Les falta un dato',pendientes:'Sin cobrar',anuladas:'Anuladas',devueltas:'Devueltas'};
export const ORDER_SORTS=['recientes','antiguas','ganancia-mayor','ganancia-menor','venta-mayor','venta-menor'] as const;
export type OrderSort=typeof ORDER_SORTS[number];
export const ORDER_SORT_LABELS:Record<OrderSort,string>={recientes:'Más nuevas',antiguas:'Más viejas','ganancia-mayor':'Las que más dejaron','ganancia-menor':'Las que menos dejaron','venta-mayor':'Venta más alta','venta-menor':'Venta más baja'};
export const isView=(value:unknown):value is OrderView=>ORDER_VIEWS.includes(value as OrderView);
export const isSort=(value:unknown):value is OrderSort=>ORDER_SORTS.includes(value as OrderSort);

export type StateRow={provider:string;payment_status:string;status:string|null;total:number};
export type ViewCounts=Record<'todas'|'cobradas'|'pendientes'|'anuladas'|'devueltas',number>;
// Cuántas órdenes hay de cada tipo. Salen de una sola consulta agrupada por estado.
export function viewCounts(rows:StateRow[],channel=''):ViewCounts {
  const counts:ViewCounts={todas:0,cobradas:0,pendientes:0,anuladas:0,devueltas:0};
  for(const row of rows){
    if(channel&&row.provider!==channel)continue;
    const counting=orderCounting(row),value=Number(row.total||0);
    counts.todas+=value;
    counts[counting==='counted'?'cobradas':counting==='unpaid'?'pendientes':counting==='refund'?'devueltas':'anuladas']+=value;
  }
  return counts;
}

// Reparto de la publicidad. 'anuncio': lo que se gastó en cada plataforma va a las ventas que llegaron por sus anuncios
// (Mercado Ads, a las de Mercado Libre). Lo que no tiene una venta a quien cargarle se reparte entre todas, así el
// total siempre es lo que se gastó.
export type OrderSplit='igual'|'proporcional'|'anuncio';
export const isSplit=(value:unknown):value is OrderSplit=>value==='igual'||value==='proporcional'||value==='anuncio';
export const AD_BUCKETS=['meta','google','tiktok','mercadolibre'] as const;
export type AdBucket=typeof AD_BUCKETS[number];
export type AdSpendByChannel=Record<AdBucket,number>;
// orders y revenue: las ventas cobradas que cargan publicidad (todas menos las renovaciones de suscripción).
export type AdContext={mode:OrderSplit;total:number;orders:number;revenue:number;spend:AdSpendByChannel;arrivals:AdSpendByChannel};
type Shareable={provider:string;total:number;arrival?:{key:ArrivalKey}|null};
const ARRIVAL_BUCKETS:Partial<Record<ArrivalKey,AdBucket>>={meta_ads:'meta',google_ads:'google',tiktok_ads:'tiktok'};
export const adBucket=(order:Pick<Shareable,'provider'|'arrival'>):AdBucket|null=>order.provider==='mercadolibre'?'mercadolibre':order.arrival?ARRIVAL_BUCKETS[order.arrival.key]||null:null;
const direct=(ads:AdContext,bucket:AdBucket)=>ads.spend[bucket]>0&&ads.arrivals[bucket]>0?ads.spend[bucket]/ads.arrivals[bucket]:0;

export function adsForAll(ads:AdContext):number {
  const assigned=AD_BUCKETS.reduce((sum,bucket)=>sum+direct(ads,bucket)*ads.arrivals[bucket],0),rest=ads.total-assigned;
  return ads.orders>0&&rest>0.005?rest/ads.orders:0;
}
// Una renovación de suscripción no carga publicidad: ese cliente ya estaba ganado.
export const isRenewal=(order:Pick<Shareable,'arrival'>)=>order.arrival?.key==='renewal';
// Publicidad que carga una venta cobrada. null: no hay con qué repartir.
export function adShare(ads:AdContext,order:Shareable):number|null {
  if(!(ads.total>0)||isRenewal(order))return 0;
  if(ads.mode==='proporcional')return ads.revenue>0?Number(order.total||0)*ads.total/ads.revenue:null;
  if(!(ads.orders>0))return null;
  if(ads.mode==='igual')return ads.total/ads.orders;
  const bucket=adBucket(order);
  return (bucket?direct(ads,bucket):0)+adsForAll(ads);
}
// La opción por anuncio aparece solo si alguna venta de la tienda llegó por un anuncio en el que se gastó.
export const canSplitByAd=(ads:Pick<AdContext,'spend'|'arrivals'>)=>(['meta','google','tiktok'] as const).some(bucket=>ads.spend[bucket]>0&&ads.arrivals[bucket]>0);

export type ListOrder={provider:string;payment_status:string;status?:string|null;total:number;profit:number;source_created_at:string;refund_loss?:number|null;commission_source:string;missing_product_costs?:unknown;post_sale?:{claims:{status:string}[]}|null;arrival?:{key:ArrivalKey}|null};
// Le falta el costo de un producto o la comisión, tiene un reclamo abierto o es una devolución sin cerrar.
export function missesData(order:ListOrder):boolean {
  const counting=orderCounting(order);
  if(counting==='refund')return (order.refund_loss??null)===null;
  if(counting!=='counted')return false;
  return Number(order.missing_product_costs||0)>0||order.commission_source==='Sin costo de pago informado'||order.commission_source==='Mercado Libre · cargo pendiente'||Boolean(order.post_sale?.claims.some(claim=>claim.status==='opened'));
}
export function finalProfit(order:ListOrder,ads:AdContext):number {
  const counting=orderCounting(order);
  return counting==='counted'?order.profit-(adShare(ads,order)||0):counting==='refund'?-(order.refund_loss??0):0;
}
export function inView(order:ListOrder,view:OrderView,ads:AdContext):boolean {
  if(view==='todas')return true;
  if(view==='falta')return missesData(order);
  if(view==='pierden')return finalProfit(order,ads)<-0.5;
  const counting=orderCounting(order);
  return counting===({cobradas:'counted',pendientes:'unpaid',anuladas:'not-concreted',devueltas:'refund'} as const)[view];
}

type Sortable=ListOrder&{cursor_id?:unknown};
export function sortOrders<T extends Sortable>(orders:T[],sort:OrderSort,ads:AdContext):T[] {
  const newest=(a:T,b:T)=>b.source_created_at.localeCompare(a.source_created_at)||Number(b.cursor_id||0)-Number(a.cursor_id||0);
  if(sort==='recientes')return [...orders].sort(newest);
  if(sort==='antiguas')return [...orders].sort((a,b)=>newest(b,a));
  const up=sort.endsWith('menor')?1:-1;
  if(sort.startsWith('venta'))return [...orders].sort((a,b)=>up*(Number(a.total)-Number(b.total))||newest(a,b));
  // Por ganancia: las que no suman (sin cobrar o anuladas) van al final, porque no dejaron ni perdieron nada.
  const counts=(order:T)=>{const counting=orderCounting(order);return counting==='counted'||counting==='refund'&&order.refund_loss!=null;};
  return orders.map(order=>({order,value:finalProfit(order,ads),counts:counts(order)})).sort((a,b)=>Number(b.counts)-Number(a.counts)||up*(a.value-b.value)||newest(a.order,b.order)).map(item=>item.order);
}

export type ListTotals={orders:number;sales:number;revenue:number;before:number;ads:number;value:number;refunds:number;refundLoss:number;refundPending:number};
export function listTotals(orders:Iterable<ListOrder>,ads:AdContext):ListTotals {
  const totals:ListTotals={orders:0,sales:0,revenue:0,before:0,ads:0,value:0,refunds:0,refundLoss:0,refundPending:0};
  for(const order of orders){
    const counting=orderCounting(order),total=Number(order.total||0);
    totals.orders++;totals.value+=total;
    if(counting==='counted'){totals.sales++;totals.revenue+=total;totals.before+=order.profit;totals.ads+=adShare(ads,order)||0;}
    else if(counting==='refund'){totals.refunds++;if(order.refund_loss==null)totals.refundPending++;else {totals.refundLoss+=order.refund_loss;totals.before-=order.refund_loss;}}
  }
  return totals;
}

// Lo buscado está en otras fechas: el período a abrir va del primer día del mes de la más vieja al último del de la más
// nueva. Si no entra en dos años (el máximo del selector), alcanza con el mes de la más nueva.
export function rangeAround(first:string,last:string,today:string):{start:string;end:string} {
  const monthEnd=(day:string)=>new Date(Date.UTC(Number(day.slice(0,4)),Number(day.slice(5,7)),0)).toISOString().slice(0,10);
  const end=monthEnd(last)<today?monthEnd(last):today;
  const start=`${first.slice(0,7)}-01`,days=(Date.parse(end)-Date.parse(start))/86400000+1;
  return {start:days>731?`${last.slice(0,7)}-01`:start,end};
}
