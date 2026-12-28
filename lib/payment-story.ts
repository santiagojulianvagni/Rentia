// Medios de pago, lo que se cuenta arriba de las tablas: qué parte de la venta se va en comisiones y qué la
// cambió, cuánto cuestan las cuotas en plata y qué procesador cobra menos por el mismo medio. Cálculos puros
// sobre las líneas de lib/payment-costs.ts.
import { CREDIT_KINDS, KIND_LABELS, channelLabel, installmentsLabel, type PaymentKind, type PaymentLine } from './payment-costs';

// Con menos ventas que esto, un porcentaje es una pista y no una conclusión.
export const FEW_ORDERS=5;
const inChannel=(lines:PaymentLine[],channel:string|null)=>lines.filter(line=>channel===null||line.channel===channel);

// «Tarjeta de crédito en 6 cuotas por Pago Nube». Mercado Libre va entero: ahí la tienda no elige el medio.
export function lineName(line:Pick<PaymentLine,'kind'|'installments'|'processor'|'method'|'channel'>) {
  if(line.channel==='mercadolibre')return 'Mercado Libre';
  const other=line.kind==='other'||line.kind==='unknown';
  const base=other?line.processor||line.method||KIND_LABELS.unknown:KIND_LABELS[line.kind];
  const plan=CREDIT_KINDS.includes(line.kind)&&line.installments!==null?` en ${installmentsLabel(line.installments)}`:'';
  return `${base}${plan}${!other&&line.processor&&!base.includes(line.processor)?` por ${line.processor}`:''}`;
}

type Group={name:string;orders:number;sales:number;fee:number};
function groups(lines:PaymentLine[]) {
  const map=new Map<string,Group>();
  for(const line of lines) {
    if(!line.knownOrders)continue;
    const name=lineName(line),item=map.get(name)||{name,orders:0,sales:0,fee:0};
    item.orders+=line.knownOrders;item.sales+=line.knownSales;item.fee+=line.fee;map.set(name,item);
  }
  return map;
}
const sum=(items:Iterable<Group>)=>{const out={orders:0,sales:0,fee:0};for(const item of items){out.orders+=item.orders;out.sales+=item.sales;out.fee+=item.fee;}return out;};

export type FeeCause={name:string;by:'share'|'rate';shareNow:number;shareBefore:number;rateNow:number;rateBefore:number};
export type FeeStory={orders:number;fee:number;rate:number;estimatedFee:number;estimatedOrders:number;before:number|null;few:boolean;cause:FeeCause|null};

// Qué parte de lo vendido se fue en comisiones, contra el período anterior. La causa es el medio que más
// movió el promedio: lo que aporta cada uno es parte × (su tasa − la tasa anterior), y todos suman el cambio.
export function feeStory(now:PaymentLine[],before:PaymentLine[]|null,channel:string|null):FeeStory|null {
  const lines=inChannel(now,channel),current=groups(lines),total=sum(current.values());
  if(!(total.sales>0))return null;
  const past=before?groups(inChannel(before,channel)):new Map<string,Group>(),old=sum(past.values());
  const rate=total.fee/total.sales,rateBefore=old.sales>0?old.fee/old.sales:null;
  const few=total.orders<FEW_ORDERS||rateBefore!==null&&old.orders<FEW_ORDERS;
  let cause:FeeCause|null=null;
  if(rateBefore!==null&&!few&&Math.abs(rate-rateBefore)>=0.003) {
    let best=0;
    for(const name of new Set([...current.keys(),...past.keys()])) {
      const a=current.get(name),b=past.get(name);
      const shareNow=a?a.sales/total.sales:0,shareBefore=b?b.sales/old.sales:0;
      const rateNow=a?a.fee/a.sales:b!.fee/b!.sales,rateWas=b?b.fee/b.sales:rateNow;
      const effect=(shareNow*(rateNow-rateBefore)-shareBefore*(rateWas-rateBefore))*Math.sign(rate-rateBefore);
      if(effect<=best)continue;
      best=effect;
      const byRate=Math.abs((rateNow-rateWas)*(shareNow+shareBefore)/2),byShare=Math.abs((shareNow-shareBefore)*((rateNow+rateWas)/2-rateBefore));
      cause={name,by:byRate>byShare?'rate':'share',shareNow,shareBefore,rateNow,rateBefore:rateWas};
    }
  }
  return {orders:total.orders,fee:total.fee,rate,before:rateBefore,few,cause,
    estimatedFee:lines.reduce((value,line)=>value+line.estimatedFee,0),estimatedOrders:lines.reduce((value,line)=>value+line.estimatedOrders,0)};
}

// ── Cuánto te cuestan las cuotas ──────────────────────────────────────────────────────────────
// Lo que cobraron de más por las ventas en cuotas, contra lo que el mismo procesador cobra por una tarjeta
// de crédito en 1 pago. Si no hubo ventas en 1 pago con ese procesador, no hay contra qué comparar.
export type InstallmentPlan={processor:string|null;channel:string;installments:number;orders:number;sales:number;rate:number;baseRate:number;extra:number;priceUp:number|null;paidByBuyer:boolean};
export type InstallmentCost={plans:InstallmentPlan[];extra:number;sales:number;orders:number;withoutBase:string[]};

