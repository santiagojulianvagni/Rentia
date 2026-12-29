import { argentinaDay } from './local-date';

// Despachos de Mercado Libre: qué ventas le toca despachar al vendedor y para cuándo.
// El plazo sale del recurso /shipments/{id}/sla de Mercado Libre (campo expected_date: "fecha y
// hora máximas para despachar"). Despachar después de esa hora cuenta como demora en la reputación.

type Raw=Record<string,unknown>;
const record=(value:unknown):Raw=>value&&typeof value==='object'&&!Array.isArray(value)?value as Raw:{};
const text=(value:unknown)=>typeof value==='string'&&value.trim()?value.trim():null;

// Estados del envío en los que el paquete todavía está en manos del vendedor.
export const MELI_TO_SHIP_STATUSES=['ready_to_ship','handling','pending'] as const;
// Subestados de "listo para enviar" en los que el paquete ya salió de sus manos.
const HANDED_OVER=new Set(['picked_up','dropped_off','in_hub','in_packing_list_dropped_off']);
// Logísticas en las que despacha Mercado Libre (Full) y no hay plazo para el vendedor.
const NOT_SELLER=new Set(['fulfillment']);

export function meliShipmentLogistic(shipment:unknown):string|null {
  const value=record(shipment);
  return text(value.logistic_type)||text(record(value.logistic).type);
}

export function needsDispatch(status:string|null,substatus:string|null,logistic:string|null) {
  if(!status||!(MELI_TO_SHIP_STATUSES as readonly string[]).includes(status))return false;
  if(logistic&&NOT_SELLER.has(logistic))return false;
  // Pendiente por contingencia (ready_to_fix): todavía no está listo para procesarse.
  if(status==='pending'&&substatus==='ready_to_fix')return false;
  return !(substatus&&HANDED_OVER.has(substatus));
}

export type MeliSla={expectedDate:string;status:string|null};
export function readMeliSla(value:unknown):MeliSla|null {
  const sla=record(value),expected=text(sla.expected_date);
  if(!expected||Number.isNaN(Date.parse(expected)))return null;
  return {expectedDate:new Date(Date.parse(expected)).toISOString(),status:text(sla.status)};
}

// orders: cuántas ventas van en el mismo paquete. dayOnly: el plazo es un día entero, sin hora (Tiendanube y Shopify).
export type DispatchRow={orderId:string;number:string|null;title:string|null;items:number;shipBy:string|null;sla:string|null;substatus:string|null;channel?:'tiendanube'|'shopify'|'mercadolibre';orders?:number;dayOnly?:boolean;method?:string|null;url?:string|null};
export type DispatchState='overdue'|'today'|'upcoming'|'unknown';
export type DispatchItem=DispatchRow&{state:DispatchState};

// Clasifica con la hora actual: atrasada si ya pasó el plazo, "vence hoy" si el plazo es hoy
// (día argentino) y todavía no pasó. Primero las atrasadas, después por plazo.
export function classifyDispatch(rows:DispatchRow[],now=new Date()) {
  const today=argentinaDay(now.toISOString());
  const items:DispatchItem[]=rows.map(row=>{
    const time=row.shipBy?Date.parse(row.shipBy):NaN;
    const state:DispatchState=Number.isNaN(time)?'unknown':time<now.getTime()?'overdue':argentinaDay(row.shipBy!)===today?'today':'upcoming';
    return {...row,state};
  });
  const rank:Record<DispatchState,number>={overdue:0,today:1,upcoming:2,unknown:3};
  items.sort((a,b)=>rank[a.state]-rank[b.state]||(a.shipBy||'').localeCompare(b.shipBy||'')||a.orderId.localeCompare(b.orderId));
  return {items,overdue:items.filter(item=>item.state==='overdue').length,today:items.filter(item=>item.state==='today').length};
}

const ZONE='America/Argentina/Buenos_Aires';
export const argentinaTime=(iso:string)=>new Intl.DateTimeFormat('es-AR',{hour:'2-digit',minute:'2-digit',hour12:false,timeZone:ZONE}).format(new Date(iso));

// "hoy, 13:00", "mañana, 11:00", "ayer, 18:00" o "lunes 8 de diciembre, 13:00" (hora argentina).
export function formatShipBy(iso:string,now=new Date(),dayOnly=false) {
  const day=argentinaDay(new Date(Date.parse(iso)).toISOString()),today=argentinaDay(now.toISOString());
  const shift=(days:number)=>argentinaDay(new Date(now.getTime()+days*86400000).toISOString());
  const time=dayOnly?'':`, ${argentinaTime(iso)}`;
  if(day===today)return `hoy${time}`;
  if(day===shift(1))return `mañana${time}`;
  if(day===shift(-1))return `ayer${time}`;
  const date=new Intl.DateTimeFormat('es-AR',{weekday:'long',day:'numeric',month:'long',timeZone:ZONE}).format(new Date(iso)).replace(',','');
  return `${date}${time}`;
}

// Referencia de un aviso de atraso: la venta y su plazo. Si Mercado Libre corre el plazo y se
// vuelve a atrasar, es un aviso nuevo; el mismo atraso nunca se avisa dos veces.
export const overdueRef=(item:{orderId:string;shipBy:string|null})=>`${item.orderId}:${item.shipBy||''}`;
