import { estimatePagoNubeFee } from './pago-nube-fees';
import { learnedPagoNubeFee, type LearnedFee } from './pago-nube-learned';
import { channelCostAt, type ChannelCosts } from './channel-costs';
import { taxPercentAt, type TaxPeriod } from './tax-setup';

export type CostRule={id:number;category:'commission'|'additional';name:string;match_value:string|null;calculation:'hybrid'|'fixed_monthly'|'percentage_revenue'|'per_order';amount:number;percentage:number;starts_at:string|null;ends_at:string|null;enabled:number};
export type CostSettings={shipping_cost_ars:number;shipping_mode:string;commission_percent:number;tax_percent:number;tiendanube_plan_name?:string|null;pago_nube_plan_override?:string|null;pago_nube_payout_days?:number|null;tax_history?:TaxPeriod[]|null;tax_zero_confirmed?:boolean;pago_nube_learned?:LearnedFee[]|null;channel_costs?:ChannelCosts|null;learned?:LearnedCosts|null};
// Lo que costaron de verdad las últimas ventas: el envío por tienda y la comisión (de 0 a 1) por medio de pago.
export type LearnedCosts={shipping:Record<string,number>;commissions:Record<string,number>};
export type CostOrder={provider?:string;total:number;currency?:string|null;payment_method?:string|null;payment_type?:string|null;payment_installments?:number|null;source_shipping_cost?:number|null;source_commission_cost?:number|null;mp_commission_cost?:number|null;manual_commission_cost?:number|null;source_created_at:string};

export const RECENT_AVERAGE='Promedio de tus últimas ventas';
function normalized(value:string|null|undefined) { return (value||'').trim().toLocaleLowerCase('es'); }
const DAY_MS=24*60*60*1000;
// Una fecha sin hora es un día argentino: empieza a las 03:00 UTC y termina cuando empieza el siguiente.
function dateValue(value:string|null,edge:'start'|'end') { if (!value) return edge==='start'?-Infinity:Infinity;const day=value.length===10,parsed=new Date(day?`${value}T03:00:00.000Z`:value).getTime();return Number.isFinite(parsed)?(day&&edge==='end'?parsed+DAY_MS:parsed):(edge==='start'?-Infinity:Infinity); }

export function ruleIsActive(rule:CostRule,date:string|Date) {
  if (!Number(rule.enabled)) return false;
  const timestamp=new Date(typeof date==='string'&&date.length===10?`${date}T15:00:00.000Z`:date).getTime();
  return timestamp>=dateValue(rule.starts_at,'start')&&timestamp<dateValue(rule.ends_at,'end');
}

// Los costos que la tienda le suma a cada venta: la caja, la bolsa (un monto por venta) o un % de la venta.
// match_value, si está, es el canal en el que se suman.
export function orderExtras(order:{provider?:string;total:number;source_created_at:string},rules:CostRule[]) {
  const channel=String(order.provider||'').startsWith('directa_')?'directa':order.provider;
  let sum=0;
  for(const rule of rules) {
    if(rule.category!=='additional'||rule.calculation==='fixed_monthly'||rule.match_value&&rule.match_value!==channel||!ruleIsActive(rule,order.source_created_at))continue;
    sum+=rule.calculation==='per_order'?Number(rule.amount||0):Number(order.total||0)*Number(rule.percentage||0)/100;
  }
  return sum;
}

