// Simulador de lanzamiento: cuánto deja un producto nuevo (o un combo) antes de subirlo.
// Las tasas salen de las ventas reales del canal en los últimos 60 días: comisiones (que ya
// incluyen las cuotas que la tienda suele ofrecer), impuestos, otros costos variables y el envío
// promedio por orden. Lo que la persona carga: precio, costo, descuento y recargo por cuotas.
// Mercado Libre no usa promedios: usa la tarifa oficial de una publicación parecida (MeliPriceSide).

import type { MeliPriceSide } from './meli-price-calc';
import { CREDIT_KINDS, type PaymentLine } from './payment-costs';
import { isOfflineChannel } from './sales-channels';

export type ChannelRates={commissionRate:number;taxRate:number;otherRate:number;shippingPerOrder:number;marginBeforeAds:number|null;orders:number};
export type ChannelInput={orders:number;revenue:number;commissions?:number;taxes?:number;additional?:number;shipping?:number;profitBeforeAds?:number|null};
// adCost: publicidad por venta (0 = sin contar publicidad).
export type SimulationInput={price:number;unitCost:number;discount:number;freeShipping:boolean;installmentSurcharge:number;adCost?:number};
export type SimulationLine={key:string;label:string;amount:number};

const rate=(value:number|undefined,revenue:number)=>revenue>0?Math.max(0,Number(value||0))/revenue:0;

export function channelRates(row:ChannelInput|null|undefined):ChannelRates|null {
  if(!row||row.orders<=0||row.revenue<=0)return null;
  return {
    commissionRate:rate(row.commissions,row.revenue),taxRate:rate(row.taxes,row.revenue),otherRate:rate(row.additional,row.revenue),
    shippingPerOrder:Math.max(0,Number(row.shipping||0))/row.orders,
    marginBeforeAds:row.profitBeforeAds===null||row.profitBeforeAds===undefined?null:row.profitBeforeAds/row.revenue,orders:row.orders,
  };
}

const share=(percent:number)=>1-Math.min(0.95,Math.max(0,percent)/100);
export const finalPrice=(input:Pick<SimulationInput,'price'|'discount'>)=>Math.max(0,input.price)*share(input.discount);

// Resultado común a todos los canales: ganancia por venta antes y después de la publicidad.
function outcome(price:number,lines:SimulationLine[],adCost:number,marginBeforeAds:number|null) {
  const profit=lines.reduce((sum,line)=>sum+line.amount,price),margin=price>0?profit/price:null,ads=Math.max(0,adCost);
  return {
    price,profit,margin,ads,profitAfterAds:profit-ads,marginAfterAds:price>0?(profit-ads)/price:null,
    maxCpa:profit>0?profit:0,
    breakEvenRoas:profit>0?price/profit:null,
    vsAverage:margin!==null&&marginBeforeAds!==null?margin-marginBeforeAds:null,
    lines,
  };
}
export type SimulationResult=ReturnType<typeof outcome>;

export function simulateLaunch(input:SimulationInput,rates:ChannelRates):SimulationResult {
  const price=finalPrice(input);
  const commission=price*rates.commissionRate,installments=price*Math.max(0,input.installmentSurcharge)/100;
  const taxes=price*rates.taxRate,other=price*rates.otherRate;
  const shipping=input.freeShipping?rates.shippingPerOrder:0;
  const product=Math.max(0,input.unitCost);
  return outcome(price,[
      {key:'product',label:'Costo del producto',amount:-product},
      {key:'commission',label:'Comisiones de plataforma y de pago',amount:-commission},
      ...(installments?[{key:'installments',label:'Recargo por cuotas sin interés',amount:-installments}]:[]),
      {key:'taxes',label:'Impuestos',amount:-taxes},
      ...(other?[{key:'other',label:'Otros costos variables',amount:-other}]:[]),
      ...(shipping?[{key:'shipping',label:'Envío gratis (promedio)',amount:-shipping}]:[]),
    ],input.adCost||0,rates.marginBeforeAds);
}

