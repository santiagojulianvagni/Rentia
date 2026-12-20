import { getPlan } from './plans';
import type { BillingCycle } from './mercadopago';

// Reglas de cambio de plan y de baja anual con Mercado Pago (cuentas puras, sin base ni red).
// Subida: rige en el acto y el primer cobro descuenta lo que queda del período pagado.
// Bajada: rige al final del período pagado. Baja anual: se cobran los meses usados a precio mensual
// y se devuelve el resto (el anual vale 10 meses).

const DAY=86400000;
export const MIN_ARS=15;

export function addMonths(iso:string|Date,months:number) {
  const date=new Date(iso);
  const day=date.getUTCDate();
  date.setUTCDate(1);date.setUTCMonth(date.getUTCMonth()+months);
  const last=new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+1,0)).getUTCDate();
  date.setUTCDate(Math.min(day,last));
  return date;
}

// Inicio del período pagado: el vencimiento menos un mes o un año.
export function periodStartOf(periodEnd:string,cycle:string) {
  return addMonths(periodEnd,cycle==='annual'?-12:-1);
}

// Subida o bajada. Subida: plan más caro en el mismo ciclo, o pasar de mensual a anual con el mismo
// plan o uno más caro. Todo lo demás (más barato, de anual a mensual, más barato a anual) es bajada.
export function changeKind(from:{planId:string;cycle:string},to:{planId:string;cycle:string}):'upgrade'|'downgrade' {
  const fromPrice=Number(getPlan(from.planId).monthlyPrice)||0,toPrice=Number(getPlan(to.planId).monthlyPrice)||0;
  if(from.cycle===to.cycle)return toPrice>fromPrice?'upgrade':'downgrade';
  if(from.cycle==='monthly'&&to.cycle==='annual')return toPrice>=fromPrice?'upgrade':'downgrade';
  return 'downgrade';
}

// Crédito de una subida: lo cobrado por el período en curso × el tiempo que le queda / lo que dura.
export function upgradeCredit(input:{paidArs:number;periodEnd:string|null;cycle:string;now?:Date}) {
  const now=(input.now??new Date()).getTime();
  if(!input.periodEnd||!(input.paidArs>0))return 0;
  const end=Date.parse(input.periodEnd);
  if(!Number.isFinite(end)||end<=now)return 0;
  const start=periodStartOf(input.periodEnd,input.cycle).getTime();
  const total=end-start;
  if(!(total>0))return 0;
  return Math.round(input.paidArs*Math.min(1,(end-now)/total));
}

// Primer cobro de una subida: el plan nuevo menos el crédito (Mercado Pago pide al menos $15).
export const firstChargeArs=(priceArs:number,credit:number)=>Math.max(MIN_ARS,Math.round(priceArs-credit));

// Baja de un plan anual: meses empezados desde el inicio del año pagado (el actual cuenta entero,
// mínimo 1), acceso hasta el final de ese mes y devolución de (10 − meses usados) / 10 de lo pagado.
export function annualCancelQuote(input:{paid:number;periodEnd:string;now?:Date;decimals?:number}) {
  const now=input.now??new Date();
  const start=periodStartOf(input.periodEnd,'annual');
  let monthsUsed=0;
  while(monthsUsed<12&&addMonths(start,monthsUsed).getTime()<=now.getTime())monthsUsed++;
  monthsUsed=Math.max(1,monthsUsed);
  const factor=10**(input.decimals??0);
  const refund=Math.round(input.paid*Math.max(0,10-monthsUsed)/10*factor)/factor;
  const accessUntil=new Date(Math.min(addMonths(start,monthsUsed).getTime(),Date.parse(input.periodEnd))).toISOString();
  return {monthsUsed,refund,accessUntil,periodStart:start.toISOString()};
}

// Fecha del primer cobro de una bajada: el vencimiento actual (si todavía no pasó).
export function scheduledStart(periodEnd:string|null|undefined,now=Date.now()) {
  return periodEnd&&Date.parse(periodEnd)>now+DAY/24?new Date(periodEnd).toISOString():null;
}

export type BillingChangeQuote={kind:'upgrade'|'downgrade';price:number;credit:number;firstCharge:number;startsAt:string|null;cycle:BillingCycle};