export function installmentCost(lines:PaymentLine[],channel:string|null):InstallmentCost|null {
  const cards=inChannel(lines,channel).filter(line=>CREDIT_KINDS.includes(line.kind)&&line.installments!==null&&line.knownSales>0);
  const processors=new Map<string,PaymentLine[]>();
  for(const line of cards){const key=`${line.channel==='mercadolibre'?'meli':''}|${line.processor||''}`;processors.set(key,[...(processors.get(key)||[]),line]);}
  const plans:InstallmentPlan[]=[],withoutBase:string[]=[];
  for(const group of processors.values()) {
    const add=(items:PaymentLine[])=>items.reduce((out,line)=>({orders:out.orders+line.knownOrders,sales:out.sales+line.knownSales,fee:out.fee+line.fee,taxes:out.taxes+line.taxes}),{orders:0,sales:0,fee:0,taxes:0});
    const counts=[...new Set(group.map(line=>line.installments!))].filter(count=>count>1).sort((a,b)=>a-b);
    if(!counts.length)continue;
    const base=add(group.filter(line=>line.installments===1));
    if(!(base.sales>0)){withoutBase.push(group[0].processor||channelLabel(group[0].channel));continue;}
    const baseRate=base.fee/base.sales;
    for(const installments of counts) {
      const plan=add(group.filter(line=>line.installments===installments)),rate=plan.fee/plan.sales,tax=plan.taxes/plan.sales;
      const keep=1-rate-tax;
      plans.push({processor:group[0].processor,channel:group[0].channel,installments,orders:plan.orders,sales:plan.sales,rate,baseRate,extra:plan.fee-plan.sales*baseRate,
        // Cuánto más caro tendría que ser el precio en cuotas para que quede lo mismo que en 1 pago.
        priceUp:keep>0&&rate>baseRate?(1-baseRate-tax)/keep-1:null,paidByBuyer:rate-baseRate<0.01});
    }
  }
  if(!plans.length)return withoutBase.length?{plans,extra:0,sales:0,orders:0,withoutBase}:null;
  const paid=plans.filter(plan=>!plan.paidByBuyer);
  return {plans:plans.sort((a,b)=>b.extra-a.extra),extra:paid.reduce((value,plan)=>value+plan.extra,0),sales:paid.reduce((value,plan)=>value+plan.sales,0),orders:paid.reduce((value,plan)=>value+plan.orders,0),withoutBase};
}

// ── Quién te cobra menos ──────────────────────────────────────────────────────────────────────
// El mismo medio (y las mismas cuotas) cobrado por dos procesadores. Mercado Libre no entra: ahí no se elige.
export type ProcessorOption={processor:string;orders:number;sales:number;rate:number};
export type ProcessorRow={key:string;label:string;installments:number;options:ProcessorOption[];cheapest:string|null;saving:number;few:boolean};
export type ProcessorSummary={processor:string;orders:number;sales:number;rate:number;releaseDays:number|null};
export type ProcessorComparison={processors:ProcessorSummary[];rows:ProcessorRow[];saving:number;best:string|null};

const COMPARED:PaymentKind[]=['credit','card','debit','prepaid','transfer'];
export function compareProcessors(lines:PaymentLine[],channel:string|null):ProcessorComparison|null {
  const selected=inChannel(lines,channel).filter(line=>line.channel!=='mercadolibre'&&line.processor&&line.knownSales>0);
  const names=[...new Set(selected.map(line=>line.processor!))];
  if(names.length<2)return null;
  const total=(items:PaymentLine[])=>items.reduce((out,line)=>({orders:out.orders+line.knownOrders,sales:out.sales+line.knownSales,fee:out.fee+line.fee,days:out.days+line.releaseDays,released:out.released+line.releaseOrders}),{orders:0,sales:0,fee:0,days:0,released:0});
  const processors=names.map(processor=>{const item=total(selected.filter(line=>line.processor===processor));return {processor,orders:item.orders,sales:item.sales,rate:item.fee/item.sales,releaseDays:item.released?item.days/item.released:null};}).sort((a,b)=>b.sales-a.sales);
  const rows:ProcessorRow[]=[];
  const keys=new Map(selected.filter(line=>COMPARED.includes(line.kind)&&line.installments!==null).map(line=>[`${line.kind}|${line.installments}`,line]));
  for(const [key,line] of keys) {
    const options=names.map(processor=>({processor,item:total(selected.filter(item=>item.processor===processor&&item.kind===line.kind&&item.installments===line.installments))}))
      .filter(option=>option.item.sales>0).map(({processor,item})=>({processor,orders:item.orders,sales:item.sales,rate:item.fee/item.sales})).sort((a,b)=>a.rate-b.rate);
    if(options.length<2)continue;
    const [first,second]=options,clear=second.rate-first.rate>=0.002;
    rows.push({key,installments:line.installments!,label:`${KIND_LABELS[line.kind]}${CREDIT_KINDS.includes(line.kind)?` en ${installmentsLabel(line.installments)}`:''}`,options,cheapest:clear?first.processor:null,
      saving:options.slice(1).reduce((value,option)=>value+(option.rate-first.rate)*option.sales,0),few:options.some(option=>option.orders<FEW_ORDERS)});
  }
  rows.sort((a,b)=>b.options.reduce((value,option)=>value+option.sales,0)-a.options.reduce((value,option)=>value+option.sales,0));
  // Se recomienda uno solo si gana en todo lo cobrado en 1 pago con ventas suficientes. Las cuotas no cuentan:
  // la diferencia suele ser quién paga el interés, no lo que cobra el procesador.
  const winners=new Set(rows.filter(row=>row.cheapest&&!row.few&&row.installments===1).map(row=>row.cheapest!)),best=winners.size===1?[...winners][0]:null;
  return {processors,rows,best,saving:best?rows.filter(row=>row.cheapest===best&&!row.few&&row.installments===1).reduce((value,row)=>value+row.saving,0):0};
}
