import type { CampaignProfitRow } from './campaign-profit';
import type { ArrivalNotice, PaymentNotice } from './imports';
import type { InvoicingNotice } from './invoice-list';
import type { LosingAd } from './launched-ads';
import type { MetaAccountProblem } from './meta-account-status';

// Textos de los pagos de importaciones (mismos que lib/imports.ts; acá sin importar código para que
// las alertas no carguen otros módulos).
const paymentAmount=(notice:Pick<PaymentNotice,'amount'|'currency'>)=>notice.currency==='USD'
  ?`US$ ${notice.amount.toLocaleString('es-AR',{minimumFractionDigits:Number.isInteger(notice.amount)?0:2,maximumFractionDigits:2})}`
  :`$ ${notice.amount.toLocaleString('es-AR',{maximumFractionDigits:0})}`;
const paymentDay=(date:string)=>`${date.slice(8,10)}/${date.slice(5,7)}`;
function paymentWhen(notice:Pick<PaymentNotice,'date'|'daysLeft'>) {
  if(notice.daysLeft===0)return 'hoy';
  if(notice.daysLeft===1)return 'mañana';
  return `el ${new Intl.DateTimeFormat('es-AR',{weekday:'long',timeZone:'UTC'}).format(new Date(`${notice.date}T12:00:00Z`))} ${paymentDay(notice.date)}`;
}

// Alertas del negocio: se calculan con los mismos datos que ve el panel, así que nunca
// contradicen al resumen. Los umbrales los configura cada tienda.

export type AlertSettings={marginMin:number;marginDrop:number;salesDrop:number;campaignMinSpend:number;alertEmail:boolean;weeklyEmail:boolean};
export const defaultAlertSettings:AlertSettings={marginMin:10,marginDrop:5,salesDrop:30,campaignMinSpend:0,alertEmail:false,weeklyEmail:false};

export type AlertKind='danger'|'warning'|'info'|'success';
// De qué habla la alerta y cuánto: cada cosa (una campaña, un pago, el margen) con su nivel, donde más alto
// es peor. Con esto la campanita sabe si algo ya visto empeoró de verdad (ver lib/alert-marks).
export type AlertThing={name:string;level:number};
export type BusinessAlert={id:string;kind:AlertKind;icon:string;title:string;detail:string;action:string;section:string;things?:AlertThing[];
  // Cuánta plata hay en juego (en Acciones se ordena por esto), qué fila buscar al llegar a la sección y, si se
  // resuelve afuera de Rentia, el enlace directo.
  amount?:{value:number;label:string};focus?:string;href?:string};

type Metrics={revenue:number;profit:number;margin:number;orders:number;parts?:MarginParts};
type ProductInput={product_name:string;units_sold:number;profit:number};

