// Mercado Pago de la tienda: cuentas sobre los pagos que devuelve /v1/payments/search.
// Sin base de datos ni red, para probarlo solo (tests/mercadopago-money.test.mjs).
// Reglas de cada número (las mismas que se explican en el panel):
// - Solo pesos (ARS). Los pagos en otra moneda se cuentan aparte y no se suman.
// - Transferencias: la plata que te transfieren o que ingresás vos no es una venta. No entra en ningún
//   número de cobros ni de comisiones: se cuenta aparte (transfers).
// - A liberar: pagos aprobados con fecha de liberación (money_release_date) después de ahora y
//   hasta 30 días, que Mercado Pago todavía no liberó. Monto = lo que te queda (net_received_amount)
//   menos lo ya devuelto. Se agrupa por día argentino.
// - Liberado en el mes: pagos aprobados con fecha de liberación entre el 1 del mes y ahora.
// - Comisiones del mes: pagos aprobados este mes (date_approved) y que siguen aprobados o en
//   reclamo, sin las ventas de Mercado Libre (sus cargos están en Cargos de Mercado Libre). Se suman
//   los cargos que paga el vendedor (fee_payer collector), por tipo. Con charges_details se descuenta
//   lo que Mercado Pago ya devolvió de cada cargo.
// - Otros descuentos: cobrado − lo que te queda − comisiones, en pagos sin devoluciones. Son
//   retenciones de impuestos u otros cargos que Mercado Pago no detalla por tipo.
// - Devoluciones: devoluciones hechas este mes (fecha de cada devolución). Contracargos: pagos que
//   pasaron a contracargo este mes. Reclamos: pagos en mediación (la plata queda retenida).

export type MpFeeType='processing'|'financing'|'platform'|'shipping'|'other';
export type MpPayment={
  id:string;status:string;created:string|null;approved:string|null;updated:string|null;
  releaseDate:string|null;releaseStatus:string|null;amount:number;refunded:number;net:number|null;
  currency:string;meli:boolean;operation:string;method:string;description:string;
  fees:Array<{type:MpFeeType;amount:number}>;refunds:Array<{date:string;amount:number}>;
};
export type MpBalance={available:number;unavailable:number;total:number};
export type MpReleaseDay={date:string;amount:number;payments:number;meliAmount:number;meliPayments:number};
export type MpSummary={
  version:1;computedAt:string;today:string;month:string;
  balance:MpBalance|null;
  releases:{days:MpReleaseDay[];total:number;meliTotal:number;payments:number;estimated:number};
  released:{amount:number;payments:number};
  fees:{collected:number;payments:number;byType:Array<{type:MpFeeType;amount:number}>;total:number;otherDeductions:number;rate:number|null;releaseDays:number|null};
  refunds:{amount:number;count:number};chargebacks:{amount:number;count:number};mediations:{amount:number;count:number};
  transfers?:{amount:number;count:number};// las fotos viejas no lo tienen
  recent:Array<{id:string;date:string;description:string;amount:number;net:number|null;meli:boolean;status:string}>;
  scanned:number;partial:boolean;otherCurrency:number;
};

const DAY=24*60*60*1000;
const OFFSET=3*60*60*1000;
type Raw=Record<string,unknown>;
const record=(value:unknown):Raw=>value&&typeof value==='object'&&!Array.isArray(value)?value as Raw:{};
const list=(value:unknown):unknown[]=>Array.isArray(value)?value:[];
const num=(value:unknown)=>{const parsed=typeof value==='number'?value:typeof value==='string'&&value.trim()?Number(value):NaN;return Number.isFinite(parsed)?parsed:0;};
const maybeNum=(value:unknown)=>{if(value===null||value===undefined||value==='')return null;const parsed=Number(value);return Number.isFinite(parsed)?parsed:null;};
const text=(value:unknown)=>typeof value==='string'?value:value===null||value===undefined?'':String(value);
const date=(value:unknown)=>{const raw=text(value);return raw&&Number.isFinite(Date.parse(raw))?raw:null;};
// Centavos: evita los restos de sumar muchos decimales.
const cents=(value:number)=>Math.round(value*100)/100;
// Día argentino (AAAA-MM-DD) de un instante.
export const mpDay=(time:number)=>new Date(time-OFFSET).toISOString().slice(0,10);
// 00:00 de Argentina de un día, en milisegundos.
export const mpDayStart=(day:string)=>Date.parse(`${day}T03:00:00.000Z`);