// Mercado Libre: la tarifa oficial de una publicación parecida, cotizada al precio final.
export function simulateMeliLaunch(input:SimulationInput,side:MeliPriceSide,rates:Pick<ChannelRates,'taxRate'|'otherRate'|'marginBeforeAds'>):SimulationResult {
  const price=finalPrice(input),taxes=price*rates.taxRate,other=price*rates.otherRate,fixed=side.fixedFee;
  return outcome(price,[
    {key:'product',label:'Costo del producto',amount:-Math.max(0,input.unitCost)},
    {key:'commission',label:`Cargo por venta${side.percentage!==null?` (${String(side.percentage).replace('.',',')} %)`:''}`,amount:-Math.max(0,side.saleFee-fixed)},
    ...(fixed?[{key:'fixed',label:'Costo fijo por unidad',amount:-fixed}]:[]),
    {key:'taxes',label:'Impuestos',amount:-taxes},
    ...(other?[{key:'other',label:'Otros costos variables',amount:-other}]:[]),
    ...(side.freeShipping?[{key:'shipping',label:side.mandatoryFree?'Envío gratis que pagás (obligatorio)':'Envío gratis que pagás',amount:-side.shipping}]:[]),
  ],input.adCost||0,rates.marginBeforeAds);
}

// Precio de lista que hace falta para ganar un margen dado, con el mismo descuento, costos y publicidad.
const listPrice=(fixed:number,keep:number,discount:number)=>keep>0?Math.ceil(fixed/(keep*share(discount))/100)*100:null;
export function priceForMargin(target:number,input:SimulationInput,rates:ChannelRates):number|null {
  const keep=1-rates.commissionRate-rates.taxRate-rates.otherRate-Math.max(0,input.installmentSurcharge)/100-target;
  return listPrice(Math.max(0,input.unitCost)+(input.freeShipping?rates.shippingPerOrder:0)+Math.max(0,input.adCost||0),keep,input.discount);
}

// En Mercado Libre la tarifa cambia con el precio (costo fijo, envío obligatorio): se calcula con la tarifa de un
// precio, se vuelve a pedir la del precio nuevo y se repite hasta que coincidan. null = con esos costos no se llega.
export async function meliPriceForMargin(target:number,input:SimulationInput,rates:Pick<ChannelRates,'taxRate'|'otherRate'>,start:MeliPriceSide,quote:(price:number)=>Promise<MeliPriceSide>):Promise<number|null> {
  const priceWith=(side:MeliPriceSide)=>{
    const percent=side.price>0?Math.max(0,side.saleFee-side.fixedFee)/side.price:0;
    return listPrice(Math.max(0,input.unitCost)+side.fixedFee+side.shipping+Math.max(0,input.adCost||0),1-percent-rates.taxRate-rates.otherRate-target,input.discount);
  };
  let side=start,best:number|null=null;
  for(let step=0;step<4;step++) {
    const price=priceWith(side);
    if(price===null)return best;
    const next=await quote(Math.round(finalPrice({price,discount:input.discount})*100)/100);
    const real=priceWith(next);
    if(real===null)return best;
    if(real<=price)best=Math.min(best??price,price); // con la tarifa de ese precio alcanza
    if(Math.abs(real-price)<=100)return best??real;
    side=next;
  }
  return best;
}

