import { analyticsWindow, getSettings, iterateAnalyticsOrders } from '../db/database';
import { listCostRules } from '../db/store-costs';
import { channelCostEntry, OWN_CHANNELS } from '../lib/channel-costs';
import { applyCostChange, type CostChange, type CostState } from '../lib/cost-change';
import { calculateFixedCosts } from '../lib/cost-engine';
import { costOverview } from '../lib/cost-overview';
import { ruleSegments } from '../lib/cost-rules';
import { costSettings, orderCosts } from '../lib/order-calculations';
import { planAnalyticsRange } from './analytics-window';

const stateOf=async(userId:string)=>{
  const [settings,rules]=await Promise.all([getSettings(userId),listCostRules(userId)]);
  return {row:settings as Record<string,unknown>|null,state:{settings:costSettings(settings as Record<string,unknown>|null),rules} satisfies CostState};
};

// La pantalla «Envíos, impuestos y gastos»: de dónde salió cada costo en el período y lo que hay cargado.
export async function storeCosts(userId:string,url:URL) {
  const [{row,state},{days,range}]=await Promise.all([stateOf(userId),planAnalyticsRange(userId,url)]);
  const rules=state.rules.flatMap(ruleSegments),overview=costOverview();
  for await(const raw of iterateAnalyticsOrders(userId,days,0,range))overview.add(orderCosts(raw,state.settings,rules));
  return {
    configured:Boolean(Number(row?.onboarding_complete||0)),channels:overview.done(),rules:state.rules,
    own:Object.fromEntries(OWN_CHANNELS.map(provider=>[provider,channelCostEntry(state.settings,provider)])),
    averageShipping:state.settings.learned?.shipping||{},
    pagoNube:{plan:state.settings.pago_nube_plan_override||null,detected:state.settings.tiendanube_plan_name||null,days:state.settings.pago_nube_payout_days||null,learned:Boolean(state.settings.pago_nube_learned?.length)},
  };
}

// Cuánto cambiaría la ganancia de los últimos 30 días con un cambio, sin guardarlo.
export async function costImpact(userId:string,change:CostChange) {
  const days=30,{state}=await stateOf(userId),next=applyCostChange(state,change),end=new Date(analyticsWindow(days).periodEnd);
  const before=state.rules.flatMap(ruleSegments),after=next.rules.flatMap(ruleSegments);
  let difference=calculateFixedCosts(days,before,end)-calculateFixedCosts(days,after,end),orders=0;
  for await(const raw of iterateAnalyticsOrders(userId,days,0)) {
    const old=orderCosts(raw,state.settings,before),now=orderCosts(raw,next.settings,after);
    const delta=old.shipping_cost+old.commission_cost+old.additional_cost+old.tax_cost-now.shipping_cost-now.commission_cost-now.additional_cost-now.tax_cost;
    if(Math.abs(delta)>=.005)orders++;
    difference+=delta;
  }
  return {difference:Math.round(difference*100)/100,orders};
}

export async function changeStoreCosts(userId:string,change:CostChange) {
  return applyCostChange((await stateOf(userId)).state,change);
}
