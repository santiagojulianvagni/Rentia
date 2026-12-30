import { argentinaDay } from './local-date';
import { emptySalesChannel, type SalesChannelTotals } from './sales-channels';
import { taxPercentAt, type TaxPeriod } from './tax-setup';

// Canales propios: lo que se vende fuera de las tiendas conectadas (WhatsApp, un local, por mayor, ferias…). Cada uno
// recibe ventas sueltas (órdenes con provider 'directa_…', lib/direct-sales.ts) y totales por día (external_revenue).
// Las dos cosas suman en el mismo canal del resumen. Un día sin costo conocido queda como venta sin costos.
export const CHANNEL_KINDS=['whatsapp','instagram','local','mayorista','showroom','feria','revendedores','otro'] as const;
export type ChannelKind=typeof CHANNEL_KINDS[number];
export const CHANNEL_KIND_LABELS:Record<ChannelKind,string>={whatsapp:'WhatsApp',instagram:'Instagram',local:'Local físico',mayorista:'Venta mayorista',showroom:'Showroom',feria:'Ferias y eventos',revendedores:'Revendedores',otro:'Otro canal'};
export const isChannelKind=(value:unknown):value is ChannelKind=>(CHANNEL_KINDS as readonly unknown[]).includes(value);
export const MAX_CHANNELS=20;

// Lo que cuesta vender ahí, en % de la venta. history: los porcentajes de antes de cada cambio («until» es el primer
// día de lo nuevo). taxPercent null: los impuestos de toda la tienda; un número queda de cuando cada canal tenía el suyo.
export type ChannelPercents={costPercent:number;feePercent:number};
export type StoreCosts=ChannelPercents&{id:number;provider:string;name:string;taxPercent:number|null;history:Array<ChannelPercents&{until:string}>};
export type OwnChannel=StoreCosts&{kind:ChannelKind};

export function parseHistory(value:unknown):StoreCosts['history'] {
  let raw=value;
  if(typeof raw==='string'){try{raw=JSON.parse(raw);}catch{return [];}}
  const percent=(item:unknown)=>{const number=Number(item);return Number.isFinite(number)&&number>=0&&number<=100?number:null;};
  return (Array.isArray(raw)?raw:[]).flatMap(item=>{
    const row=(item||{}) as Record<string,unknown>,costPercent=percent(row.costPercent),feePercent=percent(row.feePercent),until=String(row.until||'');
    return costPercent!==null&&feePercent!==null&&/^\d{4}-\d{2}-\d{2}$/.test(until)?[{costPercent,feePercent,until}]:[];
  }).sort((a,b)=>a.until.localeCompare(b.until));
}
export const percentsAt=(store:ChannelPercents&{history:StoreCosts['history']},day:string):ChannelPercents=>store.history.find(item=>day<item.until)||store;

export type StoreSaleRow={revenue_date?:unknown;order_count?:unknown;revenue?:unknown;store_id?:unknown;product_cost?:unknown};
export type StoreDay={date:string;provider:string;orders:number;revenue:number;productCost:number;fees:number;taxes:number;profit:number};
export type UnpricedDay={date:string;orders:number;revenue:number};
export type StoreTaxes={percent:number;history?:TaxPeriod[]|null};

export function storeDay(row:StoreSaleRow,store:StoreCosts|undefined,taxes:StoreTaxes):StoreDay|null {
  if(!store)return null;
  const date=String(row.revenue_date),revenue=Number(row.revenue||0),orders=Number(row.order_count||0),{costPercent,feePercent}=percentsAt(store,date);
  const known=row.product_cost===null||row.product_cost===undefined||row.product_cost===''?null:Number(row.product_cost);
  const productCost=known!==null&&Number.isFinite(known)?known:costPercent>0?revenue*costPercent/100:null;
  if(productCost===null)return null;
  const fees=revenue*feePercent/100,tax=revenue*(store.taxPercent??taxPercentAt(taxes.percent,taxes.history,`${date}T15:00:00.000Z`))/100;
  return {date,provider:store.provider,orders,revenue,productCost,fees,taxes:tax,profit:revenue-productCost-fees-tax};
}

export function splitStoreSales(rows:StoreSaleRow[],stores:StoreCosts[],taxes:StoreTaxes) {
  const byId=new Map(stores.map(store=>[store.id,store])),priced:StoreDay[]=[],unpriced:UnpricedDay[]=[],channels=new Map<string,SalesChannelTotals>();
  const totals={orders:0,revenue:0,productCost:0,fees:0,taxes:0,profit:0};
  for(const row of rows) {
    const day=storeDay(row,byId.get(Number(row.store_id||0)),taxes);
    if(!day){unpriced.push({date:String(row.revenue_date),orders:Number(row.order_count||0),revenue:Number(row.revenue||0)});continue;}
    priced.push(day);
    const channel=channels.get(day.provider)||emptySalesChannel(day.provider);
    channel.orders+=day.orders;channel.revenue+=day.revenue;channel.productCost+=day.productCost;channel.commissions+=day.fees;channel.taxes+=day.taxes;
    channel.completeOrders+=day.orders;channel.coveredProfit+=day.profit;
    channels.set(day.provider,channel);
    for(const key of ['orders','revenue','productCost','fees','taxes','profit'] as const)totals[key]+=day[key];
  }
  return {priced,unpriced,channels:[...channels.values()],totals};
}

// Las ventas sueltas y los totales por día de un mismo canal, en una sola fila.
export function mergeChannels(rows:SalesChannelTotals[]):SalesChannelTotals[] {
  const merged=new Map<string,SalesChannelTotals>();
  for(const row of rows) {
    const old=merged.get(row.provider);
    if(!old){merged.set(row.provider,{...row});continue;}
    const sum=old as unknown as Record<string,number>;
    for(const [key,value] of Object.entries(row))if(typeof value==='number')sum[key]=(sum[key]||0)+value;
  }
  return [...merged.values()];
}

export const todayInArgentina=(now=new Date())=>argentinaDay(now.toISOString());

// Última planilla importada: qué dejó en cada día y qué había antes, para poder deshacerla.
export type DayValue={orders:number;revenue:number;cost:number|null};
export type ImportUndo={at:string;file:string;days:Array<{date:string;set:DayValue;before:DayValue|null}>};
const sameDay=(a:DayValue|undefined,b:DayValue)=>Boolean(a)&&a!.orders===b.orders&&Math.abs(a!.revenue-b.revenue)<.005&&(a!.cost??null)===(b.cost??null);
// Vuelven solo los días que siguen como los dejó la planilla: los que se corrigieron después a mano quedan.
export const undoDays=(undo:ImportUndo,current:Map<string,DayValue>)=>undo.days.filter(day=>sameDay(current.get(day.date),day.set));