export type AlertInput={
  metrics:Metrics|null;
  previous:Metrics|null;
  quality?:{completeOrders:number;totalOrders:number}|null;
  adsConnected:boolean;
  // Si Meta frenó la cuenta elegida (por ejemplo, por un pago pendiente). Sale de lib/meta-account-status.
  metaProblem?:MetaAccountProblem|null;
  syncError?:boolean;
  products:ProductInput[];
  // Lo que conviene pedir ya, con la misma regla que Inventario. Sale de lib/stock-plan.
  toOrder?:Array<{name:string;stock:number;days:number;lead:number}>|null;
  missingCosts:number;
  campaigns:CampaignProfitRow[];
  settings:AlertSettings;
  money:(value:number)=>string;
  // Proyección del mes: avisa si a este ritmo no se cubren los gastos fijos.
  cashflow?:{status:string;shortfall:number;perDay:number|null;monthName:string;elapsed:number}|null;
  // Despachos de Mercado Libre: atrasados y los que vencen hoy (con la hora del primero).
  dispatch?:{overdue:number;today:number;firstTodayTime:string|null}|null;
  // Despachos de Tiendanube y Shopify, según el plazo que eligió la tienda. Una alerta por canal.
  storeDispatch?:Array<{channel:string;name:string;overdue:number;today:number}>|null;
  // Mercado Libre cambió el monto de envío gratis obligatorio (últimos 30 días).
  shippingRuleChange?:{threshold:number;previous:number;changedAt:string}|null;
  // Pagos de importaciones: los que vencen en los próximos días y los vencidos sin marcar como pagados.
  importPayments?:{soon:PaymentNotice[];overdue:PaymentNotice[]}|null;
  // Importaciones que ya tendrían que haber llegado y nadie marcó.
  importArrivals?:ArrivalNotice[]|null;
  // Reputación de Mercado Libre en rojo, naranja o por bajar. Sale de lib/meli-reputation-notice.
  reputation?:{kind:'danger'|'warning';title:string;detail:string;things:AlertThing[]}|null;
  // Carritos de las últimas 48 horas a los que todavía no se les escribió. Sale de server/carts-view.
  carts?:{ids:string[];value:number}|null;
  // Anuncios creados desde Rentia que están perdiendo plata, del peor al mejor. Sale de server/launched-ads.
  losingAds?:LosingAd[]|null;
  // Facturación ARCA: frenada, facturas para revisar y ventas del mes sin facturar. Sale de server/arca-view.
  invoicing?:InvoicingNotice|null;
  // El dólar se movió fuerte y hay costos en dólares, o el precio manual quedó viejo. Sale de lib/dollar-use.
  dollar?:{kind:'move';percent:number;rate:number;before:number}|{kind:'manual';days:number;rate:number;official:number|null}|null;
  // Día de hoy en Argentina (AAAA-MM-DD): cada día con despachos que vencen es un aviso nuevo.
  today?:string;
};

// Cuántas campañas o pagos se recuerdan por separado en una misma alerta.
const MAX_THINGS=25;
const one=(level:number,name=''):AlertThing[]=>[{name,level:Math.round(level*10)/10}];
const completeCosts=(input:Pick<AlertInput,'quality'>)=>!input.quality||input.quality.totalOrders===0||input.quality.completeOrders===input.quality.totalOrders;
const comparablePeriod=(previous:Metrics|null)=>Boolean(previous&&previous.orders>=5&&previous.revenue>0);

// Alertas que hoy se pudieron revisar con datos completos. Si una de estas no aparece en la lista, está
// resuelta (y no es que todavía falten datos): si vuelve a pasar, se avisa de nuevo.
export function reviewedAlerts(input:AlertInput,loaded:{products:boolean;costs:boolean;reputation:boolean;syncDone:boolean}):string[] {
  const {metrics,previous}=input,ids:string[]=[];
  if(loaded.syncDone)ids.push('sync');
  if(input.adsConnected&&input.metaProblem!==undefined)ids.push('meta-account');
  if(input.dispatch)ids.push('meli-dispatch-overdue');
  for(const {channel} of input.storeDispatch||[])ids.push(`dispatch-overdue-${channel}`);
  if(input.carts)ids.push('carts-new');
  if(loaded.reputation)ids.push('meli-reputation');
  if(input.invoicing)ids.push('invoicing-problem','invoicing-review');
  if(loaded.costs)ids.push('costs');
  if(input.dollar!==undefined)ids.push('dollar-move','dollar-manual');
  if(loaded.products)ids.push('products','stock');
  if(metrics&&metrics.revenue>0&&completeCosts(input)){ids.push('margin-low');if(comparablePeriod(previous))ids.push('margin-drop');}
  if(metrics&&comparablePeriod(previous))ids.push('sales-drop');
  return ids;
}

const pct=(value:number)=>`${value.toFixed(1).replace('.',',')} %`;
const order:Record<AlertKind,number>={danger:0,warning:1,info:2,success:3};
// Primero lo más grave. Con la misma gravedad, primero lo que frena la venta o tiene fecha (no se mide en plata)
// y después lo que más plata mueve.
export const byImportance=(a:BusinessAlert,b:BusinessAlert)=>order[a.kind]-order[b.kind]||(b.amount?.value??Infinity)-(a.amount?.value??Infinity)||0;
const per100=(value:number)=>`$ ${Math.round(value).toLocaleString('es-AR')}`;

const paymentThings=(list:PaymentNotice[]):AlertThing[]=>list.slice(0,MAX_THINGS).map(item=>({name:`${item.ref}/${item.date}`.slice(0,200),level:1}));

