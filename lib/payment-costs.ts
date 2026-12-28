// Cuánto te cuesta cada medio de pago y cada plan de cuotas. Cálculos puros: los usa la ruta
// /api/finance/payment-costs (que agrupa las órdenes) y la sección "Medios de pago" del panel.
//
// Reglas de cada número:
// - Entran las órdenes pagas y no canceladas del período, en la moneda de la tienda.
// - "Vendiste" es el total de la orden (lo que pagó el cliente).
// - "Te cobran" es la comisión del cobro que Rentia ya usa en la ganancia (lib/cost-engine.ts): la real
//   informada por Tiendanube o Mercado Libre, la cargada a mano, la tarifa pública de Pago Nube o la regla
//   de comisión de la tienda. Si no hay ninguna, falta el dato (no se inventa). Las transferencias y el
//   efectivo cobrados directo, sin Pago Nube ni Mercado Pago, no tienen comisión.
// - "% de la venta" = comisión / ventas de las órdenes con comisión conocida.
// - "Te deja" = venta − productos − envío − impuestos − comisión, antes de publicidad y gastos fijos.
//   Se calcula solo con las órdenes que tienen la comisión conocida.

export type PaymentKind='credit'|'debit'|'prepaid'|'card'|'transfer'|'account'|'voucher'|'cash'|'credits'|'wallet'|'other'|'unknown';
export type FeeStatus='real'|'estimated'|'direct'|'missing';
export type PaymentChannel='tiendanube'|'shopify'|'mercadolibre'|'directa'|string;

export const KIND_LABELS:Record<PaymentKind,string>={
  credit:'Tarjeta de crédito',debit:'Tarjeta de débito',prepaid:'Tarjeta prepaga',card:'Tarjeta',transfer:'Transferencia',
  account:'Dinero en cuenta de Mercado Pago',voucher:'Efectivo en Rapipago o Pago Fácil',cash:'Efectivo',
  credits:'Cuotas sin tarjeta (Mercado Crédito)',wallet:'Billetera virtual',other:'Otro medio',unknown:'Sin dato del medio de pago',
};
export const CHANNEL_LABELS:Record<string,string>={tiendanube:'Tiendanube',shopify:'Shopify',mercadolibre:'Mercado Libre',directa:'Ventas directas'};
export const channelLabel=(channel:string)=>CHANNEL_LABELS[channel]||channel.replace(/[-_]+/g,' ').replace(/^./,letter=>letter.toUpperCase());

// Tarjetas que pueden pagar en cuotas: el plan en cuotas se compara contra estas mismas en 1 pago (el débito queda afuera).
export const CREDIT_KINDS:PaymentKind[]=['credit','card'];
// Medios que por naturaleza se cobran en un solo pago.
const SINGLE_PAYMENT:PaymentKind[]=['transfer','cash','voucher','account','debit'];

const TYPE_KINDS:Record<string,PaymentKind>={
  credit_card:'credit',debit_card:'debit',prepaid_card:'prepaid',bank_transfer:'transfer',wire_transfer:'transfer',transfer:'transfer',pix:'transfer',
  account_money:'account',digital_currency:'account',ticket:'voucher',boleto:'voucher',atm:'voucher',cash:'cash',consumer_credits:'credits',digital_wallet:'wallet',wallet:'wallet',
};
const norm=(value:unknown)=>String(value??'').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');

export function paymentChannel(provider:string):PaymentChannel {
  return provider.startsWith('directa_')?'directa':provider;
}

// Quién procesó el cobro (Pago Nube, Mercado Pago, Mercado Libre u otra pasarela). null = la tienda lo
// cobró directo (transferencia a su cuenta, efectivo, tarjeta en su posnet).
export function paymentProcessor(provider:string,method:string|null|undefined):string|null {
  if(provider==='mercadolibre')return 'Mercado Libre';
  const text=norm(method);
  if(!text)return null;
  if(/pago[-_ ]?nube|nuvem[-_ ]?pago|pagonube/.test(text))return 'Pago Nube';
  if(/mercado[-_ ]?pago/.test(text))return 'Mercado Pago';
  if(/mercado[-_ ]?libre/.test(text))return 'Mercado Libre';
  if(kindFromText(text)||/^(?:offline|custom|manual|not[-_ ]?provided|otro|other)$/.test(text))return null;
  return String(method).trim().replace(/[-_]+/g,' ').replace(/^./,letter=>letter.toUpperCase());
}

