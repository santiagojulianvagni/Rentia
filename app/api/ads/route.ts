import { NextResponse } from 'next/server';
import { getMetaAnalyticsData } from '../../../db/database';
import {planAnalyticsRange} from '../../../server/analytics-window';
import { route } from '../../../server/http/route';
import { getAdControl } from '../../../server/ad-control';
import {campaignAverages,campaignDailyBudget,campaignIsActive,dailySeries,dayInZone,overBudgetStreak,spendPacing} from '../../../lib/ad-pacing';

// Ritmo de gasto (hoy, ayer, promedio, mes) y racha de días por encima del presupuesto de cada
// campaña activa. Se calcula con las últimas semanas, sin importar el período elegido en el panel.
function pacing(data:Awaited<ReturnType<typeof getMetaAnalyticsData>>) {
  if (!data.selected) return null;
  const today=dayInZone((data.selected as {timezone_name?:string|null}).timezone_name);
  const active=data.campaigns.filter(campaignIsActive);
  const activeBudget=active.reduce((sum,row)=>sum+campaignDailyBudget(row),0);
  const streaks:Record<string,number>={};
  for (const row of active) {const streak=overBudgetStreak(data.recent,String(row.external_campaign_id),campaignDailyBudget(row),today);if(streak)streaks[String(row.external_campaign_id)]=streak;}
  const pace=spendPacing({rows:data.recent,today,activeBudget,activeIds:active.map(row=>String(row.external_campaign_id))});
  return {...pace,todayDate:today,activeCampaigns:active.length,streaks,series:dailySeries(data.recent,today),averages:campaignAverages(data.recent,today,pace.days)};
}

function normalized(data:Awaited<ReturnType<typeof getMetaAnalyticsData>>) {
  const summary={
    spend:Number(data.summary.spend||0),impressions:Number(data.summary.impressions||0),clicks:Number(data.summary.clicks||0),
    purchases:Number(data.summary.purchases||0),purchaseValue:Number(data.summary.purchase_value||0),
  };
  return {
    accounts:data.accounts,
    selected:data.selected,
    sync:data.sync,
    summary:{...summary,reportedRoas:summary.spend?summary.purchaseValue/summary.spend:0,cpa:summary.purchases?summary.spend/summary.purchases:0,ctr:summary.impressions?summary.clicks/summary.impressions*100:0,cpc:summary.clicks?summary.spend/summary.clicks:0},
    campaigns:data.campaigns.map(row=>{
      const spend=Number(row.spend||0);const purchases=Number(row.purchases||0);const purchaseValue=Number(row.purchase_value||0);
      return {...row,spend,purchases,purchase_value:purchaseValue,impressions:Number(row.impressions||0),clicks:Number(row.clicks||0),reported_roas:spend?purchaseValue/spend:0,cpa:purchases?spend/purchases:0};
    }),
    daily:data.daily,
    pacing:pacing(data),
  };
}

export const GET=route({},async({user,request})=>{
  const {days,range}=await planAnalyticsRange(user.id,new URL(request.url));
  const [data,control]=await Promise.all([getMetaAnalyticsData(user.id,days,0,range),getAdControl(user)]);
  return NextResponse.json({...normalized(data),control});
});
