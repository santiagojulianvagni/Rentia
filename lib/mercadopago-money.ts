// Mercado Pago de la tienda: cuentas sobre los pagos que devuelve /v1/payments/search.
// Sin base de datos ni red, para probarlo solo (tests/mercadopago-money.test.mjs).
// Reglas de cada número (las mismas que se explican en el panel):
// - Solo pesos (ARS). Los pagos en otra moneda se cuentan aparte y no se suman.
// - Transferencias: la plata que te transfieren o que ingresás vos no es una venta. No entra en ningún
//   número de cobros ni de comisiones: se cuenta aparte (transfers).
// - Por liberar: pagos aprobados con fecha de liberación (money_release_date) después de ahora y
//   hasta 60 días, que Mercado Pago todavía no liberó. Monto = lo que te queda (net_received_amount)
//   menos lo ya devuelto. Se agrupa por día argentino.
// - Cobraste (del período): pagos aprobados en el período que siguen aprobados o en reclamo, sin las
//   ventas de Mercado Libre (sus cargos están en Cargos de Mercado Libre).
// - Comisiones: los cargos de esos pagos que paga el vendedor, con el nombre que les da Mercado Pago.
//   Con charges_details se descuenta lo que Mercado Pago ya devolvió de cada cargo.
// - Retenciones: lo demás que descuenta (cargos que no son comisión, como los de impuestos). Si cobrado −
//   lo que te queda es más que todo lo detallado, la diferencia queda como «sin detalle».
// - Te quedó = cobraste − comisiones − retenciones − lo devuelto de esos mismos cobros.
// - Devoluciones: devoluciones hechas en el período (fecha de cada devolución). Contracargos: pagos que
//   pasaron a contracargo en el período. Reclamos: pagos en mediación (la plata queda retenida).

export type MpFeeType='processing'|'financing'|'platform'|'shipping'|'other';
export type MpFee={type:MpFeeType;name:string;amount:number};
export type MpDeduction={name:string;amount:number};
export type MpPayment={
  id:string;status:string;approved:string|null;updated:string|null;
  releaseDate:string|null;releaseStatus:string|null;amount:number;refunded:number;net:number|null;
  currency:string;meli:boolean;operation:string;method:string;description:string;reference:string;
  // Tipo de medio (credit_card, account_money…) y cuotas. Los cobros guardados antes del 28/12/2026 no los tienen.
  methodType?:string|null;installments?:number|null;
  fees:MpFee[];deductions:MpDeduction[];refunds:Array<{date:string;amount:number}>;
};
export type MpBalance={available:number;unavailable:number;total:number};
export type MpReleaseDay={date:string;amount:number;payments:number;meliAmount:number;meliPayments:number};
// La foto de ahora: saldo y plata por liberar.
export type MpSummary={
  version:1;computedAt:string;today:string;
  balance:MpBalance|null;
  releases:{days:MpReleaseDay[];total:number;meliTotal:number;payments:number;estimated:number};
  partial:boolean;
};
export type MpFeeRow={type:MpFeeType;name:string;label:string;amount:number};
export type MpPeriod={
  collected:number;payments:number;fees:MpFeeRow[];feeTotal:number;processing:number;rate:number|null;
  deductions:Array<{name:string;label:string;amount:number}>;unnamed:number;deductionTotal:number;
  partialRefunds:number;kept:number;releaseDays:number|null;
  refunds:{amount:number;count:number};chargebacks:{amount:number;count:number};transfers:{amount:number;count:number};
  otherCurrency:number;estimated:number;
};

