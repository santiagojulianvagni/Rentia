// Importaciones y plata disponible: tipos y cuentas que usan el panel, la API y el Cashflow.
// Los montos se guardan en su moneda original (dólares o pesos); se pasan a pesos con la
// cotización que usa el panel (cuántos pesos vale 1 dólar).

export const PAYMENT_CONCEPTS=['sena','saldo','flete','impuestos','despachante','otro'] as const;
export type PaymentConcept=typeof PAYMENT_CONCEPTS[number];
export const PAYMENT_LABELS:Record<PaymentConcept,string>={sena:'Seña',saldo:'Saldo',flete:'Flete',impuestos:'Impuestos',despachante:'Despachante',otro:'Otro'};
export const CURRENCIES=['USD','ARS'] as const;
export type Currency=typeof CURRENCIES[number];

export type ImportPayment={concept:PaymentConcept;label?:string;amount:number;currency:Currency;date:string|null;paid:boolean};
export type ImportRecord={id:number;name:string;variantId:number|null;units:number;arrivalDate:string|null;received:boolean;payments:ImportPayment[];appliedCost:number|null;appliedAt:string|null};
export type ImportInput=Omit<ImportRecord,'id'|'appliedCost'|'appliedAt'>;

export const MAX_IMPORTS=200;
export const MAX_PAYMENTS=12;

// Pasa un monto a pesos o a dólares. Sin cotización, los dólares no se pueden pasar a pesos (null).
export function toArs(amount:number,currency:Currency,usdRate:number|null){ if(currency==='ARS')return amount; return usdRate&&usdRate>0?amount*usdRate:null; }
export function toUsd(amount:number,currency:Currency,usdRate:number|null){ if(currency==='USD')return amount; return usdRate&&usdRate>0?amount/usdRate:null; }

export type ImportTotals={totalArs:number|null;totalUsd:number|null;unitArs:number|null;unitUsd:number|null;paidArs:number|null;pendingArs:number|null;paidCount:number;nextPayment:ImportPayment|null};

// Costo final de la importación (todo lo que se paga, pagado o no) y por unidad.
export function importTotals(item:Pick<ImportRecord,'units'|'payments'>,usdRate:number|null):ImportTotals {
  const sum=(payments:ImportPayment[],convert:(payment:ImportPayment)=>number|null)=>{let total=0;for(const payment of payments){const value=convert(payment);if(value===null)return null;total+=value;}return total;};
  const ars=(payment:ImportPayment)=>toArs(payment.amount,payment.currency,usdRate);
  const usd=(payment:ImportPayment)=>toUsd(payment.amount,payment.currency,usdRate);
  const totalArs=sum(item.payments,ars),totalUsd=sum(item.payments,usd);
  const units=item.units>0?item.units:0;
  const pending=item.payments.filter(payment=>!payment.paid);
  const nextPayment=[...pending].sort((a,b)=>(a.date||'9999').localeCompare(b.date||'9999'))[0]||null;
  return {
    totalArs,totalUsd,
    unitArs:totalArs!==null&&units?totalArs/units:null,
    unitUsd:totalUsd!==null&&units?totalUsd/units:null,
    paidArs:sum(item.payments.filter(payment=>payment.paid),ars),
    pendingArs:sum(pending,ars),
    paidCount:item.payments.length-pending.length,
    nextPayment,
  };
}

// Pagos de importaciones todavía sin pagar, en pesos, para el calendario del Cashflow.
// Los que no tienen fecha o ya vencieron caen en la semana de hoy.
export function importOutflows(imports:Array<Pick<ImportRecord,'name'|'payments'>>,usdRate:number|null,today:string) {
  const result:Array<{name:string;date:string;amount:number}>=[];
  for(const item of imports)for(const payment of item.payments){
    if(payment.paid)continue;
    const amount=toArs(payment.amount,payment.currency,usdRate);
    if(amount===null||amount<=0)continue;
    const date=payment.date&&payment.date>today?payment.date:today;
    result.push({name:`${item.name} · ${payment.label?.trim()||PAYMENT_LABELS[payment.concept]}`,date,amount});
  }
  return result.sort((a,b)=>a.date.localeCompare(b.date));
}

