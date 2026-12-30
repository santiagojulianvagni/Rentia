import type { CalculatedOrder } from './order-calculations';
import { RECENT_AVERAGE } from './cost-engine';
import { feeStatus, paymentKind, paymentProcessor } from './payment-costs';

// De dónde salió cada costo, canal por canal: lo que llegó solo, lo que se calculó y lo que falta.
export type CostCount={real:number;estimated:number;missing:number;total:number};
// how: con qué se calculó la comisión de las ventas que no la traen (la del medio, el promedio, el % general).
export type MethodCost={method:string;orders:number;revenue:number;cost:number;counts:CostCount;how:'propia'|'promedio'|'general'|'tarifa'|null;direct:boolean};
export type ChannelOverview={provider:string;orders:number;revenue:number;shipping:CostCount;commissions:CostCount;extras:number;taxes:number;methods:MethodCost[]};

const empty=():CostCount=>({real:0,estimated:0,missing:0,total:0});
const channelKey=(provider:string)=>provider.startsWith('directa_')?'directa':provider;

export function costOverview() {
  const channels=new Map<string,ChannelOverview&{byMethod:Map<string,MethodCost>}>();
  return {
    add(order:CalculatedOrder) {
      if(order.payment_status!=='paid'||order.status==='cancelled')return;
      const provider=channelKey(order.provider),row=channels.get(provider)||{provider,orders:0,revenue:0,shipping:empty(),commissions:empty(),extras:0,taxes:0,methods:[],byMethod:new Map<string,MethodCost>()};
      const total=Number(order.total||0),source=order.shipping_source,method=String(order.payment_method||'').trim(),type=order.payment_type?String(order.payment_type):null;
      row.orders++;row.revenue+=total;row.extras+=order.additional_cost;row.taxes+=order.tax_cost;
      row.shipping[source==='pendiente'||source==='falta'?'missing':source==='promedio'&&provider!=='directa'?'estimated':'real']++;row.shipping.total+=order.shipping_cost;
      const status=feeStatus(order.commission_source,paymentKind(type,method||null),paymentProcessor(order.provider,method||null)),count=status!=='direct'?status:order.commission_cost>0?'estimated':'real';
      row.commissions[count]++;row.commissions.total+=order.commission_cost;
      const key=method.toLowerCase(),item=row.byMethod.get(key)||{method,orders:0,revenue:0,cost:0,counts:empty(),how:null,direct:true};
      item.orders++;item.revenue+=total;item.cost+=order.commission_cost;item.counts[count]++;item.counts.total+=order.commission_cost;if(status!=='direct'||count!=='real')item.direct=false;
      if(count==='estimated')item.how=order.commission_source===RECENT_AVERAGE?'promedio':order.commission_source==='Promedio general'?'general':order.commission_source.startsWith('Pago Nube · calculada')?'tarifa':'propia';
      row.byMethod.set(key,item);channels.set(provider,row);
    },
    done:():ChannelOverview[]=>[...channels.values()].map(({byMethod,...row})=>({...row,methods:[...byMethod.values()].sort((a,b)=>b.orders-a.orders)})).sort((a,b)=>b.orders-a.orders),
  };
}