const DAY=24*60*60*1000;
const OFFSET=3*60*60*1000;
type Raw=Record<string,unknown>;
const record=(value:unknown):Raw=>value&&typeof value==='object'&&!Array.isArray(value)?value as Raw:{};
const list=(value:unknown):unknown[]=>Array.isArray(value)?value:[];
const num=(value:unknown)=>{const parsed=typeof value==='number'?value:typeof value==='string'&&value.trim()?Number(value):NaN;return Number.isFinite(parsed)?parsed:0;};
const maybeNum=(value:unknown)=>{if(value===null||value===undefined||value==='')return null;const parsed=Number(value);return Number.isFinite(parsed)?parsed:null;};
const text=(value:unknown)=>typeof value==='string'?value:value===null||value===undefined?'':String(value);
// Las fechas quedan todas en UTC, así se comparan y se ordenan como texto.
const date=(value:unknown)=>{const time=Date.parse(text(value));return Number.isFinite(time)?new Date(time).toISOString():null;};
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
  // third_payment: «Uso de plataforma de terceros», lo que cobra la tienda online (en Tiendanube, el costo por transacción).
  if(value.includes('third_payment')||value.includes('application')||value.includes('marketplace')||value.includes('meli_fee'))return 'platform';
  if(value.includes('shipping'))return 'shipping';
  return 'other';
}

export const FEE_LABELS:Record<MpFeeType,string>={
  processing:'Comisión de Mercado Pago',
  financing:'Costo de las cuotas sin interés',
  platform:'Cargo de la plataforma donde vendiste',
  shipping:'Envíos cobrados por Mercado Pago',
  other:'Otro cargo',
};

// El nombre técnico de Mercado Pago, legible: «coupon_fee» → «Coupon fee».
export const plainChargeName=(name:string)=>{const value=name.replace(/[_-]+/g,' ').replace(/\s+/g,' ').trim();return value?value[0].toUpperCase()+value.slice(1):'';};

// Provincias en el nombre de una retención («tax_withholding-caba»): son de Ingresos Brutos.
const PROVINCES=/^tax_withd?holding[-_](caba|buenos_aires|catamarca|chaco|chubut|cordoba|corrientes|entre_rios|formosa|jujuy|la_pampa|la_rioja|mendoza|misiones|neuquen|rio_negro|salta|san_juan|san_luis|santa_cruz|santa_fe|santiago_del_estero|tierra_del_fuego|tucuman)$/;

// Descuentos que no son comisión. Solo se traducen los nombres que se reconocen; el resto se muestra tal
// como lo llama Mercado Pago, sin adivinar.
export function deductionLabel(name:string) {
  const value=name.toLowerCase();
  if(/sirtac|iibb|gross|ingresos.?brutos/.test(value)||PROVINCES.test(value))return 'Retención de Ingresos Brutos';
  if(/debitos?.?(y.?)?creditos?|debit.?credit|credit.?debit|tax_with(d)?holding_(collector|payer|payout|shipping)\b/.test(value))return 'Impuesto a los débitos y créditos';
  if(/ganancias|income/.test(value))return 'Retención de Ganancias';
  if(/(^|[^a-z])(iva|vat)([^a-z]|$)/.test(value))return 'Retención de IVA';
  return plainChargeName(name)||'Otro descuento';
}

// Cargos que paga el vendedor: comisiones (fees) y el resto (deductions). Primero charges_details (trae lo
// devuelto de cada cargo); si no trae comisiones, fee_details (fee_payer "collector"; sin fee_payer se
// toma como del vendedor).
function parseCharges(raw:Raw) {
  const fees:MpFee[]=[],deductions:MpDeduction[]=[];
  for(const charge of list(raw.charges_details).map(record)) {
    const from=text(record(charge.accounts).from);
    if(from&&from!=='collector')continue;
    const amounts=record(charge.amounts);
    const amount=num(amounts.original)-num(amounts.refunded);
    if(!(amount>0))continue;
    const name=text(charge.name).slice(0,60),kind=text(charge.type);
    if(kind==='fee')fees.push({type:feeType(name),name,amount});
    else if(kind==='tax')deductions.push({name,amount});
  }
  if(!list(raw.charges_details).map(record).some(item=>text(item.type)==='fee'))for(const fee of list(raw.fee_details).map(record)) {
    const payer=text(fee.fee_payer);
    if(payer&&payer!=='collector')continue;
    const amount=num(fee.amount),name=text(fee.type).slice(0,60);
    if(amount>0)fees.push({type:feeType(name),name,amount});
  }
  return {fees,deductions};
}