export const ACCOUNT_KINDS=['mercadopago','banco','dolares','efectivo','otro'] as const;
export type AccountKind=typeof ACCOUNT_KINDS[number];
export const ACCOUNT_LABELS:Record<AccountKind,string>={mercadopago:'Mercado Pago',banco:'Banco',dolares:'Dólares',efectivo:'Efectivo',otro:'Otra cuenta'};
export type CashAccount={id:number;name:string;kind:AccountKind;currency:Currency;balance:number;updatedAt:string};
export const MAX_ACCOUNTS=20;

// Total de la plata disponible en pesos. Las cuentas en dólares sin cotización quedan afuera (missingRate).
export function cashTotal(accounts:Array<Pick<CashAccount,'currency'|'balance'>>,usdRate:number|null) {
  let totalArs=0,missingRate=false;
  for(const account of accounts){const value=toArs(account.balance,account.currency,usdRate);if(value===null)missingRate=true;else totalArs+=value;}
  return {totalArs,missingRate};
}

// Avisos de pagos: los que vencen en los próximos 3 días (o hoy) y los que ya vencieron sin marcarse
// como pagados. Salen en la campanita del panel y por mail (una sola vez cada uno).
export const PAYMENT_NOTICE_DAYS=3;
export type PaymentNotice={importId:number;importName:string;label:string;amount:number;currency:Currency;date:string;daysLeft:number;ref:string};
const dayIndex=(date:string)=>Math.round(Date.parse(`${date}T00:00:00Z`)/86_400_000);
export function importPaymentNotices(imports:Array<Pick<ImportRecord,'id'|'name'|'payments'>>,today:string) {
  const soon:PaymentNotice[]=[],overdue:PaymentNotice[]=[];
  for(const item of imports)for(const payment of item.payments) {
    if(payment.paid||!payment.date||!(payment.amount>0))continue;
    const daysLeft=dayIndex(payment.date)-dayIndex(today);
    const notice={importId:item.id,importName:item.name,label:payment.label?.trim()||PAYMENT_LABELS[payment.concept],amount:payment.amount,currency:payment.currency,date:payment.date,daysLeft,
      // Si cambian la fecha o el monto, es otro aviso.
      ref:`${item.id}:${payment.concept}:${payment.date}:${payment.amount}${payment.currency}`};
    if(daysLeft<0)overdue.push(notice);
    else if(daysLeft<=PAYMENT_NOTICE_DAYS)soon.push(notice);
  }
  soon.sort((a,b)=>a.daysLeft-b.daysLeft);overdue.sort((a,b)=>b.daysLeft-a.daysLeft);
  return {soon,overdue};
}
export const paymentAmount=(notice:Pick<PaymentNotice,'amount'|'currency'>)=>notice.currency==='USD'
  ?`US$ ${notice.amount.toLocaleString('es-AR',{minimumFractionDigits:Number.isInteger(notice.amount)?0:2,maximumFractionDigits:2})}`
  :`$ ${notice.amount.toLocaleString('es-AR',{maximumFractionDigits:0})}`;
// "hoy", "mañana" o "el jueves 18/12".
export function paymentWhen(notice:Pick<PaymentNotice,'date'|'daysLeft'>) {
  if(notice.daysLeft===0)return 'hoy';
  if(notice.daysLeft===1)return 'mañana';
  const weekday=new Intl.DateTimeFormat('es-AR',{weekday:'long',timeZone:'UTC'}).format(new Date(`${notice.date}T12:00:00Z`));
  return `el ${weekday} ${notice.date.slice(8,10)}/${notice.date.slice(5,7)}`;
}
export const paymentDay=(date:string)=>`${date.slice(8,10)}/${date.slice(5,7)}`;
