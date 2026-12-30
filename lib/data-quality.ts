import { LATE_MS } from './connections';
import type { TaxSetupView } from './tax-setup';

// Calidad de datos: qué parte de cada costo es real, cuál es un promedio, qué falta y cuánta plata mueve.
// Lo usan el resumen de órdenes (server), la ruta /api/data-quality y la pantalla.
const DAY=86_400_000;
export type CostKey='products'|'shipping'|'commissions';
export type GapKind=CostKey|'taxes';

// De dónde salió la comisión cuando es la que cobraron de verdad. El resto (una regla, el promedio, la tarifa
// pública) es una estimación: sirve, pero no es el cargo de esa venta.
const REAL_COMMISSION=new Set(['Mercado Libre · tarifa de venta informada','Mercado Pago · cargo informado','Tiendanube · cargo informado','Costo exacto · cargado por la tienda']);

type RawOrder={provider:string;item_count?:unknown;missing_product_costs?:unknown;source_shipping_cost?:unknown};
export function orderGaps(raw:RawOrder,costs:{shipping_source:string;commission_source:string},configurationSaved:boolean) {
  const productsKnown=Number(raw.item_count)>0&&Number(raw.missing_product_costs)===0;
  const shippingKnown=raw.source_shipping_cost!==null&&raw.source_shipping_cost!==undefined&&Number.isFinite(Number(raw.source_shipping_cost))||(raw.provider!=='mercadolibre'&&configurationSaved&&costs.shipping_source!=='falta');
  const source=costs.commission_source;
  const commissionKnown=source!=='Sin costo de pago informado'&&source!=='Mercado Libre · cargo pendiente'&&!source.startsWith('Pago Nube · calculada')&&(configurationSaved||source!=='Promedio general');
  const missing:GapKind[]=[];
  for(const [key,known] of [['products',productsKnown],['shipping',shippingKnown],['commissions',commissionKnown],['taxes',configurationSaved]] as const)if(!known)missing.push(key);
  return {missing,estimated:{products:false,shipping:shippingKnown&&costs.shipping_source==='promedio',commissions:commissionKnown&&!REAL_COMMISSION.has(source)}};
}

// Cuánto podría bajar la ganancia por un costo que falta: lo que pesa ese costo en las ventas que sí lo tienen,
// aplicado a las que no. Sin ninguna venta de referencia no se inventa un número.
export function missingImpact(known:{revenue:number;cost:number},missing:{revenue:number;cost:number}):number|null {
  if(!(missing.revenue>0))return 0;
  if(!(known.revenue>0))return null;
  return Math.max(0,known.cost/known.revenue*missing.revenue-missing.cost);
}

// ——— Ventas con algo pendiente (últimos 12 meses) ———
// store_refund: devolución que no se puede cerrar en Rentia (parcial de una tienda propia o de una venta cargada a mano).
export type PendingKind=CostKey|'claim'|'refund'|'store_refund';
export type PendingOrder={provider:string;externalOrderId:string;orderNumber:string|null;date:string;total:number;currency:string;kinds:PendingKind[];calculated:boolean;atRisk:number};
type CostedOrder=RawOrder&{external_order_id:string;order_number?:unknown;source_created_at:string;total?:unknown;currency?:unknown;status?:unknown;payment_status?:unknown;product_cost:number;shipping_source:string;commission_source:string;commission_cost:number;refund_loss:number|null;post_sale:{claims:Array<{status:string}>}|null};

export const refundCanClose=(provider:string,status:string)=>provider==='mercadolibre'||['tiendanube','shopify'].includes(provider)&&status!=='partially_refunded';

export function pendingOrder(order:CostedOrder,configurationSaved:boolean,returned:boolean):PendingOrder|null {
  const kinds:PendingKind[]=[],claim=order.post_sale?.claims.some(row=>row.status==='opened')||false;
  if(returned){if(order.refund_loss===null)kinds.push(refundCanClose(order.provider,String(order.payment_status))?'refund':'store_refund');}
  // Sin la configuración guardada falta todo en todas: eso se avisa una sola vez, no venta por venta.
  else if(order.payment_status==='paid'&&order.status!=='cancelled')for(const kind of orderGaps(order,order,configurationSaved).missing)if(kind!=='taxes'&&(kind==='products'||configurationSaved))kinds.push(kind);
  if(claim)kinds.push('claim');
  if(!kinds.length)return null;
  return {provider:order.provider,externalOrderId:order.external_order_id,orderNumber:order.order_number?String(order.order_number):null,date:order.source_created_at,total:Number(order.total||0),currency:String(order.currency||'ARS'),kinds,calculated:kinds.includes('commissions')&&Number(order.commission_cost)>0,atRisk:returned?Number(order.product_cost||0):0};
}

