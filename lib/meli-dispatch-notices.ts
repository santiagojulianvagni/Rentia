import { meliConnectedUsers, meliDispatchRows, type MeliDispatchRow } from '../db/mercadolibre';
import { argentinaDay } from './local-date';
import { argentinaTime, classifyDispatch, overdueRef, type DispatchItem, type DispatchRow } from './meli-dispatch';
import { notifyMany, storeName, type NoticeKey, type Sender } from './notifications';
import { sendEmail } from './email/send';
import { meliDispatchEmail } from './email/templates';

// Avisos por mail de los despachos de Mercado Libre:
// - a la mañana (tarea diaria), uno con lo que vence ese día, si hay algo;
// - en cualquier momento, uno cuando una venta se atrasa.
// Cada venta atrasada y cada mañana se registran en email_log: ningún aviso sale dos veces.

export const toDispatchRows=(rows:MeliDispatchRow[]):DispatchRow[]=>rows.map(row=>({orderId:row.external_order_id,number:row.order_number,title:row.item_name,items:row.items,shipBy:row.meli_ship_by,sla:row.meli_ship_sla,substatus:row.meli_ship_substatus}));
const emailItem=(item:DispatchItem)=>({number:item.number||item.orderId,title:item.title,shipBy:item.shipBy});

export async function meliDispatchNotices(userId:string,options:{morning?:boolean;now?:Date;send?:Sender}={}) {
  const now=options.now||new Date();
  const {items}=classifyDispatch(toDispatchRows(await meliDispatchRows(userId)),now);
  const overdue=items.filter(item=>item.state==='overdue'),today=items.filter(item=>item.state==='today');
  const day=argentinaDay(now.toISOString());
  const keys:NoticeKey[]=overdue.map(item=>({kind:'meli_ship_overdue',ref:overdueRef(item)}));
  if(options.morning&&today.length)keys.unshift({kind:'meli_ship_today',ref:day});
  if(!keys.length)return {sent:false,reason:'nothing_new'};
  return notifyMany(userId,keys,(account,fresh)=>{
    const morning=fresh.some(key=>key.kind==='meli_ship_today');
    const freshOverdue=new Set(fresh.filter(key=>key.kind==='meli_ship_overdue').map(key=>key.ref));
    // A la mañana se muestran todos los atrasados; durante el día, solo los que recién se atrasaron.
    const late=morning?overdue:overdue.filter(item=>freshOverdue.has(overdueRef(item)));
    if(!morning&&!late.length)return null;
    return meliDispatchEmail({ownerName:account.owner_name,storeName:storeName(account),today:morning?today.map(emailItem):[],overdue:late.map(emailItem),time:argentinaTime});
  },options.send||sendEmail);
}

// Tarea diaria (corre a las 6 de Argentina): el aviso de la mañana para cada tienda con Mercado Libre.
export async function dailyMeliDispatchNotices(now=new Date(),send:Sender=sendEmail) {
  const result={sent:0,checked:0};
  // Solo a la mañana: si la tarea se corre a mano más tarde, no manda el aviso "de la mañana".
  const morning=new Date(now.getTime()-3*3600000).getUTCHours()<12;
  for(const userId of await meliConnectedUsers()) {
    result.checked++;
    const sent=await meliDispatchNotices(userId,{morning,now,send}).catch(()=>({sent:false}));
    if(sent.sent)result.sent++;
  }
  return result;
}