// Nombre del cargo (fee_details.type o charges_details.name) → tipo que se muestra.
export function feeType(name:string):MpFeeType {
  const value=name.toLowerCase();
  if(value.includes('financing'))return 'financing';
  if(value.includes('mercadopago_fee')||value==='mp_fee'||value.includes('processing'))return 'processing';
  if(value.includes('application')||value.includes('marketplace')||value.includes('meli_fee'))return 'platform';
  if(value.includes('shipping'))return 'shipping';
  return 'other';
}

export const FEE_LABELS:Record<MpFeeType,string>={
  processing:'Comisión de Mercado Pago',
  financing:'Costo de las cuotas sin interés',
  platform:'Cargo de la plataforma donde vendiste',
  shipping:'Envíos cobrados por Mercado Pago',
  other:'Otros cargos',
};

// Cargos que paga el vendedor. Primero charges_details (trae lo devuelto de cada cargo); si no
// viene, fee_details (fee_payer "collector"; sin fee_payer se toma como del vendedor).
function parseFees(raw:Raw) {
  const fees:Array<{type:MpFeeType;amount:number}>=[];
  const charges=list(raw.charges_details).map(record).filter(item=>text(item.type)==='fee');
  if(charges.length) {
    for(const charge of charges) {
      const from=text(record(charge.accounts).from);
      if(from&&from!=='collector')continue;
      const amounts=record(charge.amounts);
      const amount=num(amounts.original)-num(amounts.refunded);
      if(amount>0)fees.push({type:feeType(text(charge.name)),amount});
    }
    return fees;
  }
  for(const fee of list(raw.fee_details).map(record)) {
    const payer=text(fee.fee_payer);
    if(payer&&payer!=='collector')continue;
    const amount=num(fee.amount);
    if(amount>0)fees.push({type:feeType(text(fee.type)),amount});
  }
  return fees;
}

// Un pago de la búsqueda, con solo lo que usa Rentia. Sin id numérico se descarta.
export function parsePayment(value:unknown):MpPayment|null {
  const raw=record(value);
  const id=text(raw.id);
  if(!/^\d{1,20}$/.test(id))return null;
  const details=record(raw.transaction_details);
  const marketplace=text(raw.marketplace).toUpperCase();
  const orderType=text(record(raw.order).type).toLowerCase();
  return {
    id,status:text(raw.status),created:date(raw.date_created),approved:date(raw.date_approved),updated:date(raw.date_last_updated),
    releaseDate:date(raw.money_release_date),releaseStatus:text(raw.money_release_status)||null,
    amount:num(raw.transaction_amount),refunded:num(raw.transaction_amount_refunded),net:maybeNum(details.net_received_amount),
    currency:text(raw.currency_id)||'ARS',meli:marketplace==='MELI'||orderType==='mercadolibre',
    operation:text(raw.operation_type),method:text(raw.payment_method_id),description:text(raw.description).slice(0,80),
    fees:parseFees(raw),
    refunds:list(raw.refunds).map(record).map(item=>({date:date(item.date_created)||'',amount:num(item.amount)})).filter(item=>item.date&&item.amount>0),
  };
}

// Lo que te queda de un pago: net_received_amount menos lo devuelto. Si Mercado Pago no manda el
// neto, se estima con el cobro menos las comisiones (y se avisa cuántos se estimaron).
export function paymentNet(payment:MpPayment) {
  const fees=payment.fees.reduce((sum,fee)=>sum+fee.amount,0);
  const base=payment.net!==null?payment.net:payment.amount-fees;
  return {amount:Math.max(0,base-payment.refunded),estimated:payment.net===null};
}

