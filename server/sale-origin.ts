import { analyticsWindow, getAccount, getCostRules, getSettings, getPaidOrderTotals } from '../db/database';
import { getOriginSettings, iterateOriginOrders } from '../db/customer-origin';
import { calculateVariableAdditionalCosts, type CostRule } from '../lib/cost-engine';
import { allocateOrderCosts, costSettings, orderCosts } from '../lib/order-calculations';
import { argentinaDay } from '../lib/local-date';
import type { AnalyticsWindow } from '../lib/analytics-range';
import { arrivalReport, type ArrivalOrder } from '../lib/sale-origin';
import { adSpendDetail } from './customer-origin';

// Por dónde llegaron las ventas pagas del período elegido en el panel, con la misma ganancia por venta que
// muestra Órdenes y el mismo gasto en anuncios que descuenta el Dashboard.
export async function saleOriginPayload(userId:string,{days,range}:AnalyticsWindow) {
  const window=analyticsWindow(days,0,range);
  const [store,rulesData,totals,account,origin]=await Promise.all([getSettings(userId),getCostRules(userId),getPaidOrderTotals(userId,days,range),getAccount(userId),getOriginSettings(userId)]);
  const cost=costSettings(store as Record<string,unknown>|null),rules=rulesData.results as unknown as CostRule[];
  const additional=calculateVariableAdditionalCosts(totals.revenue,days,rules,new Date(window.periodEnd));
  const orders:ArrivalOrder[]=[];
  for await(const raw of iterateOriginOrders(userId,window.since,window.until)){
    const order=allocateOrderCosts(orderCosts(raw,cost,rules),totals.revenue,totals.orders,additional);
    orders.push({provider:raw.provider,storefront:raw.storefront,landingUtm:raw.landing_utm,syncedAt:raw.synced_at,id:raw.external_order_id,number:raw.order_number?String(raw.order_number):null,createdAt:raw.source_created_at,total:Number(raw.total||0),profit:order.profit,costsMissing:!(Number(raw.item_count)>0&&Number(raw.missing_product_costs)===0)});
  }
  const currency=String(account?.currency||'ARS').toUpperCase();
  const {spend,campaigns,metaPurchases}=await adSpendDetail(userId,window.sinceDate,range?.end||argentinaDay(new Date().toISOString()),currency);
  return arrivalReport({orders,sourceMap:origin.sourceMap,spend,campaigns,metaPurchases});
}
