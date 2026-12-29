import { dispatchConnections, dispatchUsers, getDispatchSettings, shipStats, storeShipRows } from '../db/dispatch';
import { meliDispatchRows, type MeliDispatchRow } from '../db/mercadolibre';
import { sendEmail } from './email/send';
import { dispatchEmail } from './email/dispatch-email';
import { argentinaDay } from './local-date';
import { classifyDispatch, overdueRef, type DispatchItem, type DispatchRow } from './meli-dispatch';
import { notifyMany, storeName, type NoticeKey, type Sender } from './notifications';
import { DISPATCH_CHANNELS, storeDispatch } from './store-dispatch';

// Avisos por mail de los despachos:
// - a la mañana (tarea diaria), uno solo con lo que vence ese día y lo atrasado, separado por canal;
// - en cualquier momento, uno cuando una venta de Mercado Libre se atrasa (ahí el plazo tiene hora).
// Cada venta atrasada y cada mañana se registran en email_log: ningún aviso sale dos veces.

// Varias ventas en un mismo paquete son un solo despacho: queda la primera, con cuántas van adentro.
export function toDispatchRows(rows:MeliDispatchRow[]):DispatchRow[] {
  const packages=new Map<string,DispatchRow>();
  for(const row of rows) {
    const key=row.meli_shipment_id||`order:${row.external_order_id}`,found=packages.get(key);
    if(found){found.orders=(found.orders||1)+1;found.items+=row.items;continue;}
    packages.set(key,{channel:'mercadolibre',orderId:row.external_order_id,number:row.order_number,title:row.item_name,items:row.items,orders:1,shipBy:row.meli_ship_by,sla:row.meli_ship_sla,substatus:row.meli_ship_substatus});
  }
  return [...packages.values()];
}
// Lo de Tiendanube y Shopify que se atrasó hace más de unos días no dispara un mail: ya se ve en el panel.
const FRESH_LATE_MS=4*86_400_000;
const channelOf=(item:DispatchItem)=>item.channel||'mercadolibre';

export async function dispatchNotices(userId:string,options:{morning?:boolean;now?:Date;send?:Sender}={}) {
  const now=options.now||new Date(),[settings,connected]=await Promise.all([getDispatchSettings(userId),dispatchConnections(userId)]);
  if(!settings.mail||!connected.size)return {sent:false,reason:'turned_off'};
  const stores=Boolean(options.morning)&&(connected.has('tiendanube')||connected.has('shopify'));
  const [meliRows,storeRows,stats]=await Promise.all([connected.has('mercadolibre')?meliDispatchRows(userId):[],stores?storeShipRows(userId,now):[],stores?shipStats(userId,now):[]]);
  const {items}=classifyDispatch([...toDispatchRows(meliRows),...storeDispatch(storeRows,stats,{days:settings.days,now}).pending],now);
  const overdue=items.filter(item=>item.state==='overdue'),today=items.filter(item=>item.state==='today');
  const day=argentinaDay(now.toISOString()),isMeli=(item:DispatchItem)=>channelOf(item)==='mercadolibre';
  const lateKey=(item:DispatchItem):NoticeKey=>isMeli(item)?{kind:'meli_ship_overdue',ref:overdueRef(item)}:{kind:'store_ship_overdue',ref:`${channelOf(item)}:${overdueRef(item)}`};
  const keys:NoticeKey[]=overdue.filter(item=>isMeli(item)||now.getTime()-Date.parse(item.shipBy!)<FRESH_LATE_MS).map(lateKey);
  if(options.morning&&today.some(item=>!isMeli(item)))keys.unshift({kind:'store_ship_today',ref:day});
  if(options.morning&&today.some(isMeli))keys.unshift({kind:'meli_ship_today',ref:day});
  if(!keys.length)return {sent:false,reason:'nothing_new'};
  return notifyMany(userId,keys,(account,fresh)=>{
    const has=(key:NoticeKey)=>fresh.some(item=>item.kind===key.kind&&item.ref===key.ref);
    const morning=fresh.some(key=>key.kind.endsWith('_today'));
    // A la mañana se muestran todos los atrasados; durante el día, solo los que recién se atrasaron.
    const late=morning?overdue:overdue.filter(item=>has(lateKey(item))),due=morning?today:[];
    const channels=DISPATCH_CHANNELS.map(channel=>({channel,today:due.filter(item=>channelOf(item)===channel),overdue:late.filter(item=>channelOf(item)===channel)})).filter(group=>group.today.length||group.overdue.length);
    return channels.length?dispatchEmail({ownerName:account.owner_name,storeName:storeName(account),channels,now}):null;
  },options.send||sendEmail);
}

// Tarea diaria (corre a las 6 de Argentina): el aviso de la mañana de cada tienda, con tope de tiempo.
const TIME_LIMIT=45_000;
export async function dailyDispatchNotices(now=new Date(),send:Sender=sendEmail) {
  const result={sent:0,checked:0},started=Date.now();
  // Solo a la mañana: si la tarea se corre a mano más tarde, no manda el aviso "de la mañana".
  const morning=new Date(now.getTime()-3*3600000).getUTCHours()<12;
  for(const userId of await dispatchUsers()) {
    if(Date.now()-started>TIME_LIMIT)break;
    result.checked++;
    const sent=await dispatchNotices(userId,{morning,now,send}).catch(()=>({sent:false}));
    if(sent.sent)result.sent++;
  }
  return result;
}