// ——— Conexiones: tiendas y cuentas publicitarias ———
export type SourceRow={provider:string;status:string;last_completed_at:string|null;last_webhook_at:string|null};
export type SourceCheck={provider:string;name:string;kind:'store'|'ads';state:'ok'|'late'|'reconnect'|'importing';lastAt:string|null};
const SOURCES:Record<string,[string,'store'|'ads']>={tiendanube:['Tiendanube','store'],shopify:['Shopify','store'],mercadolibre:['Mercado Libre','store'],meta:['Meta Ads','ads'],tiktok:['TikTok Ads','ads'],google_ads:['Google Ads','ads']};
// La misma vara que Integraciones: Rentia repasa cada conexión al menos una vez por noche.
export const LATE_AFTER_MS=LATE_MS;
const stamp=(value:string|null)=>{const time=Date.parse(value||'');return Number.isFinite(time)?time:0;};
export function sourceChecks(rows:SourceRow[],now=Date.now()):SourceCheck[] {
  const best=new Map<string,SourceCheck>();
  for(const row of rows){
    const known=SOURCES[row.provider];
    if(!known||row.status==='disconnected')continue;
    const last=Math.max(stamp(row.last_completed_at),known[1]==='store'?stamp(row.last_webhook_at):0);
    const state:SourceCheck['state']=!['connected','authorized'].includes(row.status)?'reconnect':!last?'importing':now-last>LATE_AFTER_MS?'late':'ok';
    const check:SourceCheck={provider:row.provider,name:known[0],kind:known[1],state,lastAt:last?new Date(last).toISOString():null};
    if(!best.has(row.provider)||state==='ok')best.set(row.provider,check);
  }
  return Object.keys(SOURCES).flatMap(provider=>best.get(provider)||[]);
}

// ——— Costos cargados a mano hace mucho ———
export const STALE_COST_DAYS=90;
type CostRow={variant_id:number;sku?:string|null;rentia_archived?:number;manual_cost:number|null;manual_cost_updated_at?:string|null};
type SoldRow={variant_id:number;sku?:string|null;cost_source?:string;units_sold:number;effective_cost:number};
export const isStaleCost=(row:CostRow,now=Date.now())=>!Number(row.rentia_archived)&&Number(row.manual_cost)>0&&Boolean(row.manual_cost_updated_at)&&now-Date.parse(row.manual_cost_updated_at!)>STALE_COST_DAYS*DAY;
// Los que se vendieron pesan: es la plata calculada con esos costos. Una publicación que toma el costo de otra
// con el mismo SKU también cuenta.
export function staleCosts<T extends CostRow>(rows:T[],sold:SoldRow[],now=Date.now()) {
  const list=rows.filter(row=>isStaleCost(row,now)),ids=new Set(list.map(row=>Number(row.variant_id))),skus=new Set(list.map(row=>row.sku).filter(Boolean));
  const using=sold.filter(row=>row.units_sold>0&&(ids.has(Number(row.variant_id))||row.cost_source==='mismo_sku'&&Boolean(row.sku)&&skus.has(row.sku)));
  return {rows:list,sold:using.length,cost:using.reduce((sum,row)=>sum+row.units_sold*Number(row.effective_cost||0),0),oldest:list.map(row=>row.manual_cost_updated_at!).sort()[0]||null};
}

// ——— La lista de lo que falta ———
export type QualityIssue={id:string;tone:'r'|'a';title:string;detail:string;amount?:{value:number;label:string};impact:number;action?:{label:string;section:string;focus?:string};orders?:PendingOrder[];special?:'taxes'|'stale'};
type Dimension={missing:number;impact?:number|null};
export type QualityInput={
  quality:{totalOrders:number;configurationSaved:boolean;taxesUnconfirmed?:boolean;dimensions:Record<CostKey,Dimension>};
  taxSetup?:Pick<TaxSetupView,'base'|'current'>|null;taxRate:number;
  orders:PendingOrder[];sources:SourceCheck[];missingAccounts:string[];missingRateDays:number;
  stale:{rows:unknown[];sold:number;cost:number;oldest:string|null};
  money:(value:number)=>string;
};
const dayMonth=(iso:string)=>new Intl.DateTimeFormat('es-AR',{day:'numeric',month:'long',timeZone:'America/Argentina/Buenos_Aires'}).format(new Date(iso));
const monthYear=(iso:string)=>new Intl.DateTimeFormat('es-AR',{month:'long',year:'numeric',timeZone:'America/Argentina/Buenos_Aires'}).format(new Date(iso));
const percent=(value:number)=>`${value.toLocaleString('es-AR',{maximumFractionDigits:2})} %`;
const plural=(count:number,one:string,many:string)=>count===1?`1 ${one}`:`${count.toLocaleString('es-AR')} ${many}`;