function kindFromText(text:string):PaymentKind|null {
  if(/transfer|deposit|deposito|cbu|alias/.test(text))return 'transfer';
  if(/rapipago|pago ?facil|cupon|ticket/.test(text))return 'voucher';
  if(/efectivo|cash|contra ?entrega|\bcod\b/.test(text))return 'cash';
  if(/debito|debit/.test(text))return 'debit';
  if(/credito|credit/.test(text))return 'credit';
  if(/^tarjeta$|^card$/.test(text))return 'card';
  return null;
}

// Cómo pagó el cliente: primero el tipo que informa la plataforma; si no hay, lo que dice el medio.
export function paymentKind(type:string|null|undefined,method:string|null|undefined):PaymentKind {
  const typeText=norm(type);
  if(TYPE_KINDS[typeText])return TYPE_KINDS[typeText];
  const fromType=typeText&&typeText!=='custom'&&typeText!=='other'?kindFromText(typeText):null;
  if(fromType)return fromType;
  const text=norm(method);
  if(!text)return 'unknown';
  const fromMethod=kindFromText(text);
  if(fromMethod)return fromMethod;
  // Un medio conocido sin detalle (Pago Nube o Mercado Pago sin el tipo) queda "sin dato".
  if(/pago[-_ ]?nube|nuvem|mercado[-_ ]?pago|mercado[-_ ]?libre|^(?:offline|custom|manual|not[-_ ]?provided)$/.test(text))return 'unknown';
  return 'other';
}

// Cuotas de la orden. Transferencia, efectivo, dinero en cuenta y débito son siempre 1 pago; en el
// resto se usa lo que informó la plataforma o queda sin dato (null).
export function paymentInstallments(kind:PaymentKind,installments:number|null|undefined):number|null {
  if(SINGLE_PAYMENT.includes(kind))return 1;
  const value=Number(installments);
  return installments!==null&&installments!==undefined&&Number.isInteger(value)&&value>0?value:null;
}

const REAL_SOURCES=new Set(['Tiendanube · cargo informado','Mercado Pago · cargo informado','Mercado Libre · tarifa de venta informada','Costo exacto · cargado por la tienda']);
const MISSING_SOURCES=new Set(['Sin costo de pago informado','Mercado Libre · cargo pendiente','—']);
// Transferencia o efectivo cobrados directo (sin Pago Nube ni Mercado Pago en el medio): sin comisión,
// como en las ventas directas. El «Promedio general» de comisión no cuenta para ellos: es un % para todas
// las ventas, no lo que cuesta este medio. Una regla de comisión que la tienda cargó para ese medio sí cuenta.
export function feeStatus(commissionSource:string,kind:PaymentKind,processor:string|null):FeeStatus {
  if(REAL_SOURCES.has(commissionSource))return 'real';
  const direct=(kind==='transfer'||kind==='cash')&&processor===null;
  if(MISSING_SOURCES.has(commissionSource))return direct?'direct':'missing';
  if(direct&&commissionSource==='Promedio general')return 'direct';
  return 'estimated';
}

// Una orden ya calculada por el motor de costos (orderCosts), reducida a lo que hace falta acá.
export type PaymentOrder={
  provider:string;paymentMethod:string|null;paymentType:string|null;installments:number|null;
  total:number;productCost:number;shipping:number;taxes:number;commission:number;commissionSource:string;productCostMissing:boolean;
  // Días entre el cobro y que la plata queda disponible, si se sabe.
  releaseDays?:number|null;
};

