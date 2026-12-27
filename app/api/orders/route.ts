import {NextResponse} from 'next/server';
import {analyticsWindow,getOrdersPage,getSettings,getCostRules,getPaidOrderTotals} from '../../../db/database';
import {planAnalyticsRange} from '../../../server/analytics-window';
import { route } from '../../../server/http/route';
import {allocateOrderCosts,costSettings,orderCosts,type AnalyticsOrder} from '../../../lib/order-calculations';
import {saleArrival} from '../../../lib/sale-origin';
import {getOriginSettings} from '../../../db/customer-origin';
import {calculateVariableAdditionalCosts,type CostRule} from '../../../lib/cost-engine';

export const GET=route({},async({user,request})=>{
  const url=new URL(request.url),{days,range}=await planAnalyticsRange(user.id,url);
  const requested=Number(url.searchParams.get('page')||1);
  if(!Number.isSafeInteger(requested)||requested<1)return NextResponse.json({error:'invalid_page'},{status:400});
  const query=(url.searchParams.get('q')||'').trim().slice(0,256);
  const [data,settings,rulesData,totals,origin]=await Promise.all([getOrdersPage(user.id,days,range,requested,query),getSettings(user.id),getCostRules(user.id),getPaidOrderTotals(user.id,days,range),getOriginSettings(user.id)]);
  const rules=rulesData.results as unknown as CostRule[],config=costSettings(settings as Record<string,unknown>|null);
  const additional=calculateVariableAdditionalCosts(totals.revenue,days,rules,new Date(analyticsWindow(days,0,range).periodEnd));
  return NextResponse.json({orders:data.orders.map(row=>{
    const {landing_utm,storefront,synced_at,...order}=row as AnalyticsOrder;
    const text=(value:unknown)=>value===null||value===undefined?null:String(value);
    // Por dónde llegó, ya resuelto: el link de entrada no sale del servidor.
    const arrival=saleArrival({provider:order.provider,storefront:text(storefront),landingUtm:text(landing_utm),syncedAt:text(synced_at)},origin.sourceMap);
    return {...allocateOrderCosts(orderCosts(order,config,rules),totals.revenue,totals.orders,additional),arrival};
  }),pagination:data.pagination});
});