export function calculateOrderCosts(order:CostOrder,settings:CostSettings,rules:CostRule[]) {
  const total=Number(order.total||0);
  const marketplace=order.provider==='mercadolibre';
  // Venta directa cargada a mano: el envío es el que informó la tienda (o ninguno), nunca el promedio.
  const direct=String(order.provider||'').startsWith('directa_');
  const actualShipping=order.source_shipping_cost===null||order.source_shipping_cost===undefined?null:Number(order.source_shipping_cost);
  const own=channelCostAt(settings,order.provider||'',order.source_created_at);
  const useActual=(marketplace||direct||own.shipping!=='always')&&actualShipping!==null&&Number.isFinite(actualShipping)&&actualShipping>=0;
  // Sin el dato real: el promedio de las últimas ventas de esa tienda, el monto que cargó o nada si no paga envíos.
  const averageShipping=settings.learned?.shipping[order.provider||'']??null;
  const shipping=useActual?Math.max(0,actualShipping):marketplace||direct||own.shipping==='none'?0:own.shipping==='auto'?averageShipping??0:own.amount;
  const method=normalized(order.payment_method);
  const commissionRule=rules.find(rule=>rule.category==='commission'&&ruleIsActive(rule,order.source_created_at)&&method&&normalized(rule.match_value)&&method.includes(normalized(rule.match_value)));
  // Con Mercado Pago conectado, lo que cobró de verdad por esta venta: gana sobre lo que informa la tienda,
  // que en estos cobros junta la comisión con las retenciones de impuestos.
  const mercadoPagoFee=marketplace||order.mp_commission_cost===null||order.mp_commission_cost===undefined?null:Number(order.mp_commission_cost);
  const hasMercadoPagoFee=mercadoPagoFee!==null&&Number.isFinite(mercadoPagoFee)&&mercadoPagoFee>=0;
  const reported=order.source_commission_cost===null||order.source_commission_cost===undefined?null:Number(order.source_commission_cost);
  const actualCommission=hasMercadoPagoFee?mercadoPagoFee:reported;
  const hasActualCommission=actualCommission!==null&&Number.isFinite(actualCommission)&&actualCommission>=0;
  const manualCommission=order.manual_commission_cost===null||order.manual_commission_cost===undefined?null:Number(order.manual_commission_cost);
  const hasManualCommission=manualCommission!==null&&Number.isFinite(manualCommission)&&manualCommission>=0;
  const waiting=!marketplace&&!hasActualCommission&&!hasManualCommission;
  // Mientras no llega el cargo real: lo que Pago Nube ya cobró por ese medio y esas cuotas; si no hay, la tarifa pública.
  const learnedCommission=waiting?learnedPagoNubeFee({total,currency:order.currency||'ARS',gateway:order.payment_method,paymentType:order.payment_type,installments:order.payment_installments},settings.pago_nube_learned):null;
  const ownNube=/pago[-_ ]?nube|nuvem[-_ ]?pago/.test(method),averageCommission=waiting&&!ownNube?settings.learned?.commissions[method]??null:null;
  const estimatedCommission=!waiting?null:learnedCommission??estimatePagoNubeFee({total,currency:order.currency||'ARS',gateway:order.payment_method,paymentType:order.payment_type,installments:order.payment_installments,planName:settings.pago_nube_plan_override||settings.tiendanube_plan_name,payoutDays:settings.pago_nube_payout_days});
  const commissions=hasActualCommission?actualCommission:hasManualCommission?manualCommission:marketplace?0:estimatedCommission!==null?estimatedCommission:commissionRule?total*Number(commissionRule.percentage||0)/100+Number(commissionRule.amount||0):averageCommission!==null?total*averageCommission:total*own.percent/100;
  // El % que valía el día de la venta: con «Solo desde hoy», las anteriores mantienen el suyo.
  const taxes=total*taxPercentAt(Number(settings.tax_percent||0),settings.tax_history,order.source_created_at)/100;
  const commissionSource=hasActualCommission?(marketplace?'Mercado Libre · tarifa de venta informada':hasMercadoPagoFee?'Mercado Pago · cargo informado':'Tiendanube · cargo informado'):hasManualCommission?'Costo exacto · cargado por la tienda':marketplace?'Mercado Libre · cargo pendiente':learnedCommission!==null?'Pago Nube · calculada con lo que ya te cobró':estimatedCommission!==null?'Pago Nube · calculada con tarifa pública':commissionRule?.name||(averageCommission!==null?RECENT_AVERAGE:own.percent>0?'Promedio general':'Sin costo de pago informado');
  return {shipping,commissions,taxes,shippingSource:useActual?'real':marketplace?'pendiente':direct?'promedio':own.shipping==='none'?'sin_envio':own.shipping==='auto'&&averageShipping===null?'falta':'promedio',commissionSource,additional:orderExtras(order,rules)};
}

// Los fijos mensuales (alquiler, sueldos, suscripciones) son del negocio y no se cargan a ninguna orden ni
// producto: se restan una sola vez en la ganancia total. Lo que se suma a cada venta sale de orderExtras.
export function calculateFixedCosts(days:number,rules:CostRule[],periodEnd=new Date()) {
  return rules.reduce((sum,rule)=>sum+fixedShare(rule,days,periodEnd),0);
}

// Los mismos costos fijos, uno por uno: la suma es calculateFixedCosts. Un gasto que cambió de monto es uno solo.
export function fixedCostRows(days:number,rules:CostRule[],periodEnd=new Date()) {
  const rows=new Map<number,{name:string;amount:number}>();
  for(const rule of rules){const amount=fixedShare(rule,days,periodEnd),row=rows.get(rule.id);if(amount>0)rows.set(rule.id,{name:rule.name,amount:(row?.amount||0)+amount});}
  return [...rows.values()];
}

// Un gasto mensual repartido por los días reales de cada mes (diciembre tiene 31, febrero 28 o 29),
// igual que en Cashflow: un mes completo suma exactamente el monto mensual.
// Los meses se cortan en hora de Argentina (UTC−3): el 1 de noviembre empieza a las 03:00 UTC.
export function prorateMonthly(amount:number,startMs:number,endMs:number) {
  const dayMs=24*60*60*1000,offset=3*60*60*1000;let total=0,cursor=startMs-offset;endMs-=offset;
  while (cursor<endMs) {
    const date=new Date(cursor),monthStart=Date.UTC(date.getUTCFullYear(),date.getUTCMonth(),1),next=Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+1,1);
    const days=(next-monthStart)/dayMs,until=Math.min(endMs,next);
    total+=amount*((until-cursor)/dayMs)/days;cursor=until;
  }
  return total;
}

function fixedShare(rule:CostRule,days:number,periodEnd:Date) {
  if(rule.category!=='additional'||rule.calculation!=='fixed_monthly'||!Number(rule.enabled))return 0;
  const end=periodEnd.getTime(),from=Math.max(end-days*DAY_MS,dateValue(rule.starts_at,'start')),to=Math.min(end,dateValue(rule.ends_at,'end'));
  return to>from?prorateMonthly(Number(rule.amount||0),from,to):0;
}