export function parseBalance(value:unknown):MpBalance|null {
  const raw=record(value);
  const available=maybeNum(raw.available_balance);
  if(available===null)return null;
  const unavailable=maybeNum(raw.unavailable_balance)??0;
  return {available:cents(available),unavailable:cents(unavailable),total:cents(maybeNum(raw.total_amount)??available+unavailable)};
}

// Plata que entra sin ser una venta: transferencias recibidas e ingresos de dinero propios. Se reconoce
// por el tipo de operación; si Mercado Pago no lo aclara, por «Bank Transfer» sin ningún cargo (una
// venta de la tienda pagada con transferencia sí tiene cargos, y sigue contando como venta).
const TRANSFER_OPERATIONS=new Set(['money_transfer','account_fund','partition_transfer','money_exchange','investment']);
export const isTransfer=(payment:MpPayment)=>!payment.meli&&(TRANSFER_OPERATIONS.has(payment.operation)||(/^bank transfer$/i.test(payment.description.trim())&&!payment.fees.length));

// Si llega el mismo pago en las dos búsquedas, queda el más actualizado.
export function dedupePayments(payments:MpPayment[]) {
  const byId=new Map<string,MpPayment>();
  for(const payment of payments) {
    const current=byId.get(payment.id);
    if(!current||Date.parse(payment.updated||'')>Date.parse(current.updated||''))byId.set(payment.id,payment);
  }
  return [...byId.values()];
}

const COUNTED=new Set(['approved','in_mediation']);
export const RELEASE_HORIZON_DAYS=30;

