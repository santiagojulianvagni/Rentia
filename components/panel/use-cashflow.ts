'use client';

import { useCallback, useEffect, useState } from 'react';
import { cashflow, dailyProfitPath, MIN_MONTH_ORDERS, nextMonth, percentageCostRate, recentSlowdown, type CashflowRule } from '../../lib/cashflow';
import type { Receivables } from '../../lib/receivables';

// Datos del cashflow: el mes en curso, los últimos 14 días completos y la plata por cobrar.
// Los usan la sección Cashflow y la alerta de la campana, así nunca muestran números distintos.

export type MonthDashboard={metrics:{revenue:number;productCost:number;shipping:number;commissions:number;taxes:number;refundLoss?:number;totalAdSpend?:number;adSpend:number;orders:number;metaReportedRevenue?:number;adSpendComparable?:boolean;meliAdsComparable?:boolean;tiktokAdsComparable?:boolean;tiktokReportedRevenue?:number;googleAdsComparable?:boolean;googleReportedRevenue?:number};meliAds?:{summary?:{attributedRevenue?:number}};timeline:Array<{date:string;storeRevenue:number;adSpend?:number}>;quality:{completeOrders:number;totalOrders:number}};
export type CashflowData={today:string;month:string;current:MonthDashboard;recent:MonthDashboard|null;receivables:Receivables|null;reference?:MonthDashboard|null;failed?:{recent:boolean;receivables:boolean}};

const DAY=24*60*60*1000;
const iso=(value:number)=>new Date(value).toISOString().slice(0,10);
export const todayAr=()=>{const local=new Date(Date.now()-3*60*60*1000);return iso(Date.UTC(local.getUTCFullYear(),local.getUTCMonth(),local.getUTCDate()));};

// Lo que no carga vuelve como null: la pantalla lo avisa en vez de tomarlo como cero.
async function getJson<T>(url:string):Promise<T|null> {
  try{
    const response=await fetch(url,{cache:'no-store'});
    return response.ok?await response.json() as T:null;
  }catch{return null;}
}

export function useCashflowData(refreshKey:unknown) {
  const [state,setState]=useState<{data:CashflowData|null;error:boolean}>({data:null,error:false});
  const [attempt,setAttempt]=useState(0);
  const reload=useCallback(()=>setAttempt(value=>value+1),[]);
  useEffect(()=>{
    if(!refreshKey)return;
    let cancelled=false;
    const today=todayAr(),month=today.slice(0,7),base=Date.parse(`${today}T00:00:00Z`);
    Promise.all([getJson<MonthDashboard>(`/api/dashboard?start=${month}-01&end=${today}`),getJson<MonthDashboard>(`/api/dashboard?start=${iso(base-14*DAY)}&end=${iso(base-DAY)}`),getJson<Receivables>('/api/cashflow/receivables')])
      .then(async([current,recent,receivables])=>{
        // Principio de mes, con pocas ventas: los últimos 30 días dicen cuánto deja cada venta.
        const few=current!==null&&current.metrics.orders<MIN_MONTH_ORDERS;
        const reference=few&&!cancelled?await getJson<MonthDashboard>(`/api/dashboard?start=${iso(base-30*DAY)}&end=${iso(base-DAY)}`):null;
        if(cancelled)return;
        setState(current?{data:{today,month,current,recent,receivables,reference,failed:{recent:!recent||(few&&!reference),receivables:!receivables}},error:false}:{data:null,error:true});
      })
      .catch(()=>{if(!cancelled)setState({data:null,error:true});});
    return ()=>{cancelled=true;};
  },[refreshKey,attempt]);
  return {...state,reload};
}