// Lo que dice la cuenta de Mercado Pago de una venta de la tienda: con qué pagaron y cuándo se libera.
export type MercadoPagoDetail={method:string;type:string|null;installments:number|null;releaseDays:number|null};
const MP_CARDS=/^(?:visa|master|amex|naranja|cabal|nativa|tarshop|cencosud|argencard|diners|cmr|cordobesa|cordial|mercadopago_cc)$/;
function mercadoPagoType(detail:MercadoPagoDetail):string|null {
  const method=norm(detail.method);
  if(/consumer_credits/.test(method))return 'consumer_credits';
  if(TYPE_KINDS[norm(detail.type)])return norm(detail.type);
  if(method==='account_money')return 'account_money';
  if(/^(?:deb|maestro)/.test(method))return 'debit_card';
  if(MP_CARDS.test(method))return 'credit_card';
  if(/^(?:rapipago|pagofacil)/.test(method))return 'ticket';
  return /cvu|transfer|debin/.test(method)?'bank_transfer':null;
}
// Completa una venta cobrada con Mercado Pago con lo que dice su cuenta. Lo que la tienda ya informó con
// detalle no se toca, salvo las cuotas, que Mercado Pago sabe con certeza.
export function withMercadoPago(order:PaymentOrder,detail:MercadoPagoDetail|undefined):PaymentOrder {
  if(!detail)return order;
  const vague=['unknown','wallet','other'].includes(paymentKind(order.paymentType,order.paymentMethod)),type=vague?mercadoPagoType(detail):null;
  return {...order,paymentType:type||order.paymentType,installments:detail.installments??(type==='credit_card'?null:order.installments),releaseDays:detail.releaseDays};
}

// Una línea agrupada: canal + medio + procesador + cuotas.
export type PaymentLine={
  channel:string;kind:PaymentKind;processor:string|null;method:string|null;installments:number|null;
  orders:number;sales:number;
  // Solo órdenes con comisión conocida (real, estimada o directa sin comisión).
  knownOrders:number;knownSales:number;fee:number;keep:number;taxes:number;
  realOrders:number;estimatedOrders:number;estimatedFee:number;missingOrders:number;missingSales:number;productCostMissing:number;
  // Suma de días hasta tener la plata y en cuántas órdenes se sabe.
  releaseDays:number;releaseOrders:number;
};

const round2=(value:number)=>Math.round((value+Number.EPSILON)*100)/100;

export function groupPaymentOrders(orders:Iterable<PaymentOrder>):PaymentLine[] {
  const lines=new Map<string,PaymentLine>();
  for(const order of orders) {
    const total=Number(order.total||0);
    if(!(total>0))continue;
    const channel=paymentChannel(order.provider),kind=paymentKind(order.paymentType,order.paymentMethod),processor=paymentProcessor(order.provider,order.paymentMethod);
    const installments=paymentInstallments(kind,order.installments);
    // Sin tipo de pago, el nombre del medio separa las filas (por ejemplo dos pasarelas distintas).
    const method=kind==='other'||kind==='unknown'?processor:null;
    const key=[channel,kind,processor||'',method||'',installments??'?'].join('|');
    const line=lines.get(key)||{channel,kind,processor,method,installments,orders:0,sales:0,knownOrders:0,knownSales:0,fee:0,keep:0,taxes:0,realOrders:0,estimatedOrders:0,estimatedFee:0,missingOrders:0,missingSales:0,productCostMissing:0,releaseDays:0,releaseOrders:0};
    const status=feeStatus(order.commissionSource,kind,processor);
    line.orders++;line.sales+=total;
    if(order.productCostMissing)line.productCostMissing++;
    if(order.releaseDays!==null&&order.releaseDays!==undefined){line.releaseDays+=order.releaseDays;line.releaseOrders++;}
    if(status==='missing'){line.missingOrders++;line.missingSales+=total;}
    else {
      const fee=status==='direct'?0:Math.max(0,Number(order.commission||0));
      line.knownOrders++;line.knownSales+=total;line.fee+=fee;line.taxes+=Number(order.taxes||0);
      line.keep+=total-Number(order.productCost||0)-Number(order.shipping||0)-Number(order.taxes||0)-fee;
      if(status==='real')line.realOrders++;else if(status==='estimated'){line.estimatedOrders++;line.estimatedFee+=fee;}
    }
    lines.set(key,line);
  }
  return [...lines.values()].map(line=>({...line,sales:round2(line.sales),knownSales:round2(line.knownSales),fee:round2(line.fee),keep:round2(line.keep),taxes:round2(line.taxes),estimatedFee:round2(line.estimatedFee),missingSales:round2(line.missingSales)}));
}

