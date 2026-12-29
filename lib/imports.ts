// Importaciones y plata disponible: tipos y cuentas que usan el panel, la API y el Cashflow.
// Los montos se guardan en su moneda original (dólares o pesos). Lo que ya se pagó se pasa a pesos con el dólar de ese
// día; lo que falta, con la cotización de hoy.

export const PAYMENT_CONCEPTS=['sena','saldo','flete','impuestos','iva','despachante','otro'] as const;
export type PaymentConcept=typeof PAYMENT_CONCEPTS[number];
export const PAYMENT_LABELS:Record<PaymentConcept,string>={sena:'Seña',saldo:'Saldo',flete:'Flete',impuestos:'Impuestos',iva:'IVA y percepciones',despachante:'Despachante',otro:'Otro'};
export const CURRENCIES=['USD','ARS'] as const;
export type Currency=typeof CURRENCIES[number];

// date: cuándo vence. paidOn: qué día se pagó. rate: a cuánto estaba el dólar ese día.
export type ImportPayment={concept:PaymentConcept;label?:string;amount:number;currency:Currency;date:string|null;paid:boolean;paidOn?:string|null;rate?:number|null};
// price: lo que cobra el proveedor por unidad, en dólares. lost: unidades que faltaron o vinieron falladas.
// sellPrice y perMonth: lo que calcula la tienda para un producto que todavía no vende.
export type ImportLine={variantId:number|null;name:string;units:number;price:number|null;lost:number;sellPrice?:number|null;perMonth?:number|null};
export type ImportSplit='value'|'units';
export type CostMode='desde'|'promedio'|'todas';
export type AppliedCost={cost:number;unit:number;mode:CostMode;from:string|null;at:string|null};
export type ImportInput={name:string;lines:ImportLine[];split:ImportSplit;planned:boolean;arrivalDate:string|null;received:boolean;receivedOn:string|null;recoversIva:boolean|null;payments:ImportPayment[]};
export type ImportRecord=ImportInput&{id:number;applied:Record<string,AppliedCost>};

export const MAX_IMPORTS=200;
export const MAX_PAYMENTS=12;
export const MAX_LINES=20;

// Pasa un monto a pesos o a dólares. Sin cotización, los dólares no se pueden pasar a pesos (null).
export function toArs(amount:number,currency:Currency,usdRate:number|null){ if(currency==='ARS')return amount; return usdRate&&usdRate>0?amount*usdRate:null; }
export function toUsd(amount:number,currency:Currency,usdRate:number|null){ if(currency==='USD')return amount; return usdRate&&usdRate>0?amount/usdRate:null; }

type Priced=Pick<ImportPayment,'amount'|'currency'|'paid'|'rate'>;
// Lo pagado queda fijo con el dólar de ese día; lo que falta se mueve con el de hoy.
export const paymentRate=(payment:Priced,usdRate:number|null)=>payment.paid&&payment.rate&&payment.rate>0?payment.rate:usdRate;
export const paymentArs=(payment:Priced,usdRate:number|null)=>toArs(payment.amount,payment.currency,paymentRate(payment,usdRate));
export const paymentUsd=(payment:Priced,usdRate:number|null)=>toUsd(payment.amount,payment.currency,paymentRate(payment,usdRate));
export const paymentName=(payment:Pick<ImportPayment,'concept'|'label'>)=>payment.label?.trim()||PAYMENT_LABELS[payment.concept];

type Costed=Pick<ImportInput,'lines'|'payments'>&Partial<Pick<ImportInput,'split'|'recoversIva'>>;
export const importUnits=(item:Pick<ImportInput,'lines'>)=>item.lines.reduce((sum,line)=>sum+Math.max(0,line.units),0);
export const goodUnits=(line:Pick<ImportLine,'units'|'lost'>)=>Math.max(0,line.units-Math.max(0,line.lost||0));
// El IVA y las percepciones no son costo si la tienda los descuenta después.
export const isRecovered=(payment:Pick<ImportPayment,'concept'>,item:Pick<Costed,'recoversIva'>)=>payment.concept==='iva'&&item.recoversIva===true;

// totalArs es toda la plata que sale; costArs, solo lo que es costo (sin el IVA que se recupera).
export type ImportTotals={totalArs:number|null;totalUsd:number|null;costArs:number|null;costUsd:number|null;recoverArs:number|null;unitArs:number|null;unitUsd:number|null;paidArs:number|null;pendingArs:number|null;paidCount:number;nextPayment:ImportPayment|null};
const add=(payments:ImportPayment[],convert:(payment:ImportPayment)=>number|null)=>{let total=0;for(const payment of payments){const value=convert(payment);if(value===null)return null;total+=value;}return total;};

export function importTotals(item:Costed,usdRate:number|null):ImportTotals {
  const ars=(payment:ImportPayment)=>paymentArs(payment,usdRate),usd=(payment:ImportPayment)=>paymentUsd(payment,usdRate);
  const cost=item.payments.filter(payment=>!isRecovered(payment,item)),pending=item.payments.filter(payment=>!payment.paid);
  const costArs=add(cost,ars),costUsd=add(cost,usd),units=item.lines.reduce((sum,line)=>sum+goodUnits(line),0);
  return {
    totalArs:add(item.payments,ars),totalUsd:add(item.payments,usd),costArs,costUsd,
    recoverArs:add(item.payments.filter(payment=>isRecovered(payment,item)),ars),
    unitArs:costArs!==null&&units?costArs/units:null,unitUsd:costUsd!==null&&units?costUsd/units:null,
    paidArs:add(item.payments.filter(payment=>payment.paid),ars),pendingArs:add(pending,ars),
    paidCount:item.payments.length-pending.length,
    nextPayment:[...pending].sort((a,b)=>(a.date||'9999').localeCompare(b.date||'9999'))[0]||null,
  };
}

