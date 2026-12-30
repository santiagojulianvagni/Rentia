// Canales propios (provider directa_<tipo> o directa_<tipo>_<número>): el nombre que les puso la tienda y, si no se
// conoce, el del tipo.
const DIRECT_LABELS:Record<string,string>={whatsapp:'WhatsApp',instagram:'Instagram',local:'Venta en local',mayorista:'Mayorista',showroom:'Showroom',feria:'Feria o evento',revendedores:'Revendedores',otro:'Venta directa'};
let ownNames:Record<string,string>={};
// Solo en el navegador, donde hay una sola tienda: el servidor pone los nombres con listChannels de cada cuenta.
export function setChannelNames(names:Record<string,string>|undefined) {if(typeof window!=='undefined')ownNames=names||{};}
const isOwn=(provider:string)=>provider.startsWith('directa_');
// Vende en persona (local, por mayor, feria…): la publicidad online no va con sus ventas.
export const isOfflineChannel=(provider:string)=>isOwn(provider)&&!['whatsapp','instagram','otro'].includes(provider.slice(8).split('_')[0]);
export function salesChannelLabel(provider:string) {
  if(isOwn(provider))return ownNames[provider]||DIRECT_LABELS[provider.slice(8).split('_')[0]]||'Venta directa';
  return provider==='tiendanube'?'Tiendanube':provider==='shopify'?'Shopify':provider==='mercadolibre'?'Mercado Libre':provider==='external'?'Facturación externa':'Otro canal';
}

export type SalesChannelTotals={provider:string;orders:number;revenue:number;productCost:number;shipping:number;commissions:number;taxes:number;additional:number;completeOrders:number;coveredProfit:number;refundLoss:number;refundPending:number;refundOrders:number;renewals?:number};
export function emptySalesChannel(provider:string):SalesChannelTotals {
  return {provider,orders:0,revenue:0,productCost:0,shipping:0,commissions:0,taxes:0,additional:0,completeOrders:0,coveredProfit:0,refundLoss:0,refundPending:0,refundOrders:0};
}

// Never attribute Meta's spend to a sales channel without attribution data.
// It is deducted only in the combined dashboard result.
export function salesChannels(totals:Iterable<SalesChannelTotals>,integrations:Array<{provider:string;status:string}>) {
  const channels=new Map(Array.from(totals,row=>[row.provider,row]));
  for(const integration of integrations) {
    if(['tiendanube','shopify','mercadolibre'].includes(integration.provider)&&['authorized','connected'].includes(integration.status)&&!channels.has(integration.provider))channels.set(integration.provider,emptySalesChannel(integration.provider));
  }
  return [...channels.values()].map(row=>{
    const costCoverage=row.completeOrders===row.orders;
    // Incomplete orders must not hide the confirmed contribution of the rest,
    // or inflate it by assuming that an unknown cost is zero.
    return {...row,provider:row.provider,label:salesChannelLabel(row.provider),orders:row.orders,revenue:row.revenue,netRevenue:row.revenue-row.shipping-row.commissions-row.taxes,profit:costCoverage||row.completeOrders>0?row.coveredProfit-(row.refundLoss||0):null,aov:row.orders?row.revenue/row.orders:0,costCoverage,completeOrders:row.completeOrders,pendingOrders:row.orders-row.completeOrders};
  });
}

export function orderReturnNeedsReview(order:{payment_status:string}) {
  return ['refunded','partially_refunded','charged_back'].includes(order.payment_status);
}

// Cómo cuenta cada orden, con el mismo criterio que el resumen (solo suman las cobradas):
// - counted: cobrada; suma venta, costos y ganancia.
// - refund: reembolso o contracargo; va aparte, como pérdida (o por conciliar).
// - not-concreted: anulada, cancelada, rechazada, vencida o abandonada.
// - unpaid: todavía no se cobró (pendiente, en proceso, autorizada…); no suma costos ni ganancia.
export type OrderCounting='counted'|'refund'|'not-concreted'|'unpaid';
const NOT_CONCRETED=['voided','cancelled','canceled','rejected','expired','abandoned'];
export function orderCounting(order:{payment_status:string;status?:string|null}):OrderCounting {
  const payment=String(order.payment_status||'').toLowerCase(),status=String(order.status||'').toLowerCase();
  if(orderReturnNeedsReview({payment_status:payment}))return 'refund';
  if(NOT_CONCRETED.includes(payment)||status==='cancelled'||status==='canceled')return 'not-concreted';
  return payment==='paid'?'counted':'unpaid';
}
