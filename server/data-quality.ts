import { getCostRules, getSettings, getSourceRows, iterateAnalyticsOrders } from '../db/database';
import type { CostRule } from '../lib/cost-engine';
import { pendingOrder, sourceChecks, type PendingOrder } from '../lib/data-quality';
import { costSettings, orderCosts } from '../lib/order-calculations';
import { orderReturnNeedsReview } from '../lib/sales-channels';
import { planAnalyticsRange } from './analytics-window';

// Lo que Calidad de datos mira además del período elegido: las ventas de los últimos 12 meses a las que les falta
// algo (o lo que deje ver el plan) y cuándo se actualizó cada conexión.
const MAX_ORDERS=300;
export async function dataQualityExtras(userId:string) {
  const {days,range}=await planAnalyticsRange(userId,new URL('https://rentia.local/api/data-quality?days=365'));
  const [settings,rules,sources]=await Promise.all([getSettings(userId),getCostRules(userId),getSourceRows(userId)]);
  const costs=costSettings(settings as Record<string,unknown>|null),costRules=rules.results as unknown as CostRule[],saved=Boolean(Number((settings as Record<string,unknown>|null)?.onboarding_complete||0));
  const orders:PendingOrder[]=[];
  for await(const raw of iterateAnalyticsOrders(userId,days,0,range)) {
    const order=orderCosts(raw,costs,costRules);
    const pending=pendingOrder(order as unknown as Parameters<typeof pendingOrder>[0],saved,orderReturnNeedsReview({payment_status:String(order.payment_status)}));
    if(pending)orders.push(pending);
  }
  orders.sort((a,b)=>b.date.localeCompare(a.date));
  return {orders:orders.slice(0,MAX_ORDERS),total:orders.length,sources:sourceChecks(sources)};
}