export function qualityIssues(input:QualityInput):QualityIssue[] {
  const {quality,money}=input,list:QualityIssue[]=[],saved=quality.configurationSaved;
  const of=(kind:PendingKind)=>input.orders.filter(order=>order.kinds.includes(kind));
  const amount=(value:number|null|undefined)=>value&&value>=1?{value,label:'podría bajar tu ganancia'}:undefined;
  for(const source of input.sources){
    const since=source.lastAt?dayMonth(source.lastAt):null;
    if(source.state==='reconnect')list.push({id:`source-${source.provider}`,tone:'r',title:`Hay que volver a conectar ${source.name}`,detail:source.kind==='ads'?since?`Perdió el permiso y no trae el gasto desde el ${since}. Tu ganancia se ve más alta de lo que es.`:'Perdió el permiso y no trae el gasto. Tu ganancia se ve más alta de lo que es.':since?`Perdió el permiso y no trae ventas nuevas desde el ${since}.`:'Perdió el permiso y no trae ventas nuevas.',impact:0,action:{label:'Volver a conectar',section:'integraciones'}});
    if(source.state==='late')list.push({id:`source-${source.provider}`,tone:'r',title:source.kind==='ads'?`Falta el gasto de ${source.name} desde el ${since}`:`${source.name} no se actualiza desde el ${since}`,detail:source.kind==='ads'?'Hasta que vuelva a actualizarse, tu ganancia se ve más alta de lo que es.':'Pueden faltar ventas nuevas en todos los números.',impact:0,action:{label:'Revisar la conexión',section:'integraciones'}});
  }
  for(const name of input.missingAccounts)list.push({id:`account-${name}`,tone:'r',title:`Elegí qué cuenta de ${name} usar`,detail:'Está conectada, pero sin una cuenta elegida Rentia no puede restar ese gasto.',impact:0,action:{label:'Elegir la cuenta',section:'integraciones'}});
  if(!saved&&quality.totalOrders>0)list.push({id:'setup',tone:'a',title:'Falta configurar tus costos',detail:'Decinos cuánto te cuestan los envíos, las comisiones y los impuestos. Son tres datos y sirven para todas tus ventas.',impact:0,action:{label:'Configurar mis costos',section:'configuracion'}});
  const {products,shipping,commissions}=quality.dimensions;
  if(products.missing>0)list.push({id:'products',tone:'a',title:`${plural(products.missing,'venta','ventas')} sin el costo del producto`,detail:'Hoy cuentan como si ese producto no te hubiera costado nada.',amount:amount(products.impact),impact:products.impact||0,action:{label:'Cargar los costos',section:'costos:sincosto'},orders:of('products')});
  if(saved&&shipping.missing>0)list.push({id:'shipping',tone:'a',title:`${plural(shipping.missing,'venta','ventas')} de Mercado Libre sin el costo del envío`,detail:'Mercado Libre todavía no lo informó. Rentia lo vuelve a pedir solo: no tenés que hacer nada.',amount:amount(shipping.impact),impact:shipping.impact||0,orders:of('shipping')});
  if(saved&&commissions.missing>0){
    const rows=of('commissions'),calculated=rows.length>0&&rows.every(order=>order.calculated);
    list.push({id:'commissions',tone:'a',title:`${plural(commissions.missing,'venta','ventas')} sin la comisión real`,detail:calculated?'Mientras tanto descontamos una calculada con lo que te cobraron en ventas parecidas. Si sabés la exacta, cargala en la venta.':'Todavía no nos informaron cuánto te cobraron. Si sabés la comisión, cargala en la venta.',amount:amount(commissions.impact),impact:commissions.impact||0,orders:rows});
  }
  if(quality.taxesUnconfirmed&&saved){
    const extra=input.taxSetup?Math.max(0,input.taxSetup.base*input.taxRate/100-input.taxSetup.current):0;
    list.push({id:'taxes',tone:'a',title:'Falta confirmar tus impuestos',detail:`Están en 0 %. Si pagás Ingresos Brutos u otro impuesto por cada venta, tu ganancia real es menor. El monto es un ejemplo con ${percent(input.taxRate)}.`,amount:amount(extra),impact:extra,special:'taxes'});
  }
  const claims=of('claim'),refunds=of('refund');
  if(refunds.length){const risk=refunds.reduce((sum,order)=>sum+order.atRisk,0);list.push({id:'refunds',tone:'a',title:refunds.length===1?'1 reembolso sin cerrar':`${refunds.length} reembolsos sin cerrar`,detail:'Falta decir qué pasó con el producto: si volvió o si lo perdiste.',amount:amount(risk),impact:risk,orders:refunds});}
  const storeRefunds=of('store_refund');
  if(storeRefunds.length){const risk=storeRefunds.reduce((sum,order)=>sum+order.atRisk,0);list.push({id:'store-refunds',tone:'a',title:storeRefunds.length===1?'1 venta devuelta en tu tienda':`${storeRefunds.length} ventas devueltas en tu tienda`,detail:'No suman a tus ventas ni a tu ganancia. Si el producto no volvió, tené en cuenta que su costo no está restado.',amount:amount(risk),impact:risk,orders:storeRefunds});}
  if(claims.length)list.push({id:'claims',tone:'a',title:claims.length===1?'1 reclamo abierto en Mercado Libre':`${claims.length} reclamos abiertos en Mercado Libre`,detail:'Hasta que se cierre, la ganancia de esa venta puede cambiar.',impact:0,amount:{value:claims.reduce((sum,order)=>sum+order.total,0),label:claims.length===1?'en esa venta':'en esas ventas'},orders:claims});
  if(input.missingRateDays>0)list.push({id:'rates',tone:'a',title:`Falta el dólar de ${plural(input.missingRateDays,'día','días')} de publicidad`,detail:'Ese gasto en dólares todavía no se resta. Lo completamos solos cuando se publica la cotización.',impact:0});
  if(input.stale.sold>0){
    const count=input.stale.rows.length;
    list.push({id:'stale',tone:'a',title:count===1?'1 costo de producto tiene más de 3 meses':`${count.toLocaleString('es-AR')} costos de productos tienen más de 3 meses`,detail:count===1?`Lo cargaste en ${monthYear(input.stale.oldest!)}. Si tu proveedor aumentó, tu ganancia real es menor.`:`El más viejo es de ${monthYear(input.stale.oldest!)}. Si tu proveedor aumentó, tu ganancia real es menor.`,amount:input.stale.cost>=1?{value:input.stale.cost,label:'vendidos con esos costos'}:undefined,impact:0,special:'stale'});
  }
  // Primero lo que afecta a todos los números; después, lo que más plata mueve.
  return list.sort((a,b)=>Number(b.tone==='r')-Number(a.tone==='r')||b.impact-a.impact||(b.amount?.value||0)-(a.amount?.value||0));
}