// Un pago de la búsqueda, con solo lo que usa Rentia (nada de quien pagó). Sin id numérico se descarta.
export function parsePayment(value:unknown):MpPayment|null {
  const raw=record(value);
  const id=text(raw.id);
  if(!/^\d{1,20}$/.test(id))return null;
  const details=record(raw.transaction_details);
  const marketplace=text(raw.marketplace).toUpperCase();
  const orderType=text(record(raw.order).type).toLowerCase();
  return {
    id,status:text(raw.status),approved:date(raw.date_approved),updated:date(raw.date_last_updated),
    releaseDate:date(raw.money_release_date),releaseStatus:text(raw.money_release_status)||null,
    amount:num(raw.transaction_amount),refunded:num(raw.transaction_amount_refunded),net:maybeNum(details.net_received_amount),
    currency:text(raw.currency_id)||'ARS',meli:marketplace==='MELI'||orderType==='mercadolibre',
    operation:text(raw.operation_type),method:text(raw.payment_method_id),methodType:text(raw.payment_type_id)||null,installments:num(raw.installments)>0?Math.round(num(raw.installments)):null,description:text(raw.description).slice(0,80),
    reference:text(raw.external_reference).slice(0,120),
    ...parseCharges(raw),
    refunds:list(raw.refunds).map(record).map(item=>({date:date(item.date_created)||'',amount:num(item.amount)})).filter(item=>item.date&&item.amount>0),
  };
}

const total=(rows:Array<{amount:number}>)=>rows.reduce((sum,row)=>sum+row.amount,0);

// Lo que descontó de un cobro: comisión (costo), retenciones con nombre y lo que falta sin detalle. Lo sin
// detalle solo se puede saber con el neto y sin devoluciones de por medio.
export function paymentCharges(payment:MpPayment) {
  const commission=total(payment.fees),named=total(payment.deductions);
  const unnamed=payment.net!==null&&payment.refunded===0?Math.max(0,payment.amount-payment.net-commission-named):0;
  return {commission,named,unnamed:unnamed<0.01?0:unnamed};
}

// Lo que te queda de un pago: net_received_amount menos lo devuelto. Si Mercado Pago no manda el
// neto, se estima con el cobro menos lo que descontó (y se avisa cuántos se estimaron).
export function paymentNet(payment:MpPayment) {
  const charges=paymentCharges(payment);
  const base=payment.net!==null?payment.net:payment.amount-charges.commission-charges.named;
  return {amount:Math.max(0,base-payment.refunded),estimated:payment.net===null};
}

