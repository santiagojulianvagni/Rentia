import { database } from './client';
import { analyticsWindow, getAccount, getCostRules, getSettings, iterateAnalyticsOrders, type AnalyticsDateRange } from './database';
import { costSettings, orderCosts } from '../lib/order-calculations';
import type { CostRule } from '../lib/cost-engine';
import { commissionParts, groupPaymentOrders, withMercadoPago, type PaymentOrder } from '../lib/payment-costs';
import { mercadoPagoOrderDetails } from './mercadopago';

// Medios de pago: las órdenes pagas del período agrupadas por canal, medio, procesador y cuotas, con la
// misma comisión que usa la ganancia del panel, y el escenario guardado del descuento por transferencia.

const DAY=24*60*60*1000;

export type PaymentCostSettings={discountPercent:number;sharePercent:number;transferFeePercent:number|null;updatedAt:string|null};
export const DEFAULT_PAYMENT_COST_SETTINGS:PaymentCostSettings={discountPercent:10,sharePercent:20,transferFeePercent:null,updatedAt:null};

export async function getPaymentCostSettings(userId:string):Promise<PaymentCostSettings> {
  const row=await database().prepare('SELECT transfer_discount_percent,switch_share_percent,transfer_fee_percent,updated_at FROM payment_cost_settings WHERE user_id=?').bind(userId)
    .first<{transfer_discount_percent:number;switch_share_percent:number;transfer_fee_percent:number|null;updated_at:string}>();
  if(!row)return {...DEFAULT_PAYMENT_COST_SETTINGS};
  return {discountPercent:Number(row.transfer_discount_percent),sharePercent:Number(row.switch_share_percent),transferFeePercent:row.transfer_fee_percent===null?null:Number(row.transfer_fee_percent),updatedAt:String(row.updated_at)};
}

export async function savePaymentCostSettings(userId:string,input:{discountPercent:number;sharePercent:number;transferFeePercent:number|null},by:string|null,now=new Date()) {
  const stamp=now.toISOString();
  await database().prepare('INSERT INTO payment_cost_settings (user_id,transfer_discount_percent,switch_share_percent,transfer_fee_percent,updated_by,updated_at) VALUES (?,?,?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET transfer_discount_percent=excluded.transfer_discount_percent,switch_share_percent=excluded.switch_share_percent,transfer_fee_percent=excluded.transfer_fee_percent,updated_by=excluded.updated_by,updated_at=excluded.updated_at')
    .bind(userId,input.discountPercent,input.sharePercent,input.transferFeePercent,by,stamp).run();
  return {...input,updatedAt:stamp};
}

async function readPaymentOrders(userId:string,days:number,range?:AnalyticsDateRange) {
  const since=new Date(Date.parse(analyticsWindow(days,0,range).since)-DAY).toISOString();
  const [account,settings,rules,mercadoPago]=await Promise.all([getAccount(userId),getSettings(userId),getCostRules(userId),mercadoPagoOrderDetails(userId,since)]);
  const currency=String(account?.currency||'ARS').toUpperCase();
  const config=costSettings(settings as Record<string,unknown>|null);
  const orders:PaymentOrder[]=[];
  let otherCurrency=0;
  for await (const raw of iterateAnalyticsOrders(userId,days,0,range)) {
    if(raw.payment_status!=='paid'||raw.status==='cancelled')continue;
    if(String(raw.currency||'ARS').toUpperCase()!==currency){otherCurrency++;continue;}
    const order=orderCosts(raw,config,rules.results as unknown as CostRule[]);
    orders.push(withMercadoPago({
      provider:order.provider,paymentMethod:raw.payment_method?String(raw.payment_method):null,paymentType:raw.payment_type?String(raw.payment_type):null,
      installments:raw.payment_installments===null||raw.payment_installments===undefined?null:Number(raw.payment_installments),
      total:Number(raw.total||0),productCost:order.product_cost,shipping:order.shipping_cost,taxes:order.tax_cost,commission:order.commission_cost,commissionSource:order.commission_source,
      productCostMissing:!(Number(raw.item_count)>0&&Number(raw.missing_product_costs)===0),
    },mercadoPago.get(`${raw.provider}|${raw.external_order_id}`)));
  }
  return {currency,otherCurrency,orders,payoutDays:settings?.pago_nube_payout_days?Number(settings.pago_nube_payout_days):null};
}

export async function getPaymentCostLines(userId:string,days:number,range?:AnalyticsDateRange) {
  const {orders,...rest}=await readPaymentOrders(userId,days,range);
  return {...rest,lines:groupPaymentOrders(orders)};
}

// El período anterior del mismo largo, para comparar. null si el plan no deja verlo entero o no hubo ventas.
export async function getPreviousPaymentLines(userId:string,days:number,range:AnalyticsDateRange|undefined,visibleFrom:string|null) {
  const {sinceDate}=analyticsWindow(days,0,range),day=(offset:number)=>new Date(Date.parse(`${sinceDate}T00:00:00Z`)+offset*DAY).toISOString().slice(0,10);
  const previous={start:day(-days),end:day(-1)};
  if(visibleFrom&&previous.start<visibleFrom)return null;
  const lines=groupPaymentOrders((await readPaymentOrders(userId,days,previous)).orders);
  return lines.length?lines:null;
}

// Las comisiones del período según quién las cobró, con la parte estimada (Estado de resultados).
export async function getCommissionParts(userId:string,days:number,range?:AnalyticsDateRange) {
  return commissionParts((await readPaymentOrders(userId,days,range)).orders);
}