// Avisos que hablan de ganancia, costos o caja: solo para quien ve Finanzas.
export const PROFIT_ALERTS=new Set(['costs','campaigns','launched-ads','products','margin-low','margin-drop','cashflow','import-payments-overdue','import-payments-soon','import-late','dollar-move','dollar-manual']);

export function buildAlerts(input:AlertInput):BusinessAlert[] {
  const {metrics,previous,settings,money}=input;
  const alerts:BusinessAlert[]=[];
  const complete=completeCosts(input);

  if(input.syncError)alerts.push({id:'sync',kind:'danger',icon:'!',title:'Una conexión necesita atención',detail:'La última sincronización falló. Los números pueden no incluir las ventas más recientes.',action:'Revisar integraciones',section:'integraciones'});
  const metaProblem=input.adsConnected?input.metaProblem:null;
  if(metaProblem)alerts.push({id:metaProblem.id,kind:metaProblem.kind,icon:'!',title:metaProblem.title,detail:metaProblem.detail,action:'Ver publicidad',section:'publicidad:ganancia',href:metaProblem.url,things:one(1)});
  if(input.dispatch?.overdue)alerts.push({id:'meli-dispatch-overdue',kind:'danger',icon:'⏱',title:input.dispatch.overdue===1?'1 venta de Mercado Libre atrasada para despachar':`${input.dispatch.overdue} ventas de Mercado Libre atrasadas para despachar`,detail:'Ya pasó el plazo que dio Mercado Libre. Despachalas cuanto antes: cada venta con demora cuenta para tu reputación.',action:'Ver despachos',section:'despachos',things:one(input.dispatch.overdue)});
  if(input.reputation)alerts.push({id:'meli-reputation',icon:'★',action:'Ver qué hacer',section:'despachos',...input.reputation});
  if(input.dispatch?.today)alerts.push({id:'meli-dispatch-today',kind:'warning',icon:'📦',title:input.dispatch.today===1?'Hoy vence 1 despacho de Mercado Libre':`Hoy vencen ${input.dispatch.today} despachos de Mercado Libre`,detail:input.dispatch.firstTodayTime?`El primero hay que despacharlo antes de las ${input.dispatch.firstTodayTime}.`:'Despachalos hoy para no sumar demoras en tu reputación.',action:'Ver despachos',section:'despachos',things:one(input.dispatch.today,input.today)});
  for(const {channel,name,overdue,today} of input.storeDispatch||[]) {
    if(overdue)alerts.push({id:`dispatch-overdue-${channel}`,kind:'warning',icon:'⏱',title:overdue===1?`1 venta de ${name} atrasada para despachar`:`${overdue} ventas de ${name} atrasadas para despachar`,detail:'Ya pasó tu plazo para mandarlas. Si alguna ya salió, marcala como enviada.',action:'Ver despachos',section:'despachos',things:one(overdue)});
    if(today)alerts.push({id:`dispatch-today-${channel}`,kind:'warning',icon:'📦',title:today===1?`Hoy vence 1 despacho de ${name}`:`Hoy vencen ${today} despachos de ${name}`,detail:'Es el último día de tu plazo para mandarlos.',action:'Ver despachos',section:'despachos',things:one(today,input.today)});
  }
  if(input.carts?.ids.length){const count=input.carts.ids.length;alerts.push({id:'carts-new',kind:'warning',icon:'🛒',title:count===1?'1 carrito nuevo para escribirle':`${count} carritos nuevos para escribirles`,detail:'Dejaron sus datos y no pagaron en las últimas 48 horas. Cuanto antes les escribas, más chances de que compren.',action:'Escribirles',section:'carritos',amount:{value:input.carts.value,label:count===1?'en ese carrito':'en esos carritos'},things:input.carts.ids.slice(0,MAX_THINGS).map(name=>({name,level:1}))});}
  if(input.shippingRuleChange){const rule=input.shippingRuleChange;alerts.push({id:`meli-shipping-rule-${rule.threshold}`,kind:'warning',icon:'🚚',title:`Mercado Libre cambió el envío gratis obligatorio a ${money(rule.threshold)}`,detail:`Ahora es desde ${money(rule.threshold)} (antes, desde ${money(rule.previous)}). Mirá en el simulador cuánto te queda con tus precios.`,action:'Simular precios',section:'precio-meli'});}
  if(input.importPayments?.overdue.length){
    const list=input.importPayments.overdue,first=list[0];
    alerts.push({id:'import-payments-overdue',kind:'danger',icon:'$',title:list.length===1?`Venció un pago de ${first.importName}: ${paymentAmount(first)}`:`Vencieron ${list.length} pagos de tus importaciones`,detail:list.length===1?`${first.label}, del ${paymentDay(first.date)}. Si ya lo pagaste, marcalo como pagado para que no siga en tu calendario.`:list.slice(0,3).map(item=>`${item.importName} · ${item.label}: ${paymentAmount(item)} (${paymentDay(item.date)})`).join(' · '),action:'Ver importaciones',section:'importaciones',things:paymentThings(list)});
  }
  if(input.importArrivals?.length){
    const list=input.importArrivals,first=list[0];
    alerts.push({id:'import-late',kind:'warning',icon:'📦',title:list.length===1?`¿Ya llegó ${first.importName}?`:`${list.length} importaciones ya tendrían que haber llegado`,detail:list.length===1?`La esperabas el ${paymentDay(first.date)}. Si llegó, marcala; si se demoró, poné la fecha nueva.`:list.slice(0,3).map(item=>`${item.importName} (${paymentDay(item.date)})`).join(' · '),action:'Ver importaciones',section:'importaciones',things:list.slice(0,MAX_THINGS).map(item=>({name:item.ref,level:1}))});
  }
  if(input.importPayments?.soon.length){
    const list=input.importPayments.soon,first=list[0];
    alerts.push({id:'import-payments-soon',kind:'warning',icon:'$',title:list.length===1?`${paymentWhen(first).replace(/^./,char=>char.toUpperCase())} vence ${first.label.toLowerCase()} de ${first.importName}: ${paymentAmount(first)}`:`Se acercan ${list.length} pagos de tus importaciones`,detail:list.length===1?'Tenelo en cuenta en tu plata disponible. Cuando lo pagues, marcalo como pagado.':list.slice(0,3).map(item=>`${paymentWhen(item)}: ${item.importName} · ${item.label}, ${paymentAmount(item)}`).join(' · '),action:'Ver importaciones',section:'importaciones',things:paymentThings(list)});
  }
  if(input.invoicing?.problem)alerts.push({id:'invoicing-problem',kind:'danger',icon:'!',title:'La facturación está frenada',detail:`${input.invoicing.problem.title}. ${input.invoicing.problem.detail}`,action:'Ver cómo arreglarlo',section:'facturas',things:one(1,input.invoicing.problem.title)});
  if(input.invoicing?.review){
    const {review,credits}=input.invoicing;
    alerts.push({id:'invoicing-review',kind:'warning',icon:'≡',title:review===1?'1 factura necesita que la mires':`${review} facturas necesitan que las mires`,detail:credits===1?'Hay una venta anulada que ya tenía factura: podés hacerle la nota de crédito.':credits?`Hay ${credits} ventas anuladas que ya tenían factura: podés hacerles la nota de crédito.`:'Estas no salen solas: entrá y elegí qué hacer con cada una.',action:'Ver facturas',section:'facturas',things:one(review)});
  }
  if(input.invoicing?.monthEnd){
    const {month,count,totalCents,daysLeft}=input.invoicing.monthEnd;
    alerts.push({id:`invoicing-month-${month}`,kind:'warning',icon:'≡',title:count===1?'Te falta facturar 1 venta de este mes':`Te falta facturar ${count} ventas de este mes`,detail:daysLeft<=0?'Hoy es el último día. Las que emitas mañana salen con fecha del mes que viene.':daysLeft===1?'Queda 1 día. Las que emitas el mes que viene salen con fecha del mes que viene.':`Quedan ${daysLeft} días. Las que emitas el mes que viene salen con fecha del mes que viene.`,action:'Ver facturas',section:'facturas',amount:{value:totalCents/100,label:'sin facturar'},things:one(1)});
  }
  if(input.missingCosts>0)alerts.push({id:'costs',kind:'danger',icon:'$',title:`${input.missingCosts} SKU sin costo`,detail:'La ganancia de las órdenes con estos productos puede estar sobreestimada.',action:'Completar costos',section:'costos:sincosto',things:one(input.missingCosts)});

  if(input.dollar?.kind==='move'){const {percent,rate,before}=input.dollar,up=percent>0,size=pct(Math.abs(percent));alerts.push({id:'dollar-move',kind:'warning',icon:'$',title:up?`El dólar subió ${size} en una semana`:`El dólar bajó ${size} en una semana`,detail:up?`Pasó de ${per100(before)} a ${per100(rate)}. Lo que cargaste en dólares ahora te cuesta más: fijate si tus precios siguen dejando ganancia.`:`Pasó de ${per100(before)} a ${per100(rate)}. Lo que cargaste en dólares ahora te cuesta menos.`,action:'Ver cuánto me afecta',section:'moneda',things:one(Math.abs(percent),up?'sube':'baja')});}
  if(input.dollar?.kind==='manual'){const {days,rate,official}=input.dollar;alerts.push({id:'dollar-manual',kind:'info',icon:'$',title:`Tu dólar manual tiene ${days} días`,detail:official?`Usamos ${per100(rate)} y hoy el oficial está a ${per100(official)}.`:`Seguimos usando ${per100(rate)}.`,action:'Revisar el dólar',section:'moneda',things:one(Math.floor(days/30))});}

  // Solo las campañas activas: una pausada ya no deja nada para hacer. Las pausadas que perdieron se mencionan aparte.
  const losers=input.campaigns.filter(row=>row.verdict==='pierde'&&row.spend>=settings.campaignMinSpend).sort((a,b)=>(a.profit||0)-(b.profit||0));
  const losingCampaigns=losers.filter(row=>row.active),pausedLosers=losers.filter(row=>!row.active);
  if(losingCampaigns.length) {
    const worst=losingCampaigns[0];
    const lost=losingCampaigns.reduce((sum,row)=>sum+(row.profit||0),0);
    const paused=pausedLosers.length?` Además, ${pausedLosers.length===1?'1 campaña ya pausada perdió':`${pausedLosers.length} campañas ya pausadas perdieron`} ${money(Math.abs(pausedLosers.reduce((sum,row)=>sum+(row.profit||0),0)))}.`:'';
    alerts.push({id:'campaigns',kind:'danger',icon:'↘',title:`${losingCampaigns.length} campaña${losingCampaigns.length===1?' activa pierde':'s activas pierden'} plata`,detail:`En conjunto, ${money(Math.abs(lost))} estimados. La que más pierde es ${worst.name}: ${money(Math.abs(worst.profit||0))}. Pausala o bajale el presupuesto.${paused}`,action:losingCampaigns.length===1?'Ver la campaña':'Ver las campañas',section:'publicidad:ganancia',focus:worst.name,amount:{value:Math.abs(lost),label:'perdidos en 30 días'},things:losingCampaigns.slice(0,MAX_THINGS).map(row=>({name:row.key.slice(0,200),level:Math.round(Math.abs(row.profit||0))}))});
  }

  if(input.losingAds?.length) {
    const [worst]=input.losingAds;
    alerts.push({id:'launched-ads',kind:'danger',icon:'↘',title:input.losingAds.length===1?'Un anuncio que creaste pierde plata':`${input.losingAds.length} anuncios que creaste pierden plata`,detail:`“${worst.name}” gastó ${money(worst.spend)} y va perdiendo ${money(worst.lost)} estimados. Fijate si conviene pausarlo.`,action:'Ver el anuncio',section:'publicidad:crear',focus:worst.name,amount:{value:input.losingAds.reduce((sum,ad)=>sum+ad.lost,0),label:'perdidos hasta ahora'},things:input.losingAds.slice(0,MAX_THINGS).map(ad=>({name:ad.adId,level:Math.round(ad.lost)}))});
  }

  const losingProducts=input.products.filter(row=>row.units_sold>0&&row.profit<0).sort((a,b)=>a.profit-b.profit);
  if(losingProducts.length)alerts.push({id:'products',kind:'danger',icon:'↓',title:`${losingProducts.length} producto${losingProducts.length===1?' pierde':'s pierden'} dinero`,detail:`El más urgente es ${losingProducts[0].product_name}: ${money(losingProducts[0].profit)} en el período.`,action:'Ver esos productos',section:'productos:perdida',amount:{value:losingProducts.reduce((sum,row)=>sum-row.profit,0),label:'perdidos en 30 días'},things:one(losingProducts.length)});

  if(metrics&&complete&&metrics.revenue>0&&metrics.margin<settings.marginMin) {
    // Qué lo baja y cuánto falta. Con la publicidad, lo que falta es justo lo que habría que gastar de menos.
    const gap=(settings.marginMin-metrics.margin)/100*metrics.revenue,cause=metrics.parts?marginCause(metrics.parts,metrics.revenue):null,goal=`${settings.marginMin.toLocaleString('es-AR',{maximumFractionDigits:1})} %`;
    const detail=cause?`Lo que más pesa es ${cause.name}: se lleva ${per100(cause.per100)} de cada $ 100 que vendés. ${cause.key==='ads'&&metrics.parts!.ads>=gap?`Para llegar al ${goal} que configuraste, tendrías que gastar ${money(gap)} menos y vender lo mismo.`:`Para llegar al ${goal} que configuraste te faltan ${money(gap)} de ganancia.`}`
      :`Es el mismo margen real del tablero: después de productos, envíos, comisiones, publicidad y gastos fijos. Está por debajo del mínimo que configuraste (${goal}).`;
    alerts.push({id:'margin-low',kind:'warning',icon:'%',title:`Margen real de ${pct(metrics.margin)}`,detail,action:cause?.action||'Ver desglose',section:cause?.section||'resumen',amount:{value:gap,label:`para llegar al ${goal}`},things:one(settings.marginMin-metrics.margin)});
  }
  // Misma regla que el tablero (comparisonBase en lib/period-compare, acá copiada para no cargar otros módulos):
  // con menos de 5 ventas en el período anterior no se compara, sería una alarma falsa.
  // Ojo: quien llama pasa orders = totalOrders y revenue = totalRevenue (con la facturación externa),
  // igual que comparisonBase; si no, el tablero compararía y estas alertas no.
  const comparable=comparablePeriod(previous);
  if(metrics&&previous&&complete&&comparable&&metrics.revenue>0&&previous.margin-metrics.margin>=settings.marginDrop) {
    const cause=metrics.parts&&previous.parts?marginDropCause({parts:metrics.parts,revenue:metrics.revenue},{parts:previous.parts,revenue:previous.revenue}):null;
    alerts.push({id:'margin-drop',kind:'warning',icon:'%',title:`El margen real bajó ${(previous.margin-metrics.margin).toFixed(1).replace('.',',')} puntos`,detail:`Pasó de ${pct(previous.margin)} a ${pct(metrics.margin)} respecto del período anterior (${previous.orders.toLocaleString('es-AR')} ventas; margen real, como en el tablero).${cause?` Lo que más subió es ${cause.name}: de ${per100(cause.before||0)} a ${per100(cause.per100)} de cada $ 100 que vendés.`:''}`,action:cause?.action||'Ver desglose',section:cause?.section||'resumen',amount:{value:(previous.margin-metrics.margin)/100*metrics.revenue,label:'menos de ganancia'},things:one(previous.margin-metrics.margin-settings.marginDrop)});
  }
  if(metrics&&previous&&comparable) {
    const change=(metrics.revenue-previous.revenue)/previous.revenue*100;
    if(-change>=settings.salesDrop)alerts.push({id:'sales-drop',kind:'warning',icon:'↘',title:`Las ventas cayeron ${Math.abs(change).toFixed(0)} %`,detail:`Facturaste ${money(metrics.revenue)} contra ${money(previous.revenue)} del período anterior.`,action:'Ver órdenes',section:'ordenes',amount:{value:previous.revenue-metrics.revenue,label:'menos que antes'},things:one(-change-settings.salesDrop)});
  }

  const first=input.toOrder?.[0];
  if(first){const count=input.toOrder!.length,days=Math.floor(first.days);alerts.push({id:'stock',kind:'warning',icon:'◈',title:count===1?'1 producto para pedir ya':`${count} productos para pedir ya`,detail:first.stock<=0?`${first.name} se quedó sin stock y se venía vendiendo.`:`${first.name}: te quedan ${first.stock.toLocaleString('es-AR')} unidades, para unos ${days} días, y tarda ${first.lead} en llegarte.`,action:'Ver qué pedir',section:'inventario:pedir',things:one(count)});}

  // Recién desde la segunda semana del mes, para no alarmar con pocos días de datos.
  if(input.cashflow&&input.cashflow.status==='en-riesgo'&&input.cashflow.elapsed>=7)alerts.push({id:'cashflow',kind:'warning',icon:'$',title:`A este ritmo no cubrís los gastos fijos de ${input.cashflow.monthName}`,detail:`Te faltarían ${money(input.cashflow.shortfall)}.${input.cashflow.perDay?` Necesitás vender ${money(input.cashflow.perDay)} por día.`:''}`,action:'Ver cashflow',section:'cashflow',amount:{value:input.cashflow.shortfall,label:'te faltarían'},things:one(1,input.cashflow.monthName)});

  if(!input.adsConnected)alerts.push({id:'ads',kind:'info',icon:'∞',title:'Meta Ads todavía no está conectado',detail:'Conectalo para ver qué campañas dejan ganancia y cuáles la pierden.',action:'Conectar Meta',section:'integraciones'});

  return alerts.sort(byImportance);
}

