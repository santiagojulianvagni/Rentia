import { getCostRules, getSettings, iterateAnalyticsOrders } from '../db/database';
import type { CostRule } from './cost-engine';
import { costSettings, orderCosts } from './order-calculations';
import { argentinaDay } from './local-date';
import { receivableKind } from './receivable-kind';
import { getMercadoPagoReceivables } from '../db/mercadopago';

// Plata por cobrar de ventas ya hechas, estimada con lo que Rentia sabe de cada orden:
// - Pago Nube: se libera a los días de acreditación configurados (1, 7 o 14) desde la venta,
//   descontada la comisión de Pago Nube.
// - Mercado Libre: se libera cuando se entrega; mientras el envío está en curso queda
//   pendiente, descontados el cargo por venta y el envío a cargo del vendedor.
// Otros medios (transferencia, efectivo, otros procesadores) no tienen fecha conocida.

export type ReceivableDay={date:string;amount:number;orders:number};
// otherOrders: solo transferencia, efectivo u otros procesadores. Las de Pago Nube sin plazo
// configurado y las de Mercado Pago van aparte, para no decir que se cobraron "con otros medios".
export type Receivables={pagoNube:ReceivableDay[];payoutDays:number|null;mercadolibre:{amount:number;orders:number};otherOrders:number;pagoNubeUnscheduled?:number;mercadoPagoOrders?:number;mercadoPago?:MercadoPagoReceivables|null;salesDelay?:{days:number;share:number}|null};
// salesDelay: qué parte de las ventas de los últimos 30 días se cobra con Pago Nube y a cuántos días (con el
// plazo cargado). El calendario pone esa plata cuando entra, no el día de la venta.
// Con Mercado Pago conectado (y la opción prendida): lo que libera cada día, leído de Mercado Pago.
export type MercadoPagoReceivables={days:ReceivableDay[];amount:number;updatedAt:string};

const DAY=24*60*60*1000;
const IN_TRANSIT=new Set(['pending','handling','ready_to_ship','shipped']);

export async function getReceivables(userId:string,today:string):Promise<Receivables> {
  const [settingsRow,rules,mercadoPago]=await Promise.all([getSettings(userId),getCostRules(userId),getMercadoPagoReceivables(userId,today).catch(()=>null)]);
  const settings=costSettings(settingsRow as Record<string,unknown>|null);
  const payoutDays=settings.pago_nube_payout_days??null;
  const todayTime=Date.parse(`${today}T00:00:00Z`);
  const byDate=new Map<string,ReceivableDay>();
  const meli={amount:0,orders:0};
  let recentTotal=0,recentPagoNube=0;
  let otherOrders=0,pagoNubeUnscheduled=0,mercadoPagoOrders=0;
  for await (const order of iterateAnalyticsOrders(userId,60)) {
    if(order.payment_status!=='paid'||order.status==='cancelled')continue;
    const calculated=orderCosts(order,settings,rules.results as unknown as CostRule[]);
    const total=Number(order.total||0);
    const kind=receivableKind(order,payoutDays);
    if(Date.parse(order.source_created_at)>=todayTime-30*DAY){recentTotal+=total;if(kind==='pagonube')recentPagoNube+=total;}
    if(kind==='mercadolibre') {
      if(!IN_TRANSIT.has(String(order.shipping_status||'')))continue;
      meli.amount+=total-calculated.commission_cost-calculated.shipping_cost;meli.orders++;
      continue;
    }
    if(kind==='pagonube'&&payoutDays) {
      const release=Date.parse(`${argentinaDay(order.source_created_at)}T00:00:00Z`)+payoutDays*DAY;
      if(release<=todayTime)continue;
      const date=new Date(release).toISOString().slice(0,10);
      const entry=byDate.get(date)||{date,amount:0,orders:0};
      entry.amount+=total-calculated.commission_cost;entry.orders++;byDate.set(date,entry);
      continue;
    }
    if(Date.parse(order.source_created_at)<todayTime-14*DAY)continue;
    if(kind==='pagonube-sin-plazo')pagoNubeUnscheduled++;
    else if(kind==='mercadopago')mercadoPagoOrders++;
    else otherOrders++;
  }
  return {pagoNube:[...byDate.values()].sort((a,b)=>a.date.localeCompare(b.date)),payoutDays,mercadolibre:meli,otherOrders,pagoNubeUnscheduled,mercadoPagoOrders,mercadoPago,salesDelay:payoutDays&&recentPagoNube>0?{days:payoutDays,share:recentPagoNube/recentTotal}:null};
}