// ——— Pendientes de ventas de antes del período ———
export type OlderGroup={kind:PendingKind;title:string;orders:PendingOrder[]};
const OLDER:Array<[PendingKind,string,string]>=[['products','venta sin el costo del producto','ventas sin el costo del producto'],['shipping','venta sin el costo del envío','ventas sin el costo del envío'],['commissions','venta sin la comisión real','ventas sin la comisión real'],['refund','reembolso sin cerrar','reembolsos sin cerrar'],['claim','reclamo abierto','reclamos abiertos']];
export function olderGroups(orders:PendingOrder[]):OlderGroup[] {
  return OLDER.flatMap(([kind,one,many])=>{const rows=orders.filter(order=>order.kinds.includes(kind));return rows.length?[{kind,title:plural(rows.length,one,many),orders:rows}]:[];});
}
// day: el día argentino de cada venta. Un período sin fechas conocidas no separa nada.
export function splitByPeriod(orders:PendingOrder[],period:{start:string;end:string}|null|undefined,day:(iso:string)=>string) {
  if(!period)return {inside:orders,older:[] as PendingOrder[]};
  const inside:PendingOrder[]=[],older:PendingOrder[]=[];
  for(const order of orders){const date=day(order.date);if(date>=period.start&&date<=period.end)inside.push(order);else if(date<period.start)older.push(order);}
  return {inside,older};
}