export function summarizeMercadoPago(input:{payments:MpPayment[];now:Date;balance?:MpBalance|null;partial?:boolean}):MpSummary {
  const now=input.now.getTime();
  const today=mpDay(now),month=today.slice(0,7);
  const monthStart=mpDayStart(`${month}-01`);
  // Hasta el final del día de dentro de 30 días.
  const horizon=mpDayStart(today)+(RELEASE_HORIZON_DAYS+1)*DAY;
  const inMonth=(value:string|null)=>{const time=Date.parse(value||'');return Number.isFinite(time)&&time>=monthStart&&time<=now;};
  const days=new Map<string,MpReleaseDay>();
  let releaseTotal=0,meliTotal=0,releasePayments=0,estimated=0,releasedAmount=0,releasedPayments=0,otherCurrency=0;
  let collected=0,feePayments=0,otherDeductions=0,weightedDays=0,weightedBase=0;
  const byType=new Map<MpFeeType,number>();
  const refunds={amount:0,count:0},chargebacks={amount:0,count:0},mediations={amount:0,count:0},transfers={amount:0,count:0};
  const payments=dedupePayments(input.payments);
  for(const payment of payments) {
    if(payment.currency!=='ARS'){otherCurrency++;continue;}
    if(isTransfer(payment)){if(payment.status==='approved'&&inMonth(payment.approved)){transfers.amount+=payment.amount;transfers.count++;}continue;}
    const release=Date.parse(payment.releaseDate||'');
    // A liberar y liberado: plata de pagos aprobados.
    if(payment.status==='approved'&&Number.isFinite(release)) {
      const net=paymentNet(payment);
      if(release>now&&release<horizon&&payment.releaseStatus!=='released') {
        const day=mpDay(release);
        const entry=days.get(day)||{date:day,amount:0,payments:0,meliAmount:0,meliPayments:0};
        entry.amount+=net.amount;entry.payments++;
        if(payment.meli){entry.meliAmount+=net.amount;entry.meliPayments++;meliTotal+=net.amount;}
        days.set(day,entry);releaseTotal+=net.amount;releasePayments++;if(net.estimated)estimated++;
      } else if(release>=monthStart&&release<=now&&payment.releaseStatus!=='pending') {
        releasedAmount+=net.amount;releasedPayments++;if(net.estimated)estimated++;
      }
    }
    if(payment.status==='in_mediation'){mediations.amount+=payment.amount;mediations.count++;}
    if(payment.meli)continue;
    // Comisiones de lo cobrado este mes.
    if(COUNTED.has(payment.status)&&inMonth(payment.approved)) {
      collected+=payment.amount;feePayments++;
      let feeSum=0;
      for(const fee of payment.fees){byType.set(fee.type,(byType.get(fee.type)||0)+fee.amount);feeSum+=fee.amount;}
      if(payment.net!==null&&payment.refunded===0)otherDeductions+=Math.max(0,payment.amount-payment.net-feeSum);
      const approved=Date.parse(payment.approved||'');
      if(Number.isFinite(release)&&release>=approved&&payment.amount>0){weightedDays+=(release-approved)/DAY*payment.amount;weightedBase+=payment.amount;}
    }
    // Devoluciones con su fecha; sin el detalle, la devolución total del mes.
    const monthRefunds=payment.refunds.filter(item=>inMonth(item.date));
    if(monthRefunds.length){for(const item of monthRefunds){refunds.amount+=item.amount;refunds.count++;}}
    else if(!payment.refunds.length&&payment.status==='refunded'&&inMonth(payment.updated)){refunds.amount+=payment.refunded||payment.amount;refunds.count++;}
    if(payment.status==='charged_back'&&inMonth(payment.updated)){chargebacks.amount+=payment.amount;chargebacks.count++;}
  }
  const feeRows=[...byType.entries()].map(([type,amount])=>({type,amount:cents(amount)})).filter(row=>row.amount>0).sort((a,b)=>b.amount-a.amount);
  const feeTotal=cents(feeRows.reduce((sum,row)=>sum+row.amount,0));
  const recent=payments.filter(payment=>payment.currency==='ARS'&&!isTransfer(payment)&&COUNTED.has(payment.status)&&payment.approved)
    .sort((a,b)=>Date.parse(b.approved!)-Date.parse(a.approved!)).slice(0,6)
    .map(payment=>({id:payment.id,date:payment.approved!,description:payment.description,amount:cents(payment.amount),net:payment.net===null?null:cents(payment.net),meli:payment.meli,status:payment.status}));
  return {
    version:1,computedAt:input.now.toISOString(),today,month,balance:input.balance??null,
    releases:{days:[...days.values()].map(day=>({...day,amount:cents(day.amount),meliAmount:cents(day.meliAmount)})).sort((a,b)=>a.date.localeCompare(b.date)),total:cents(releaseTotal),meliTotal:cents(meliTotal),payments:releasePayments,estimated},
    released:{amount:cents(releasedAmount),payments:releasedPayments},
    fees:{collected:cents(collected),payments:feePayments,byType:feeRows,total:feeTotal,otherDeductions:cents(otherDeductions),rate:collected>0?feeTotal/collected:null,releaseDays:weightedBase>0?Math.round(weightedDays/weightedBase*10)/10:null},
    refunds:{amount:cents(refunds.amount),count:refunds.count},chargebacks:{amount:cents(chargebacks.amount),count:chargebacks.count},mediations:{amount:cents(mediations.amount),count:mediations.count},
    transfers:{amount:cents(transfers.amount),count:transfers.count},
    recent,scanned:payments.length,partial:Boolean(input.partial),otherCurrency,
  };
}

// Plata por cobrar del Cashflow: los días que faltan (desde mañana), sin las ventas de Mercado Libre,
// que el Cashflow ya estima con sus envíos (así no se cuentan dos veces).
export function mercadoPagoReceivableDays(summary:MpSummary|null,today:string) {
  if(!summary||summary.version!==1)return [];
  return summary.releases.days
    .filter(day=>day.date>today)
    .map(day=>({date:day.date,amount:cents(day.amount-day.meliAmount),orders:day.payments-day.meliPayments}))
    .filter(day=>day.amount>0);
}

// Lee la foto guardada; si está rota o es de otra versión, como si no hubiera.
export function readSummary(json:string|null|undefined):MpSummary|null {
  if(!json)return null;
  try { const value=JSON.parse(json) as MpSummary; return value&&value.version===1&&Array.isArray(value.releases?.days)?value:null; } catch { return null; }
}