export type PaymentRow={
  key:string;label:string;note:string|null;kind:PaymentKind|null;installments:number|null;
  orders:number;sales:number;knownOrders:number;knownSales:number;fee:number;keep:number;taxes:number;
  realOrders:number;estimatedOrders:number;missingOrders:number;missingSales:number;productCostMissing:number;
  // null cuando no hay ninguna orden con comisión conocida.
  feeRate:number|null;keepRate:number|null;share:number;
};

function emptyRow(key:string,label:string,note:string|null,kind:PaymentKind|null,installments:number|null):PaymentRow {
  return {key,label,note,kind,installments,orders:0,sales:0,knownOrders:0,knownSales:0,fee:0,keep:0,taxes:0,realOrders:0,estimatedOrders:0,missingOrders:0,missingSales:0,productCostMissing:0,feeRate:null,keepRate:null,share:0};
}
function addLine(row:PaymentRow,line:PaymentLine) {
  for(const field of ['orders','sales','knownOrders','knownSales','fee','keep','taxes','realOrders','estimatedOrders','missingOrders','missingSales','productCostMissing'] as const)row[field]+=line[field];
}
function finish(row:PaymentRow,totalSales:number):PaymentRow {
  const sales=round2(row.sales),knownSales=round2(row.knownSales);
  return {...row,sales,knownSales,fee:round2(row.fee),keep:round2(row.keep),taxes:round2(row.taxes),missingSales:round2(row.missingSales),
    feeRate:knownSales>0?row.fee/knownSales:null,keepRate:knownSales>0?row.keep/knownSales:null,share:totalSales>0?sales/totalSales:0};
}

export function installmentsLabel(installments:number|null) {
  return installments===null?'Sin dato de cuotas':installments===1?'1 pago':`${installments} cuotas`;
}

function methodLabel(line:Pick<PaymentLine,'kind'|'processor'|'method'>) {
  if(line.kind!=='other'&&line.kind!=='unknown')return {label:KIND_LABELS[line.kind],note:line.processor&&!KIND_LABELS[line.kind].includes(line.processor)?`por ${line.processor}`:null};
  if(line.processor)return {label:line.processor,note:'sin detalle de cómo pagó'};
  if(line.kind==='other'&&line.method)return {label:line.method,note:null};
  return {label:KIND_LABELS.unknown,note:null};
}

// Tabla de un canal (o de todos con channel=null): por canal, medio de pago o cuotas, de mayor a menor venta.
export function paymentTable(lines:PaymentLine[],options:{channel:string|null;by:'canal'|'medio'|'cuotas'}) {
  const selected=lines.filter(line=>options.channel===null||line.channel===options.channel);
  const rows=new Map<string,PaymentRow>();
  for(const line of selected) {
    let key:string,row:PaymentRow|undefined;
    if(options.by==='canal') {
      key=line.channel;row=rows.get(key)||emptyRow(key,channelLabel(line.channel),null,null,null);
    } else if(options.by==='medio') {
      const {label,note}=methodLabel(line);
      key=`${line.kind}|${line.processor||''}|${line.method||''}`;
      row=rows.get(key)||emptyRow(key,label,note,line.kind,null);
    } else {
      // Mercado Libre cobra distinto que la tienda: con todos los canales, sus cuotas van aparte.
      const meli=options.channel===null&&line.channel==='mercadolibre';
      key=`${line.installments??'?'}|${meli?'meli':''}`;
      row=rows.get(key)||emptyRow(key,installmentsLabel(line.installments),meli?'en Mercado Libre':null,null,line.installments);
    }
    addLine(row,line);rows.set(key,row);
  }
  const total=emptyRow('total','Total',null,null,null);
  for(const line of selected)addLine(total,line);
  const order=(row:PaymentRow)=>options.by==='cuotas'?(row.installments??1000)+(row.note?0.5:0):-row.sales;
  return {rows:[...rows.values()].map(row=>finish(row,total.sales)).sort((a,b)=>order(a)-order(b)||b.sales-a.sales),total:finish(total,total.sales)};
}

