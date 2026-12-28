import { analyticsWindow } from '../db/database';
import { countMercadoPagoOrders, getMercadoPagoView, listMercadoPagoPayments, mercadoPagoMediations, MP_REFRESH_COOLDOWN_SECONDS } from '../db/mercadopago';
import { isSale, summarizePeriod } from '../lib/mercadopago-money';
import { mercadoPagoConnectConfigured } from '../lib/mercadopago-oauth';
import { planAnalyticsRange } from './analytics-window';

// Lo que muestra la sección Mercado Pago: la conexión, la plata por liberar (la foto guardada) y las
// cuentas del período elegido arriba, comparadas con el período anterior del mismo largo.
const DAY=24*60*60*1000;
const RECENT=30;

export async function mercadoPagoPanel(userId:string,url:URL) {
  const base={available:mercadoPagoConnectConfigured(),cooldownSeconds:MP_REFRESH_COOLDOWN_SECONDS};
  const connection=await getMercadoPagoView(userId);
  if(!connection)return {...base,connection:null,money:null};
  const {days,range}=await planAnalyticsRange(userId,url);
  const window=analyticsWindow(days,0,range),until=window.until;
  const previousSince=new Date(Date.parse(window.since)-days*DAY).toISOString();
  const now=new Date(),monthAgo=analyticsWindow(30).since;
  const [payments,recentMonth,mediations,orders]=await Promise.all([
    listMercadoPagoPayments(userId,previousSince,until),
    listMercadoPagoPayments(userId,monthAgo,now.toISOString()),
    mercadoPagoMediations(userId),
    countMercadoPagoOrders(userId,window.since,until),
  ]);
  const month=summarizePeriod(recentMonth,monthAgo,now.toISOString());
  // El período anterior solo se compara si ya leímos todos sus cobros.
  const covered=connection.historyFrom!==null&&connection.historyFrom<=previousSince;
  const recent=payments.filter(payment=>payment.approved!>=window.since&&payment.approved!<until&&(isSale(payment)||(payment.meli&&payment.currency==='ARS'&&['approved','in_mediation'].includes(payment.status))));
  return {...base,connection,money:{
    period:summarizePeriod(payments,window.since,until),
    previous:covered?summarizePeriod(payments,previousSince,window.since):null,
    since:window.since,until,
    // Desde cuándo están los cobros, si el período pedido empieza antes.
    coveredFrom:connection.historyFrom!==null&&connection.historyFrom>window.since?connection.historyFrom:null,
    month:{collected:month.collected,processing:month.processing},
    mediations,orders,
    recentTotal:recent.length,
    recent:recent.slice(0,RECENT).map(payment=>({id:payment.id,date:payment.approved!,description:payment.description,amount:payment.amount,net:payment.net,meli:payment.meli,
      order:payment.orderId?{provider:payment.orderProvider!,id:payment.orderId,number:payment.orderNumber}:null})),
  }};
}
export type MercadoPagoPanel=Awaited<ReturnType<typeof mercadoPagoPanel>>;