// Comisión real de la venta, para la ganancia. null: Mercado Pago no la detalló y no se inventa.
export function paymentCost(payment:MpPayment):{commission:number;withheld:number}|null {
  const charges=paymentCharges(payment);
  if(!payment.fees.length&&(payment.net===null||charges.unnamed>0||payment.refunded>0))return null;
  return {commission:cents(charges.commission),withheld:cents(charges.named+charges.unnamed)};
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

// Si llega el mismo pago en dos búsquedas, queda el más actualizado.
export function dedupePayments(payments:MpPayment[]) {
  const byId=new Map<string,MpPayment>();
  for(const payment of payments) {
    const current=byId.get(payment.id);
    if(!current||Date.parse(payment.updated||'')>Date.parse(current.updated||''))byId.set(payment.id,payment);
  }
  return [...byId.values()];
}

const COUNTED=new Set(['approved','in_mediation']);
// Un cobro de una venta propia (ni de Mercado Libre, ni transferencia, ni otra moneda) que sigue en pie.
export const isSale=(payment:MpPayment)=>payment.currency==='ARS'&&!payment.meli&&COUNTED.has(payment.status)&&Boolean(payment.approved)&&!isTransfer(payment);
// El plazo más largo de Mercado Pago pasa el mes (35 días): con 60 entra entero.
export const RELEASE_HORIZON_DAYS=60;

export function summarizeMercadoPago(input:{payments:MpPayment[];now:Date;balance?:MpBalance|null;partial?:boolean}):MpSummary {
  const now=input.now.getTime(),today=mpDay(now);
  const horizon=mpDayStart(today)+(RELEASE_HORIZON_DAYS+1)*DAY;
  const days=new Map<string,MpReleaseDay>();
  let releaseTotal=0,meliTotal=0,releasePayments=0,estimated=0;
  for(const payment of dedupePayments(input.payments)) {
    const release=Date.parse(payment.releaseDate||'');
    if(payment.currency!=='ARS'||payment.status!=='approved'||isTransfer(payment)||payment.releaseStatus==='released'||!(release>now&&release<horizon))continue;
    const net=paymentNet(payment),day=mpDay(release);
    const entry=days.get(day)||{date:day,amount:0,payments:0,meliAmount:0,meliPayments:0};
    entry.amount+=net.amount;entry.payments++;
    if(payment.meli){entry.meliAmount+=net.amount;entry.meliPayments++;meliTotal+=net.amount;}
    days.set(day,entry);releaseTotal+=net.amount;releasePayments++;if(net.estimated)estimated++;
  }
  return {
    version:1,computedAt:input.now.toISOString(),today,balance:input.balance??null,
    releases:{days:[...days.values()].map(day=>({...day,amount:cents(day.amount),meliAmount:cents(day.meliAmount)})).sort((a,b)=>a.date.localeCompare(b.date)),total:cents(releaseTotal),meliTotal:cents(meliTotal),payments:releasePayments,estimated},
    partial:Boolean(input.partial),
  };
}

// Las cuentas de un período [since, until), con los pagos guardados.
export function summarizePeriod(payments:MpPayment[],since:string,until:string):MpPeriod {
  const from=Date.parse(since),to=Date.parse(until);
  const within=(value:string|null)=>{const time=Date.parse(value||'');return Number.isFinite(time)&&time>=from&&time<to;};
  const fees=new Map<string,MpFeeRow>(),deductions=new Map<string,{name:string;label:string;amount:number}>();
  const refunds={amount:0,count:0},chargebacks={amount:0,count:0},transfers={amount:0,count:0};
  let collected=0,count=0,unnamed=0,partialRefunds=0,weightedDays=0,weightedBase=0,otherCurrency=0,estimated=0;
  for(const payment of payments) {
    if(payment.currency!=='ARS'){if(COUNTED.has(payment.status)&&within(payment.approved))otherCurrency++;continue;}
    if(isTransfer(payment)){if(payment.status==='approved'&&within(payment.approved)){transfers.amount+=payment.amount;transfers.count++;}continue;}
    if(payment.meli)continue;
    if(isSale(payment)&&within(payment.approved)) {
      collected+=payment.amount;count++;partialRefunds+=payment.refunded;
      if(payment.net===null)estimated++;
      for(const fee of payment.fees) {
        // Los cargos conocidos van juntos por tipo; los demás, uno por nombre.
        // El tipo sale del nombre: así los cobros ya guardados toman los nombres que se aprenden después.
        const type=fee.name?feeType(fee.name):fee.type,key=type==='other'?`other:${fee.name}`:type,plain=plainChargeName(fee.name);
        const row=fees.get(key)||{type,name:fee.name,label:type==='other'&&plain?`${FEE_LABELS.other}: ${plain}`:FEE_LABELS[type],amount:0};
        row.amount+=fee.amount;fees.set(key,row);
      }
      for(const item of payment.deductions) {
        const label=deductionLabel(item.name),row=deductions.get(label)||{name:item.name,label,amount:0};
        row.amount+=item.amount;deductions.set(label,row);
      }
      unnamed+=paymentCharges(payment).unnamed;
      const approved=Date.parse(payment.approved!),release=Date.parse(payment.releaseDate||'');
      if(release>=approved&&payment.amount>0){weightedDays+=(release-approved)/DAY*payment.amount;weightedBase+=payment.amount;}
    }
    // Devoluciones con su fecha; sin el detalle, la devolución total del período.
    if(payment.refunds.length){for(const item of payment.refunds)if(within(item.date)){refunds.amount+=item.amount;refunds.count++;}}
    else if(payment.status==='refunded'&&within(payment.updated)){refunds.amount+=payment.refunded||payment.amount;refunds.count++;}
    if(payment.status==='charged_back'&&within(payment.updated)){chargebacks.amount+=payment.amount;chargebacks.count++;}
  }
  const round=<T extends {amount:number}>(rows:Iterable<T>)=>[...rows].map(row=>({...row,amount:cents(row.amount)})).filter(row=>row.amount>0).sort((a,b)=>b.amount-a.amount);
  const feeRows=round(fees.values()),deductionRows=round(deductions.values());
  const feeTotal=cents(total(feeRows)),deductionTotal=cents(total(deductionRows)+cents(unnamed));
  return {
    collected:cents(collected),payments:count,fees:feeRows,feeTotal,processing:cents(total(feeRows.filter(row=>row.type==='processing'))),rate:collected>0?feeTotal/collected:null,
    deductions:deductionRows,unnamed:cents(unnamed),deductionTotal,
    partialRefunds:cents(partialRefunds),kept:cents(collected-feeTotal-deductionTotal-partialRefunds),
    releaseDays:weightedBase>0?Math.round(weightedDays/weightedBase*10)/10:null,
    refunds:{amount:cents(refunds.amount),count:refunds.count},chargebacks:{amount:cents(chargebacks.amount),count:chargebacks.count},transfers:{amount:cents(transfers.amount),count:transfers.count},
    otherCurrency,estimated,
  };
}

// Qué cobro corresponde a cada venta. Primero, si la referencia del cobro es el número de la orden. Si no,
// por el mismo monto exacto y la fecha más cercana: el pago se aprueba desde un rato antes de que la tienda
// cree la orden hasta 5 días después (cupón en efectivo). Cada cobro va con una sola venta.
export type MatchPayment={id:string;amount:number;approved:string;reference:string};
export type MatchOrder={provider:string;id:string;total:number;created:string};
const HOUR=60*60*1000;
export function matchPayments(payments:MatchPayment[],orders:MatchOrder[]) {
  const links:Array<{paymentId:string;provider:string;orderId:string}>=[];
  const usedPayments=new Set<string>(),usedOrders=new Set<MatchOrder>();
  const link=(payment:MatchPayment,order:MatchOrder)=>{
    if(usedPayments.has(payment.id)||usedOrders.has(order))return;
    usedPayments.add(payment.id);usedOrders.add(order);links.push({paymentId:payment.id,provider:order.provider,orderId:order.id});
  };
  const byAmount=new Map<number,MatchOrder[]>();
  for(const order of orders){const key=Math.round(order.total*100);byAmount.set(key,[...(byAmount.get(key)||[]),order]);}
  const pairs:Array<{payment:MatchPayment;order:MatchOrder;gap:number}>=[];
  for(const payment of payments)for(const order of byAmount.get(Math.round(payment.amount*100))||[]) {
    if(payment.reference&&payment.reference===order.id){link(payment,order);continue;}
    const gap=Date.parse(payment.approved)-Date.parse(order.created);
    if(gap>=-2*HOUR&&gap<=5*DAY)pairs.push({payment,order,gap:Math.abs(gap)});
  }
  for(const pair of pairs.sort((a,b)=>a.gap-b.gap))link(pair.payment,pair.order);
  return links;
}

// «¿Te conviene cobrar más tarde?»: cuánto ahorrarías por mes con la comisión que te ofrecen por esperar, y
// cuánta plata tuya quedaría siempre en espera. Mercado Pago muestra sus comisiones sin IVA.
export function laterPayout(input:{collected:number;processing:number;offeredPercent:number;plusIva:boolean;days:number}) {
  if(!(input.collected>0)||!(input.offeredPercent>=0))return null;
  const offered=input.offeredPercent/100*(input.plusIva?1.21:1);
  const cost=input.collected*offered;
  return {currentRate:input.processing/input.collected,offeredRate:offered,saving:cents(input.processing-cost),waiting:cents(input.collected/30*Math.max(0,input.days))};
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