// Con varios productos, los gastos se reparten según lo que vale cada uno (precio del proveedor × unidades). Si a
// alguno le falta el precio, o la tienda lo prefiere, según las unidades.
export function splitBy(item:Pick<Costed,'lines'|'split'>):ImportSplit {
  return item.split!=='units'&&item.lines.every(line=>Number(line.price)>0&&line.units>0)?'value':'units';
}
export type LineCost={share:number;good:number;totalArs:number|null;totalUsd:number|null;unitArs:number|null;unitUsd:number|null};
export function lineCosts(item:Costed,usdRate:number|null):LineCost[] {
  const by=splitBy(item),weight=(line:ImportLine)=>Math.max(0,line.units)*(by==='value'?Number(line.price):1);
  const all=item.lines.reduce((sum,line)=>sum+weight(line),0),{costArs,costUsd}=importTotals(item,usdRate);
  return item.lines.map(line=>{
    const share=all>0?weight(line)/all:0,good=goodUnits(line),part=(value:number|null)=>value===null?null:value*share;
    const totalArs=part(costArs),totalUsd=part(costUsd);
    return {share,good,totalArs,totalUsd,unitArs:totalArs!==null&&good?totalArs/good:null,unitUsd:totalUsd!==null&&good?totalUsd/good:null};
  });
}

// De qué se arma el costo, en pesos.
export const COST_PARTS=[['proveedor',['sena','saldo']],['flete',['flete']],['impuestos',['impuestos']],['iva',['iva']],['despachante',['despachante']],['otros',['otro']]] as const;
export type CostPart=typeof COST_PARTS[number][0];
export function costParts(item:Costed,usdRate:number|null) {
  const cost=item.payments.filter(payment=>!isRecovered(payment,item)),sum=(list:ImportPayment[])=>add(list,payment=>paymentArs(payment,usdRate))||0,total=sum(cost);
  return COST_PARTS.map(([part,concepts])=>{const ars=sum(cost.filter(payment=>(concepts as readonly string[]).includes(payment.concept)));return {part,ars,share:total>0?ars/total:0};}).filter(row=>row.ars>0);
}

const dayIndex=(date:string)=>Math.round(Date.parse(`${date}T00:00:00Z`)/86_400_000);
// Pasó la fecha de llegada y nadie avisó si llegó. dropped: hace más de un mes, Inventario ya no la cuenta en camino.
export const IMPORT_GRACE_DAYS=30;
export function importLate(item:Pick<ImportInput,'arrivalDate'|'received'|'planned'>,today:string) {
  if(item.received||item.planned||!item.arrivalDate)return null;
  const days=dayIndex(today)-dayIndex(item.arrivalDate);
  return days>0?{days,dropped:days>IMPORT_GRACE_DAYS}:null;
}
export type ArrivalNotice={importId:number;importName:string;date:string;days:number;ref:string};
export function importArrivals(imports:Array<Pick<ImportRecord,'id'|'name'|'arrivalDate'|'received'|'planned'>>,today:string):ArrivalNotice[] {
  return imports.flatMap(item=>{const late=importLate(item,today);return late?[{importId:item.id,importName:item.name,date:item.arrivalDate!,days:late.days,ref:`${item.id}:${item.arrivalDate}`}]:[];}).sort((a,b)=>b.days-a.days);
}

// La compra anterior del mismo producto, para comparar cuánto salió cada unidad en dólares.
export function previousBuy(imports:ImportRecord[],item:Pick<ImportRecord,'id'|'arrivalDate'|'receivedOn'>,variantId:number,usdRate:number|null) {
  const when=(row:Pick<ImportRecord,'arrivalDate'|'receivedOn'>)=>row.receivedOn||row.arrivalDate||'',own=when(item)||'9999';
  const before=imports.filter(row=>row.id!==item.id&&!row.planned&&row.lines.some(line=>line.variantId===variantId)&&(when(row)<own||when(row)===own&&row.id<item.id)).sort((a,b)=>when(b).localeCompare(when(a))||b.id-a.id)[0];
  if(!before)return null;
  const unitUsd=lineCosts(before,usdRate)[before.lines.findIndex(line=>line.variantId===variantId)]?.unitUsd??null;
  return unitUsd?{name:before.name,date:when(before)||null,unitUsd}:null;
}

// Pagos de importaciones todavía sin pagar, en pesos, para el calendario del Cashflow.
// Los que no tienen fecha o ya vencieron caen en la semana de hoy. Lo que se está evaluando no cuenta.
export function importOutflows(imports:Array<Pick<ImportRecord,'name'|'payments'>&{planned?:boolean}>,usdRate:number|null,today:string) {
  const result:Array<{name:string;date:string;amount:number}>=[];
  for(const item of imports)if(!item.planned)for(const payment of item.payments){
    if(payment.paid)continue;
    const amount=toArs(payment.amount,payment.currency,usdRate);
    if(amount===null||amount<=0)continue;
    const date=payment.date&&payment.date>today?payment.date:today;
    result.push({name:`${item.name} · ${paymentName(payment)}`,date,amount});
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
export function importPaymentNotices(imports:Array<Pick<ImportRecord,'id'|'name'|'payments'>&{planned?:boolean}>,today:string) {
  const soon:PaymentNotice[]=[],overdue:PaymentNotice[]=[];
  for(const item of imports)if(!item.planned)for(const payment of item.payments) {
    if(payment.paid||!payment.date||!(payment.amount>0))continue;
    const daysLeft=dayIndex(payment.date)-dayIndex(today);
    const notice={importId:item.id,importName:item.name,label:paymentName(payment),amount:payment.amount,currency:payment.currency,date:payment.date,daysLeft,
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
