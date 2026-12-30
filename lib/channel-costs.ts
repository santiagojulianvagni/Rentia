import { argentinaDay } from './local-date';

// Envío y comisión de cada tienda propia (Tiendanube, Shopify) cuando el canal no informa el dato real.
// Mercado Libre y las ventas cargadas a mano no pasan por acá: siempre usan lo suyo.
//   envío:    auto   → el costo real; si falta, el promedio de las últimas ventas
//             fixed  → el costo real; si falta, «amount»
//             none   → el costo real; si falta, nada (la tienda no paga el envío)
//             always → «amount» en todas las ventas, aunque haya un costo real
//   comisión: percent → lo que se resta si el medio no la informa y no tiene su propia comisión cargada
// Cada cambio vale desde un día: history guarda lo que valía antes («until» es el primer día de lo nuevo).
export const OWN_CHANNELS=['tiendanube','shopify'] as const;
export type OwnChannel=typeof OWN_CHANNELS[number];
export type ShippingMode='auto'|'fixed'|'none'|'always';
export type ChannelCost={shipping:ShippingMode;amount:number;percent:number};
export type ChannelCostEntry=ChannelCost&{history:Array<ChannelCost&{until:string}>};
export type ChannelCosts=Partial<Record<OwnChannel,ChannelCostEntry>>;
export const isOwnChannel=(value:string|null|undefined):value is OwnChannel=>value==='tiendanube'||value==='shopify';

const MODES=new Set(['auto','fixed','none','always']);
const DAY=/^\d{4}-\d{2}-\d{2}$/;
export const HISTORY_MAX=120;

function readCost(value:unknown):ChannelCost|null {
  if(!value||typeof value!=='object')return null;
  const row=value as Record<string,unknown>,shipping=String(row.shipping),amount=Number(row.amount),percent=Number(row.percent);
  return MODES.has(shipping)&&Number.isFinite(amount)&&amount>=0&&Number.isFinite(percent)&&percent>=0&&percent<=100?{shipping:shipping as ShippingMode,amount,percent}:null;
}

export function parseChannelCosts(value:unknown):ChannelCosts {
  let raw=value;
  if(typeof raw==='string'){try{raw=JSON.parse(raw);}catch{return {};}}
  if(!raw||typeof raw!=='object')return {};
  const result:ChannelCosts={};
  for(const provider of OWN_CHANNELS) {
    const row=(raw as Record<string,unknown>)[provider],cost=readCost(row);
    if(!cost)continue;
    const list=(row as {history?:unknown}).history;
    const history=(Array.isArray(list)?list:[]).flatMap(item=>{const old=readCost(item),until=String((item as {until?:unknown})?.until||'');return old&&DAY.test(until)?[{...old,until}]:[];}).sort((a,b)=>a.until.localeCompare(b.until));
    result[provider]={...cost,history};
  }
  return result;
}

// Lo que la tienda tenía antes de separar por canal: un solo envío y una sola comisión para todas las ventas.
export type BaseCosts={shipping_cost_ars:number;shipping_mode:string;commission_percent:number};
export function baseChannelCost(settings:BaseCosts):ChannelCost {
  const amount=Math.max(0,Number(settings.shipping_cost_ars)||0);
  return {shipping:settings.shipping_mode==='average_only'?'always':amount>0?'fixed':'auto',amount,percent:Math.max(0,Number(settings.commission_percent)||0)};
}
export const channelCostEntry=(settings:BaseCosts&{channel_costs?:ChannelCosts|null},provider:string):ChannelCostEntry=>
  isOwnChannel(provider)&&settings.channel_costs?.[provider]||{...baseChannelCost(settings),history:[]};

// Lo que valía el día de la venta.
export function valueAt<T extends object>(current:T,history:Array<T&{until:string}>,date:string):T {
  if(!history.length)return current;
  const day=argentinaDay(date);
  return history.find(item=>day<item.until)||current;
}
export function channelCostAt(settings:BaseCosts&{channel_costs?:ChannelCosts|null},provider:string,date:string):ChannelCost {
  const {history,...current}=channelCostEntry(settings,provider);
  return valueAt<ChannelCost>(current,history,date);
}

// Un cambio que vale desde «from»: lo anterior queda guardado para las ventas de antes. Sin «from», vale para
// todas. Si ya había cambios de ese día en adelante, el nuevo los reemplaza.
export function changeHistory<T extends object>(current:T,history:Array<T&{until:string}>,next:T,from:string|null):Array<T&{until:string}> {
  if(!from)return [];
  const kept=history.filter(item=>item.until<from),before=history.find(item=>item.until>=from)||current;
  const same=(Object.keys(next) as Array<keyof T>).every(key=>before[key]===next[key]);
  return (same?kept:[...kept,{...before,until:from}]).slice(-HISTORY_MAX);
}