export function urgentAlerts(alerts:BusinessAlert[]) {
  return alerts.filter(alert=>alert.kind==='danger'||alert.kind==='warning');
}

// Por qué el margen está bajo: qué se lleva más de cada $ 100 que se venden, o qué subió más contra el período
// anterior. Son los mismos números del Dashboard.
export type MarginParts={ads:number;productCost:number;shipping:number;commissions:number;taxes:number;additional:number;fixed:number};
type CauseKey=keyof MarginParts;
const NAMES:Record<CauseKey,string>={ads:'la publicidad',productCost:'el costo de los productos',shipping:'los envíos',commissions:'las comisiones',taxes:'los impuestos',additional:'los otros costos',fixed:'los gastos fijos'};
// Dónde se arregla cada cosa.
const WHERE:Record<CauseKey,[action:string,section:string]>={ads:['Ver qué campañas ajustar','publicidad:ganancia'],productCost:['Ver ganancia por producto','productos'],shipping:['Ver estado de resultados','resultados'],commissions:['Ver medios de pago','medios-de-pago'],taxes:['Ver impuestos','configuracion'],additional:['Ver estado de resultados','resultados'],fixed:['Ver estado de resultados','resultados']};
const KEYS=Object.keys(NAMES) as CauseKey[];
export type MarginCause={key:CauseKey;name:string;per100:number;before:number|null;action:string;section:string};
const build=(key:CauseKey,per100:number,before:number|null):MarginCause=>({key,name:NAMES[key],per100,before,action:WHERE[key][0],section:WHERE[key][1]});

// Lo que más pesa hoy.
export function marginCause(parts:MarginParts,revenue:number):MarginCause|null {
  if(!(revenue>0))return null;
  const key=KEYS.reduce((best,item)=>parts[item]>parts[best]?item:best);
  return parts[key]>0?build(key,parts[key]/revenue*100,null):null;
}
// Lo que más creció por cada $ 100 vendidos. null si ninguna cosa explica la caída (creció menos de $ 1).
export function marginDropCause(now:{parts:MarginParts;revenue:number},before:{parts:MarginParts;revenue:number}):MarginCause|null {
  if(!(now.revenue>0)||!(before.revenue>0))return null;
  const share=(side:typeof now,key:CauseKey)=>side.parts[key]/side.revenue*100;
  const key=KEYS.reduce((best,item)=>share(now,item)-share(before,item)>share(now,best)-share(before,best)?item:best);
  return share(now,key)-share(before,key)>=1?build(key,share(now,key),share(before,key)):null;
}
