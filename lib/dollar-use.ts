import { rateOn, type RatePoint } from './ad-currency';
import type { AlertInput } from './alerts';
import { adjustedRate, type LiveRates } from './exchange-rates';
import type { CashAccount, ImportRecord } from './imports';
import type { StockLink } from './inventory-plan';

// Cotización dólar: qué hay cargado en dólares, qué cambia si se elige otro y cuánto baja la ganancia si sube.

// Lo que falta pagar de importaciones (las que solo se están evaluando no cuentan) y los saldos en dólares.
export type PendingDollars={imports:{count:number;usd:number};accounts:{count:number;usd:number}};
export function pendingDollars(imports:Array<Pick<ImportRecord,'planned'|'payments'>>,accounts:Array<Pick<CashAccount,'currency'|'balance'>>):PendingDollars {
  const owed=imports.filter(item=>!item.planned).map(item=>item.payments.filter(payment=>!payment.paid&&payment.currency==='USD').reduce((sum,payment)=>sum+payment.amount,0)).filter(usd=>usd>0);
  const own=accounts.filter(account=>account.currency==='USD');
  return {imports:{count:owed.length,usd:owed.reduce((sum,usd)=>sum+usd,0)},accounts:{count:own.length,usd:own.reduce((sum,account)=>sum+account.balance,0)}};
}

type CostRow={variant_id:number;rentia_archived?:number;product_name:string;variant_name?:string|null;provider:string;price:number;cost_usd?:number|null};
export type DollarProduct={variantId:number;provider:string;name:string;variant:string|null;usd:number;price:number;units:number};
// Productos con el costo en dólares y cuántos se vendieron en 30 días, sueltos o adentro de un pack que no tiene el suyo.
export function dollarProducts(rows:CostRow[],sold:Map<number,number>,links:StockLink[]):DollarProduct[] {
  const own=new Set(rows.filter(row=>Number(row.cost_usd)>0).map(row=>Number(row.variant_id))),units=new Map(sold);
  for(const link of links)if(own.has(link.storeVariantId)&&!own.has(link.meliVariantId))units.set(link.storeVariantId,(units.get(link.storeVariantId)||0)+(sold.get(link.meliVariantId)||0)*(link.units||1));
  return rows.filter(row=>own.has(Number(row.variant_id))&&!Number(row.rentia_archived)).map(row=>({variantId:Number(row.variant_id),provider:row.provider,name:row.product_name,variant:row.variant_name||null,usd:Number(row.cost_usd),price:Number(row.price)||0,units:units.get(Number(row.variant_id))||0}));
}

export type DollarLoad={products:DollarProduct[];expensesUsd:number;adsPesos:number};
export type DollarRise={products:number;expenses:number;ads:number;total:number;rows:Array<DollarProduct&{cost:number;next:number;monthly:number}>};
// Cuánto más se pagaría por mes si el dólar sube (o baja) ese porcentaje, con las ventas de los últimos 30 días.
export function dollarRise({products,expensesUsd,adsPesos}:DollarLoad,rate:number,percent:number):DollarRise {
  const step=percent/100,rows=products.map(row=>({...row,cost:row.usd*rate,next:row.usd*rate*(1+step),monthly:row.usd*rate*step*row.units})).sort((a,b)=>Math.abs(b.monthly)-Math.abs(a.monthly)||b.usd-a.usd);
  const totals={products:rows.reduce((sum,row)=>sum+row.monthly,0),expenses:expensesUsd*rate*step,ads:adsPesos*step};
  return {...totals,total:totals.products+totals.expenses+totals.ads,rows};
}

type Day={date:string;storeRevenue:number;externalRevenue?:number;profit?:number|null};
export type SalesInDollars={revenue:{today:number;then:number};profit:{today:number;then:number};days:number};
// Lo vendido en el período: al dólar de hoy y con el dólar que había cada día. null si falta la cotización de algún día con ventas.
export function salesInDollars(days:Day[],points:RatePoint[],adjustment:number,today:number):SalesInDollars|null {
  const out={revenue:{today:0,then:0},profit:{today:0,then:0},days:0};
  for(const day of days) {
    const revenue=Number(day.storeRevenue||0)+Number(day.externalRevenue||0),profit=Number(day.profit||0);
    if(!revenue&&!profit)continue;
    const rate=adjustedRate(rateOn(points,day.date),adjustment);
    if(!rate)return null;
    out.days++;out.revenue.today+=revenue/today;out.revenue.then+=revenue/rate;out.profit.today+=profit/today;out.profit.then+=profit/rate;
  }
  return out.days?out:null;
}

// Aviso: el dólar se movió 5 % o más en una semana (solo si hay costos o gastos en dólares), o el precio escrito a mano
// tiene más de 30 días.
export const DOLLAR_MOVE_PERCENT=5,MANUAL_DAYS=30;
export function dollarNotice(live:LiveRates|null,items:number,now=Date.now()):AlertInput['dollar'] {
  if(!live?.effectiveRate)return null;
  if(live.rateType==='manual') {
    const days=live.updatedAt?Math.floor((now-Date.parse(live.updatedAt))/86_400_000):0;
    return days>=MANUAL_DAYS?{kind:'manual',days,rate:live.effectiveRate,official:live.quotes.official?.sell??null}:null;
  }
  if(!items||!live.weekAgo||live.status==='fallback')return null;
  const percent=(live.effectiveRate/live.weekAgo-1)*100;
  return Math.abs(percent)>=DOLLAR_MOVE_PERCENT?{kind:'move',percent,rate:live.effectiveRate,before:live.weekAgo}:null;
}