// Canales presentes, de mayor a menor venta, con lo que falta saber de cada uno.
export function paymentChannels(lines:PaymentLine[]) {
  const map=new Map<string,{channel:string;label:string;orders:number;sales:number;installmentsMissing:number;kindMissing:number;feeMissing:number}>();
  for(const line of lines) {
    const item=map.get(line.channel)||{channel:line.channel,label:channelLabel(line.channel),orders:0,sales:0,installmentsMissing:0,kindMissing:0,feeMissing:0};
    item.orders+=line.orders;item.sales=round2(item.sales+line.sales);
    if(line.installments===null)item.installmentsMissing+=line.orders;
    if(line.kind==='unknown')item.kindMissing+=line.orders;
    item.feeMissing+=line.missingOrders;
    map.set(line.channel,item);
  }
  return [...map.values()].sort((a,b)=>b.sales-a.sales);
}

// ── ¿Te conviene un descuento por transferencia? ──────────────────────────────────────────────
// Base: las ventas del período de un canal. Los que hoy pagan con un medio con comisión ("con
// comisión") podrían pasarse a transferencia si les das un descuento d. El descuento también lo
// reciben los que ya pagaban por transferencia. Productos y envío no cambian; los impuestos y la
// comisión de la transferencia se cobran sobre el precio con descuento.
//
// Ganancia de una venta S que se pasa:   S·(1−d)·(1−ft−t) − S·(1−fc−t)
// Lo que se resigna en una transferencia T que ya tenías:   T·d·(1−ft−t)
// Descuento que deja la misma ganancia (con una parte s que se pasa):
//   d* = s·C·(fc−ft) / ((1−ft−t)·(s·C+T))
export type TransferInput={feeSales:number;feeRate:number;transferSales:number;transferFeeRate:number;taxRate:number;
  // Productos y envío sobre la venta, y la venta promedio: para saber cuánto deja una venta nueva.
  costRate?:number;ticket?:number};
export type TransferScenario={discount:number;share:number};

export function transferBase(lines:PaymentLine[],channel:string|null,transferFeeOverride:number|null):TransferInput&{transferRateKnown:boolean;feeOrders:number;transferOrders:number} {
  const selected=lines.filter(line=>channel===null||line.channel===channel);
  let feeSales=0,fee=0,feeOrders=0,transferSales=0,transferKnownSales=0,transferFee=0,transferOrders=0,sales=0,taxes=0,costs=0,orders=0;
  for(const line of selected) {
    if(line.channel==='mercadolibre')continue;
    sales+=line.knownSales;taxes+=line.taxes;orders+=line.knownOrders;costs+=line.knownSales-line.fee-line.taxes-line.keep;
    if(line.kind==='transfer') {transferSales+=line.sales;transferKnownSales+=line.knownSales;transferFee+=line.fee;transferOrders+=line.orders;}
    else if(line.kind!=='cash'&&(line.kind!=='unknown'||line.processor)) {
      // Solo las órdenes con comisión conocida: las que no la tienen no se pueden comparar.
      feeSales+=line.knownSales;fee+=line.fee;feeOrders+=line.knownOrders;
    }
  }
  const transferRateKnown=transferKnownSales>0;
  return {
    feeSales:round2(feeSales),feeRate:feeSales>0?fee/feeSales:0,feeOrders,
    transferSales:round2(transferSales),transferOrders,transferRateKnown,
    transferFeeRate:transferRateKnown?transferFee/transferKnownSales:Math.max(0,transferFeeOverride??0),
    taxRate:sales>0?taxes/sales:0,costRate:sales>0?costs/sales:0,ticket:orders?sales/orders:0,
  };
}

export function transferDiscountResult(input:TransferInput,scenario:TransferScenario) {
  const d=clamp01(scenario.discount),s=clamp01(scenario.share);
  const fc=input.feeRate,ft=input.transferFeeRate,t=input.taxRate,k=1-ft-t;
  const moved=input.feeSales*s;
  const gainFromMoved=moved*((1-d)*k-(1-fc-t));
  const costOnExisting=input.transferSales*d*k;
  // Ventas nuevas por transferencia (con el descuento) que harían falta para no perder.
  const net=gainFromMoved-costOnExisting,fromNew=(input.ticket||0)*((1-d)*k-(input.costRate||0));
  const newSales=net<-0.005?fromNew>0?Math.ceil(-net/fromNew-1e-9):null:0;
  return {moved:round2(moved),gainFromMoved:round2(gainFromMoved),costOnExisting:round2(costOnExisting),net:round2(net),newSales,breakEven:transferBreakEven(input,s)};
}

