import {NextResponse} from 'next/server';
import {ORDERS_PAGE,findOrdersElsewhere,getOrderStates,getOrdersByIds,getOrdersPage,iterateAnalyticsOrders} from '../../../db/database';
import {visibleHistoryFrom} from '../../../server/analytics-window';
import {ordersContext} from '../../../server/orders-list';
import { seesProfit } from '../../../lib/team-permissions';
import { permissionsFor } from '../../../server/team-permissions';
import { route } from '../../../server/http/route';
import type {AnalyticsOrder} from '../../../lib/order-calculations';
import {inView,listTotals,sortOrders,viewCounts,type ListOrder} from '../../../lib/order-list';

export const GET=route({},async({user,request})=>{
  const url=new URL(request.url),requested=Number(url.searchParams.get('page')||1);
  if(!Number.isSafeInteger(requested)||requested<1)return NextResponse.json({error:'invalid_page'},{status:400});
  const {days,range,query,filter,ads,arrivals,carriers,renewals,price}=await ordersContext(user.id,url,!seesProfit(await permissionsFor(user)));
  const everything=await getOrderStates(user.id,days,range),states=query?await getOrderStates(user.id,days,range,query):everything;
  const channels=[...new Set(everything.map(row=>row.provider))].sort(),counts=viewCounts(states,filter.channel);
  const filtered=Boolean(query||filter.channel||filter.view!=='todas');
  const reply=(orders:unknown[],pagination:{total:number;page:number;pages:number;pageSize:number},totals:unknown=null,elsewhere:unknown=null)=>NextResponse.json({orders,pagination,counts,channels,arrivals,carriers,renewals,totals,elsewhere});
  // Lo de siempre (todo el período, de más nueva a más vieja) se pide de a una página.
  if(!filtered&&filter.sort==='recientes') {
    const data=await getOrdersPage(user.id,days,range,requested,'',counts.todas);
    return reply(data.orders.map(row=>price(row as unknown as AnalyticsOrder)),data.pagination);
  }
  // Con un filtro o por ganancia hay que hacer la cuenta de todas; los productos se traen solo para la página que se ve.
  const rows:Array<ListOrder&{cursor_id:number}>=[];
  if(counts.todas)for await(const raw of iterateAnalyticsOrders(user.id,days,0,range,query,'list')) {
    if(filter.channel&&raw.provider!==filter.channel)continue;
    const order=price(raw);
    if(inView(order,filter.view,ads))rows.push({cursor_id:Number(raw.cursor_id),provider:order.provider,payment_status:order.payment_status,status:order.status,total:order.total,profit:order.profit,source_created_at:order.source_created_at,refund_loss:order.refund_loss,commission_source:order.commission_source,arrival:order.arrival});
  }
  const pages=Math.max(1,Math.ceil(rows.length/ORDERS_PAGE)),page=Math.min(pages,requested);
  const ids=sortOrders(rows,filter.sort,ads).slice((page-1)*ORDERS_PAGE,page*ORDERS_PAGE).map(row=>row.cursor_id);
  const orders=(await getOrdersByIds(user.id,ids)).map(row=>price(row as unknown as AnalyticsOrder));
  const elsewhere=query&&!counts.todas&&!filter.channel?await findOrdersElsewhere(user.id,query,await visibleHistoryFrom(user.id)):null;
  return reply(orders,{total:rows.length,page,pages,pageSize:ORDERS_PAGE},filtered?listTotals(rows,ads):null,elsewhere);
});
