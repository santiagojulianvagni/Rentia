'use client';

import { useEffect, useState } from 'react';
import { cashflow, dailyProfitPath, percentageCostRate, type CashflowRule } from '../../lib/cashflow';
import type { Receivables } from '../../lib/receivables';

// Datos del cashflow: el mes en curso, los últimos 14 días completos y la plata por cobrar.
// Los usan la sección Cashflow y la alerta de la campana, así nunca muestran números distintos.

export type MonthDashboard={metrics:{revenue:number;productCost:number;shipping:number;commissions:number;taxes:number;refundLoss?:number;totalAdSpend?:number;adSpend:number;orders:number;metaReportedRevenue?:number;adSpendComparable?:boolean;meliAdsComparable?:boolean;tiktokAdsComparable?:boolean;tiktokReportedRevenue?:number;googleAdsComparable?:boolean;googleReportedRevenue?:number};meliAds?:{summary?:{attributedRevenue?:number}};timeline:Array<{date:string;storeRevenue:number;adSpend?:number}>;quality:{completeOrders:number;totalOrders:number}};
export type CashflowData={today:string;month:string;current:MonthDashboard;recent:MonthDashboard|null;receivables:Receivables|null};

const DAY=24*60*60*1000;
const iso=(value:number)=>new Date(value).toISOString().slice(0,10);
export const todayAr=()=>{const local=new Date(Date.now()-3*60*60*1000);return iso(Date.UTC(local.getUTCFullYear(),local.getUTCMonth(),local.getUTCDate()));};

async function getJson<T>(url:string):Promise<T|null> {
  const response=await fetch(url,{cache:'no-store'});
  return response.ok?await response.json() as T:null;
}

export function useCashflowData(refreshKey:unknown) {
  const [state,setState]=useState<{data:CashflowData|null;error:boolean}>({data:null,error:false});
  useEffect(()=>{
    if(!refreshKey)return;
    let cancelled=false;
    const today=todayAr(),month=today.slice(0,7),base=Date.parse(`${today}T00:00:00Z`);
    Promise.all([getJson<MonthDashboard>(`/api/dashboard?start=${month}-01&end=${today}`),getJson<MonthDashboard>(`/api/dashboard?start=${iso(base-14*DAY)}&end=${iso(base-DAY)}`),getJson<Receivables>('/api/cashflow/receivables')])
      .then(([current,recent,receivables])=>{if(cancelled)return;setState(current?{data:{today,month,current,recent,receivables},error:false}:{data:null,error:true});})
      .catch(()=>{if(!cancelled)setState({data:null,error:true});});
    return ()=>{cancelled=true;};
  },[refreshKey]);
  return state;
}

// Todo lo que se calcula a partir de los datos: proyección, serie diaria, ritmos y la base del simulador.
export function cashflowView(data:CashflowData,rules:CashflowRule[]) {
  const {today,month,current}=data,m=current.metrics,base=Date.parse(`${today}T00:00:00Z`);
  const recentByDate=new Map((data.recent?.timeline||[]).map(point=>[point.date.slice(0,10),point.storeRevenue]));
  const recentDaily=Array.from({length:14},(_,index)=>recentByDate.get(iso(base-(14-index)*DAY))||0);
  const ads=m.totalAdSpend??m.adSpend??0;
  // Publicidad por día de los mismos 14 días que el ritmo de venta (sin ese dato, la del mes por día).
  const elapsedDays=Math.max(1,Math.floor((base-Date.parse(`${month}-01T00:00:00Z`))/DAY)+1);
  const recentAdsDaily=data.recent?(data.recent.metrics.totalAdSpend??data.recent.metrics.adSpend??0)/14:ads/elapsedDays;
  const result=cashflow({month,today,metrics:m,rules,recentDaily,recentAdsDaily});
  const byDate=new Map(current.timeline.map(point=>[point.date.slice(0,10),point]));
  const dayKey=(index:number)=>`${month}-${String(index+1).padStart(2,'0')}`;
  const daily=Array.from({length:result.totalDays},(_,index)=>byDate.get(dayKey(index))?.storeRevenue||0);
  const dailyAds=Array.from({length:result.totalDays},(_,index)=>byDate.get(dayKey(index))?.adSpend||0);
  const recentAds=result.dailyAds,marginBeforeAds=result.marginBeforeAds;
  // Ganancia del mes día por día (real y proyectada), con la misma cuenta que la proyección.
  const profitPath=dailyProfitPath({daily,dailyAds,elapsed:result.elapsed,totalDays:result.totalDays,revenue:m.revenue,ads,marginBeforeAds,fixed:result.fixed,dailyNet:result.dailyNet});
  const attributed=(m.adSpendComparable?m.metaReportedRevenue||0:0)+(m.meliAdsComparable?current.meliAds?.summary?.attributedRevenue||0:0)+(m.tiktokAdsComparable?m.tiktokReportedRevenue||0:0)+(m.googleAdsComparable?m.googleReportedRevenue||0:0);
  // Base del simulador = la misma proyección: lo vendido hasta hoy queda como pasó (facturación y
  // contribución reales) y los cambios cuentan sobre un día de ventas nuevas al ritmo de los últimos 14
  // días (costos que acompañan a la venta en la proporción del mes y la publicidad por día), por los días que faltan.
  const scale=m.revenue>0?result.pace/m.revenue:0;
  const simulation=m.revenue>0&&result.marginSoFar!==null?{revenue:result.pace,productCost:m.productCost*scale,shipping:m.shipping*scale,commissions:m.commissions*scale,taxes:m.taxes*scale,refundLoss:(m.refundLoss||0)*scale,goodsRatio:(m.productCost+m.shipping)/m.revenue,feeRatio:(m.commissions+m.taxes+(m.refundLoss||0))/m.revenue,ads:result.dailyAds,fixed:result.fixed,percentageRate:percentageCostRate(rules),roas:ads>0?attributed/ads:0,days:result.daysLeft,soldRevenue:m.revenue,soldContribution:m.revenue*result.marginSoFar}:null;
  // Costo de productos sobre la facturación del mes: lo que el calendario descuenta por reponer mercadería.
  const goodsRate=m.revenue>0?m.productCost/m.revenue:null;
  return {result,daily,profitPath,recentAds,marginBeforeAds,simulation,goodsRate,revenue:m.revenue,incomplete:current.quality.totalOrders>current.quality.completeOrders};
}