// Todo lo que se calcula a partir de los datos: proyección, serie diaria, ritmos y la base del simulador.
export function cashflowView(data:CashflowData,rules:CashflowRule[]) {
  const {today,month,current}=data,m=current.metrics,base=Date.parse(`${today}T00:00:00Z`);
  const recentByDate=new Map((data.recent?.timeline||[]).map(point=>[point.date.slice(0,10),point]));
  const lastDays=Array.from({length:14},(_,index)=>recentByDate.get(iso(base-(14-index)*DAY)));
  // Si los 14 días no cargaron, el ritmo es el del mes (sin esto, contaba como si no vendieras nada).
  const recentDaily=data.recent?lastDays.map(point=>point?.storeRevenue||0):[];
  const ads=m.totalAdSpend??m.adSpend??0;
  // Publicidad por día de los mismos 14 días que el ritmo de venta (sin ese dato, la del mes por día).
  const elapsedDays=Math.max(1,Math.floor((base-Date.parse(`${month}-01T00:00:00Z`))/DAY)+1);
  const recentAdsDaily=data.recent?(data.recent.metrics.totalAdSpend??data.recent.metrics.adSpend??0)/14:ads/elapsedDays;
  const input={month,today,metrics:m,rules,reference:data.reference?.metrics||null};
  const result=cashflow({...input,recentDaily,recentAdsDaily});
  const byDate=new Map(current.timeline.map(point=>[point.date.slice(0,10),point]));
  const dayKey=(index:number)=>`${month}-${String(index+1).padStart(2,'0')}`;
  const daily=Array.from({length:result.totalDays},(_,index)=>byDate.get(dayKey(index))?.storeRevenue||0);
  const dailyAds=Array.from({length:result.totalDays},(_,index)=>byDate.get(dayKey(index))?.adSpend||0);
  const recentAds=result.dailyAds,marginBeforeAds=result.marginBeforeAds;
  // Los días que ya pasaron, con el margen de este mes (sin ventas todavía: solo la publicidad y los fijos).
  const pastMargin=result.monthMarginBeforeAds??(result.contributionSoFar!==null?0:null);
  // Ganancia del mes día por día (real y proyectada), con la misma cuenta que la proyección.
  const profitPath=dailyProfitPath({daily,dailyAds,elapsed:result.elapsed,totalDays:result.totalDays,revenue:m.revenue,ads,marginBeforeAds:pastMargin,fixed:result.fixed,dailyNet:result.dailyNet});
  // De dónde salen los costos y el ROAS de las ventas nuevas: el mes o, con pocas ventas, los últimos 30 días.
  const source=result.usesReference&&data.reference?data.reference:current,c=source.metrics,sourceAds=c.totalAdSpend??c.adSpend??0;
  const attributed=(c.adSpendComparable?c.metaReportedRevenue||0:0)+(c.meliAdsComparable?source.meliAds?.summary?.attributedRevenue||0:0)+(c.tiktokAdsComparable?c.tiktokReportedRevenue||0:0)+(c.googleAdsComparable?c.googleReportedRevenue||0:0);
  // Base del simulador = la misma proyección: lo vendido hasta hoy queda como pasó (facturación y
  // contribución reales) y los cambios cuentan sobre un día de ventas nuevas al ritmo de los últimos 14
  // días (costos que acompañan a la venta en la proporción del mes y la publicidad por día), por los días que faltan.
  const scale=c.revenue>0?result.pace/c.revenue:0;
  const simulation=c.revenue>0&&result.contributionSoFar!==null?{revenue:result.pace,productCost:c.productCost*scale,shipping:c.shipping*scale,commissions:c.commissions*scale,taxes:c.taxes*scale,refundLoss:(c.refundLoss||0)*scale,goodsRatio:(c.productCost+c.shipping)/c.revenue,feeRatio:(c.commissions+c.taxes+(c.refundLoss||0))/c.revenue,ads:result.dailyAds,fixed:result.fixed,percentageRate:percentageCostRate(rules),roas:sourceAds>0?attributed/sourceAds:0,days:result.daysLeft,soldRevenue:m.revenue,soldContribution:result.contributionSoFar}:null;
  // Costo de productos sobre la facturación del mes: lo que el calendario descuenta por reponer mercadería.
  const goodsRate=c.revenue>0?c.productCost/c.revenue:null;
  // Si la tienda se frenó en los últimos días: cómo cerraría si sigue así.
  const slow=data.recent?recentSlowdown({sales:recentDaily,ads:lastDays.map(point=>point?.adSpend||0),orders:data.recent.metrics.orders,todayRevenue:byDate.get(today)?.storeRevenue||0}):null;
  const slowResult=slow?cashflow({...input,recentDaily:[slow.salesPerDay],recentAdsDaily:slow.adsPerDay}):null;
  // El mes que viene completo, y su base para el simulador (nada vendido, todos los días por delante).
  const next=nextMonth(result,rules);
  const nextSimulation=simulation&&next?{...simulation,fixed:next.fixed,days:next.totalDays,soldRevenue:0,soldContribution:0}:null;
  return {result,daily,profitPath,recentAds,marginBeforeAds,simulation,goodsRate,slow:slow&&slowResult?{...slow,close:slowResult.projectedProfit,next:nextMonth(slowResult,rules)}:null,next,nextSimulation,revenue:m.revenue,incomplete:current.quality.totalOrders>current.quality.completeOrders};
}