// Cómo pagan: lo que la tienda pagó de comisión de verdad con cada forma de pago (Medios de pago).
export type PayOption={key:string;label:string;rate:number;orders:number};
export function payOptions(lines:PaymentLine[],channel:string):PayOption[] {
  const groups=new Map<string,{label:string;order:number;fee:number;sales:number;orders:number}>();
  for(const line of lines) {
    if(line.channel!==channel||!line.knownOrders||!(line.knownSales>0))continue;
    const direct=line.kind==='transfer'||line.kind==='cash';
    if(!direct&&(line.installments===null||(line.installments>1&&!CREDIT_KINDS.includes(line.kind))))continue;
    const key=direct?'transfer':String(line.installments),label=direct?'Transferencia o efectivo':line.installments===1?'1 pago':`${line.installments} cuotas`;
    const group=groups.get(key)||{label,order:direct?0:line.installments!,fee:0,sales:0,orders:0};
    group.fee+=line.fee;group.sales+=line.knownSales;group.orders+=line.knownOrders;groups.set(key,group);
  }
  return [...groups].sort((a,b)=>a[1].order-b[1].order).map(([key,group])=>({key,label:group.label,rate:group.fee/group.sales,orders:group.orders}));
}

// Con pocas ventas un promedio no dice nada: no compite por «Te deja más».
export const MIN_ORDERS=5;
export function bestChannel(rows:Array<{provider:string;profit:number;reliable:boolean}>):string|null {
  const reliable=rows.filter(row=>row.reliable);
  return reliable.length<2?null:reliable.reduce((best,row)=>row.profit>best.profit?row:best).provider;
}

// Publicidad por venta de los últimos 60 días: la de Mercado Libre va con sus ventas y el resto con las de la
// tienda online, WhatsApp e Instagram. Lo que se vende en persona no lleva publicidad, y una renovación de suscripción tampoco.
export function adCostPerSale(provider:string,metrics:{totalAdSpend?:number;meliAdSpend?:number},channels:Array<{provider:string;orders:number;renewals?:number}>):number {
  const count=(match:(provider:string)=>boolean)=>channels.reduce((sum,row)=>sum+(match(row.provider)?row.orders-(row.renewals||0):0),0);
  const meli=Math.max(0,metrics.meliAdSpend||0),online=(name:string)=>name!=='mercadolibre'&&!isOfflineChannel(name);
  if(!online(provider)&&provider!=='mercadolibre')return 0;
  const orders=provider==='mercadolibre'?count(name=>name==='mercadolibre'):count(online);
  return orders?(provider==='mercadolibre'?meli:Math.max(0,(metrics.totalAdSpend||0)-meli))/orders:0;
}

// El lanzamiento completo: cuánto se invierte y con cuántas unidades se recupera. La mercadería ya está pagada en
// la inversión, así que cada venta devuelve lo que queda más el costo de esa unidad.
export function launchPlan(plan:{units:number;extra:number},unitCost:number,profitAfterAds:number) {
  const units=Math.max(0,Math.floor(plan.units)),extra=Math.max(0,plan.extra),investment=units*Math.max(0,unitCost)+extra,perSale=profitAfterAds+Math.max(0,unitCost);
  const recover=investment>0&&perSale>0?Math.ceil(investment/perSale-1e-9):null;
  return {investment,recover:recover!==null&&recover<=units?recover:null,total:units*profitAfterAds-extra};
}

// Cambiar un precio: cuántas ventas menos se aguantan (o cuántas más hacen falta) para ganar lo mismo.
export function salesToMatch(before:number,after:number,units:number):{kind:'fewer'|'more';percent:number;units:number|null}|null {
  if(!(before>0)||!(after>0)||Math.abs(before-after)<1)return null;
  return {kind:after>before?'fewer':'more',percent:Math.abs(before/after-1),units:units>0?Math.ceil(units*before/after-1e-9):null};
}

// La venta promedio de la tienda puede llevar varias unidades: el envío y la publicidad se pagan una sola vez, así
// que calcular de a una hace parecer que se pierde más. null = la venta promedio es de una unidad (o no se sabe).
export function usualUnits(row:Pick<ChannelInput,'orders'|'revenue'>|null|undefined,price:number):number|null {
  if(!row||row.orders<MIN_ORDERS||!(price>0))return null;
  const units=Math.round(row.revenue/row.orders/price);
  return units>=2&&units<=10?units:null;
}
