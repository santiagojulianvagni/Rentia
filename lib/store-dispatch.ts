import { addBusinessDays } from './business-days';
import { argentinaDay } from './local-date';
import type { DispatchRow } from './meli-dispatch';

// Despachos de Tiendanube y Shopify. Ellos no ponen fecha límite: la pone la tienda, en días hábiles desde
// que se paga la venta. También se separan las que hay que revisar: las que figuran cobradas y nunca enviadas,
// y las que salieron hace mucho y no figuran entregadas.
export type StoreChannel='tiendanube'|'shopify';
export type DispatchChannel=StoreChannel|'mercadolibre';
export const DISPATCH_NAMES:Record<DispatchChannel,string>={tiendanube:'Tiendanube',shopify:'Shopify',mercadolibre:'Mercado Libre'};
export const DISPATCH_CHANNELS:DispatchChannel[]=['mercadolibre','tiendanube','shopify'];

export const DISPATCH_DAYS=[0,1,2,3,5,7] as const;
export const DEFAULT_DISPATCH_DAYS=2;
export const daysLabel=(days:number)=>days===0?'El mismo día':days===1?'1 día hábil':`${days} días hábiles`;

// Tiendanube: unpacked, unshipped/unfulfilled, partially_*. Shopify: unfulfilled, partially_fulfilled, in_progress…
// Las que Shopify tiene en pausa o programadas (on_hold, scheduled) no se cuentan: la tienda las frenó a propósito.
const TO_SHIP=new Set(['unpacked','packed','unshipped','unfulfilled','partially_packed','partially_fulfilled','in_progress','open','pending_fulfillment','request_declined']);
export const storeNeedsDispatch=(status:string|null)=>Boolean(status&&TO_SHIP.has(status));

export type StoreShipRow={provider:DispatchChannel;external_order_id:string;order_number:string|null;status:string;shipping_status:string|null;shipping_method:string|null;source_created_at:string;paid_at:string|null;shipped_at:string|null;item_name:string|null;items:number};
export type ShipStats={provider:DispatchChannel;settled:number;sent:number;arrivable:number;arrived:number};
// reason: 'unsent' = cobrada y nunca figuró como enviada; 'stuck' = salió y no figura entregada.
export type ReviewRow={channel:DispatchChannel;orderId:string;number:string|null;title:string|null;reason:'unsent'|'stuck';days:number;sincePaid:boolean};

// Las cobradas que nunca salieron se buscan un año para atrás; los envíos trabados, unos meses.
export const REVIEW_WINDOW_DAYS=200,UNSENT_WINDOW_DAYS=365;
const DAY=86_400_000,GIVE_UP_DAYS=30,SHIPPED_DAYS=10,SOLD_DAYS=15;
const ago=(iso:string,now:Date)=>Math.floor((now.getTime()-Date.parse(iso))/DAY);
export const storeDeadline=(paidAt:string,days:number)=>`${addBusinessDays(argentinaDay(new Date(Date.parse(paidAt)).toISOString()),days)}T23:59:59-03:00`;

// La tienda que nunca marca sus envíos en Tiendanube o Shopify tendría todo «atrasado»: no se puede saber.
export const neverMarks=(stats:ShipStats|undefined)=>Boolean(stats&&stats.settled>=5&&stats.sent===0);
// Si a más de la mitad nunca le llega el «entregado», es el correo que no avisa, no los envíos que se trabaron.
export const noArrivalNews=(stats:ShipStats|undefined)=>Boolean(stats&&stats.arrivable>=4&&stats.arrived<stats.arrivable/2);

export function storeDispatch(rows:StoreShipRow[],stats:ShipStats[],options:{days:number;now:Date}) {
  const {now}=options,by=new Map(stats.map(item=>[item.provider,item]));
  const pending:DispatchRow[]=[],review:ReviewRow[]=[];
  for(const row of rows) {
    const base={channel:row.provider,orderId:row.external_order_id,number:row.order_number,title:row.item_name};
    if(row.provider!=='mercadolibre'&&storeNeedsDispatch(row.shipping_status)) {
      if(neverMarks(by.get(row.provider)))continue;
      const paid=row.paid_at||row.source_created_at,shipBy=storeDeadline(paid,options.days);
      // Archivada o con el plazo vencido hace más de un mes: ya no es un despacho del día, es algo para revisar.
      if(row.status==='closed'||now.getTime()-Date.parse(shipBy)>GIVE_UP_DAYS*DAY)review.push({...base,reason:'unsent',days:ago(paid,now),sincePaid:true});
      else pending.push({...base,items:row.items,shipBy,dayOnly:true,sla:null,substatus:row.shipping_status,method:row.shipping_method});
    } else if(row.shipping_status==='shipped'&&!noArrivalNews(by.get(row.provider))) {
      const days=ago(row.shipped_at||row.source_created_at,now);
      if(days>=(row.shipped_at?SHIPPED_DAYS:SOLD_DAYS))review.push({...base,reason:'stuck',days,sincePaid:!row.shipped_at});
    }
  }
  review.sort((a,b)=>Number(b.reason==='unsent')-Number(a.reason==='unsent')||a.days-b.days);
  const channels=(test:(value:ShipStats)=>boolean)=>stats.filter(test).map(item=>item.provider);
  return {pending,review,unmarked:channels(item=>item.provider!=='mercadolibre'&&neverMarks(item)),noNews:channels(noArrivalNews)};
}

// Dónde se abre cada venta en su canal.
export function saleLink(channel:DispatchChannel,orderId:string,host:string|null) {
  const id=encodeURIComponent(orderId);
  if(channel==='mercadolibre')return `https://www.mercadolibre.com.ar/ventas/${id}/detalle`;
  if(!host)return null;
  return channel==='shopify'?`https://${host}/admin/orders/${id}`:`https://${host}/admin/v2/orders/${id}`;
}