// El descuento más alto que no te hace perder plata (0 si la transferencia no es más barata). null si no hay base.
export function transferBreakEven(input:TransferInput,share:number):number|null {
  const s=clamp01(share),fc=input.feeRate,ft=input.transferFeeRate,k=1-ft-input.taxRate;
  const moved=input.feeSales*s,base=moved+input.transferSales;
  // Si nadie se pasa no hay nada que equilibrar: sin mensaje (antes decía, mal, que la transferencia no conviene).
  if(!(base>0)||!(k>0)||!(moved>0))return null;
  if(fc<=ft)return 0;
  return Math.min(1,moved*(fc-ft)/(k*base));
}

function clamp01(value:number) { return Number.isFinite(value)?Math.min(1,Math.max(0,value)):0; }

// ── Lo que hay que saber ──────────────────────────────────────────────────────────────────────
export type PaymentInsight={tone:'amber'|'green'|'red'|'neutral';kind:'cheapest'|'negative'|'missing';label:string;rate?:number;amount?:number;orders?:number;total?:number};

const MIN_ORDERS=5;
export function paymentInsights(lines:PaymentLine[],channel:string|null):PaymentInsight[] {
  const selected=lines.filter(line=>channel===null||line.channel===channel);
  const out:PaymentInsight[]=[];
  const {rows:methods,total}=paymentTable(selected,{channel:null,by:'medio'});
  const meli=channel==='mercadolibre';
  // Filas que pierden plata antes de publicidad.
  const negative=methods.filter(row=>row.knownOrders>0&&row.keep<0).sort((a,b)=>a.keep-b.keep)[0];
  if(negative)out.push({tone:'red',kind:'negative',label:negative.label+(negative.note?` ${negative.note}`:''),amount:negative.keep,orders:negative.knownOrders});
  // El cobro más barato, con al menos 2 medios para comparar. Sin conclusiones con pocas ventas o con
  // comisiones que en su mayoría son estimadas.
  const comparable=methods.filter(row=>row.feeRate!==null&&row.missingOrders===0&&row.kind!=='unknown');
  // En Mercado Libre la tienda no elige cómo le pagan: no se sugiere mostrar un medio primero.
  if(comparable.length>1&&!meli) {
    // Una venta suelta entre cientos no decide; pero un medio con peso y pocas ventas sí frena la conclusión.
    const cheapest=comparable.filter(row=>row.orders>=MIN_ORDERS||row.orders>=total.orders*0.05).sort((a,b)=>a.feeRate!-b.feeRate!||b.sales-a.sales)[0];
    if(cheapest&&cheapest.orders>=MIN_ORDERS&&cheapest.estimatedOrders*2<=cheapest.knownOrders&&(total.estimatedOrders-cheapest.estimatedOrders)*2<=total.knownOrders-cheapest.knownOrders)out.push({tone:'green',kind:'cheapest',label:cheapest.label+(cheapest.note?` ${cheapest.note}`:''),rate:cheapest.feeRate!,orders:cheapest.orders,total:total.orders});
  }
  if(total.missingOrders>0)out.push({tone:'neutral',kind:'missing',label:'Falta la comisión',orders:total.missingOrders,total:total.orders,amount:total.missingSales});
  return out;
}

// Comisiones que ya restó la ganancia, según quién las cobró. Suma exactamente lo mismo que el renglón
// «Comisiones» del panel (sin los locales físicos); estimated es la parte que no informó la plataforma.
export function commissionParts(orders:PaymentOrder[]) {
  const parts=new Map<string,{label:string;amount:number;estimated:number}>();
  for(const order of orders) {
    if(!order.commission)continue;
    const processor=paymentProcessor(order.provider,order.paymentMethod),label=processor||'Cobros directos';
    const part=parts.get(label)||{label,amount:0,estimated:0};
    part.amount+=order.commission;
    if(!REAL_SOURCES.has(order.commissionSource))part.estimated+=order.commission;
    parts.set(label,part);
  }
  return [...parts.values()].sort((a,b)=>b.amount-a.amount);
}
