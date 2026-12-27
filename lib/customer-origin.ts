// Cuánto vale un cliente según de dónde vino. Cada cliente (código anónimo de lib/order-customer.ts) toma
// el origen de su PRIMERA compra del historial: las UTM de la página de entrada que guarda Rentia
// (Tiendanube y Shopify), el canal (Mercado Libre, punto de venta) o, si no hay nada, "sin UTM".
// Por origen: clientes nuevos, lo que dejan en la primera compra y a los 30/90/180 días, cuántos vuelven,
// cuánto costó conseguirlos (solo anuncios) y en cuánto tiempo se recupera ese costo.
// "Te deja" = la ganancia de cada venta que calcula Rentia (antes de publicidad y gastos fijos).
// Cálculo puro: sin base de datos, para probar cada número.
import { argentinaDay } from './local-date';

export const ORIGIN_KEYS=['meta_ads','google_ads','tiktok_ads','social','email','other_utm','untagged','manual','mercadolibre','unknown'] as const;
export type OriginKey=typeof ORIGIN_KEYS[number];
export type AdChannel='meta'|'google'|'tiktok';
// Orígenes que la tienda puede elegir para una utm_source que Rentia no reconoce.
export const MAPPABLE_ORIGINS=['meta_ads','google_ads','tiktok_ads','social','email','other_utm'] as const;
export type MappableOrigin=typeof MAPPABLE_ORIGINS[number];
export type SourceMap=Record<string,MappableOrigin>;

export const ORIGIN_INFO:Record<OriginKey,{label:string;color:string;ad:AdChannel|null;note:string}>={
  meta_ads:{label:'Anuncios de Meta',color:'#3b8cff',ad:'meta',note:'Entraron por un anuncio de Facebook o Instagram (UTM de Meta o clic marcado por Meta).'},
  google_ads:{label:'Anuncios de Google',color:'#ff9f43',ad:'google',note:'Entraron por un anuncio de Google con UTM. Los clics que Google marca solo con gclid hoy no se guardan.'},
  tiktok_ads:{label:'Anuncios de TikTok',color:'#ff5c8a',ad:'tiktok',note:'Entraron por un anuncio de TikTok con UTM.'},
  social:{label:'Redes y Google sin pagar',color:'#32d583',ad:null,note:'Entraron por un link con UTM de redes o buscadores sin pagar: bio, posteos, historias.'},
  email:{label:'Email y WhatsApp',color:'#a78bfa',ad:null,note:'Entraron por un mail, WhatsApp o SMS con UTM.'},
  other_utm:{label:'Otros links con UTM',color:'#94a3b8',ad:null,note:'Entraron por un link con UTM que no es de un anuncio conocido. Abajo podés decirnos de dónde es cada uno.'},
  untagged:{label:'Llegaron sin UTM',color:'#21d4c2',ad:null,note:'Google sin pagar, Instagram sin anuncio, una recomendación, entraron directo o un anuncio sin UTM: la tienda no nos dice cuál.'},
  manual:{label:'Local y ventas a mano',color:'#f0a35e',ad:null,note:'Ventas del punto de venta, borradores o ventas cargadas a mano.'},
  mercadolibre:{label:'Mercado Libre',color:'#f5c451',ad:null,note:'Mercado Libre no comparte quién es el comprador: no podemos ver si vuelve.'},
  unknown:{label:'Sin dato de origen',color:'#5b6b7d',ad:null,note:'Ventas importadas antes de que Rentia guardara las UTM.'},
};

// Rentia empezó a guardar las UTM de la página de entrada el 30/11/2026 (migración 0025). Una venta
// sincronizada antes de esa fecha y sin UTM no dice nada: puede haber venido con UTM.
export const UTM_CAPTURE_SINCE='2026-11-30T12:00:00.000Z';
export const WINDOW_MONTHS=[3,6,12] as const;
export const DEFAULT_WINDOW_MONTHS=12;
// Puntos de la curva (días desde la primera compra) y plazos de la tabla.
export const CURVE_DAYS=[0,30,60,90,120,150,180,210,240,270,300,330,360];
export const HORIZONS=[30,90,180];
// Con menos clientes que esto, un promedio no alcanza para sacar conclusiones.
export const MIN_SAMPLE=5;

const DAY=24*60*60*1000;
const META_SOURCE=/facebook|instagram|^fb$|^ig$|^meta$|^an$|^msg$|threads|messenger/;
const GOOGLE_SOURCE=/google|adwords|youtube|^yt$|^gads$/;
const TIKTOK_SOURCE=/tiktok|^tt$/;
const SOCIAL_SOURCE=/pinterest|twitter|^x$|linkedin|bing|yahoo|duckduckgo|ecosia|reddit|linktr/;
const EMAIL_SOURCE=/mail|newsletter|klaviyo|perfit|doppler|mailchimp|brevo|sendinblue|whatsapp|^wa$|^wsp$|sms/;
const EMAIL_MEDIUM=/^(e-?mail|newsletter|whatsapp|wa|wsp|sms|push|mensaje|mensajes)$/;
const PAID_TOKENS=new Set(['paid','cpc','ppc','cpm','cpa','cpv','ad','ads','display','retargeting','remarketing','sponsored','pago','pagado','pauta','paidsocial','paidsearch','pmax','shopping']);
const ORGANIC_TOKENS=new Set(['social','organic','organico','orgánico','bio','linkinbio','referral','post','posteo','story','stories','historia','perfil','profile','reel','reels','feed']);
const tokens=(medium:string)=>medium.split(/[^a-z0-9áéíóúñ]+/).filter(Boolean);
const isPaid=(medium:string)=>tokens(medium).some(token=>PAID_TOKENS.has(token))||/paid/.test(medium);
const isOrganic=(medium:string)=>tokens(medium).some(token=>ORGANIC_TOKENS.has(token));

// La utm_source tal como la guardamos para el mapeo: minúsculas, sin espacios de más, corta.
export const sourceKey=(value:string|null|undefined)=>String(value||'').normalize('NFKC').trim().toLowerCase().replace(/\s+/g,' ').slice(0,60);

export type OriginInput={provider:string;storefront:string|null;landingUtm:string|null;syncedAt:string|null};

// Origen de una venta. Reglas, en orden:
// 1. Mercado Libre (o una venta de Mercado Libre que entró por Tiendanube) → Mercado Libre.
// 2. Venta directa de Rentia, punto de venta, borrador o formulario → Local y ventas a mano.
// 3. Con UTM: la elección de la tienda para esa utm_source; si no, por la fuente y el medio.
// 4. Sin UTM: "Llegaron sin UTM" si la venta se leyó cuando Rentia ya guardaba UTM o si se volvió a
//    consultar y no tenía (landingUtm vacío, no null); si no, sin dato.
export function classifyOrigin(order:OriginInput,options:{sourceMap?:SourceMap;captureSince?:string}={}):{key:OriginKey;source:string|null} {
  const provider=String(order.provider||'').toLowerCase(),storefront=String(order.storefront||'').toLowerCase();
  if(provider==='mercadolibre'||storefront==='meli')return {key:'mercadolibre',source:null};
  if(provider.startsWith('directa_')||['pos','form','shopify_draft_order'].includes(storefront))return {key:'manual',source:null};
  const utm=String(order.landingUtm||'').trim();
  if(!utm){
    if(order.landingUtm==='')return {key:'untagged',source:null};
    const capture=Date.parse(options.captureSince||UTM_CAPTURE_SINCE),synced=order.syncedAt?Date.parse(order.syncedAt):NaN;
    return {key:!Number.isNaN(synced)&&synced>=capture?'untagged':'unknown',source:null};
  }
  const params=new URLSearchParams(utm);
  const source=sourceKey(params.get('utm_source')),medium=sourceKey(params.get('utm_medium'));
  const mapped=source?options.sourceMap?.[source]:undefined;
  if(mapped&&(MAPPABLE_ORIGINS as readonly string[]).includes(mapped))return {key:mapped,source};
  if(params.has('gclid'))return {key:'google_ads',source:source||null};
  if(params.has('ttclid'))return {key:'tiktok_ads',source:source||null};
  if(EMAIL_MEDIUM.test(medium)||(source&&EMAIL_SOURCE.test(source)))return {key:'email',source:source||null};
  const paid=isPaid(medium),organic=!paid&&isOrganic(medium);
  if(source&&META_SOURCE.test(source))return {key:paid||(!organic&&params.has('fbclid'))?'meta_ads':'social',source};
  if(source&&GOOGLE_SOURCE.test(source))return {key:paid?'google_ads':'social',source};
  if(source&&TIKTOK_SOURCE.test(source))return {key:paid?'tiktok_ads':'social',source};
  if(!source&&params.has('fbclid'))return {key:'meta_ads',source:null};
  if(source&&SOCIAL_SOURCE.test(source)&&!paid)return {key:'social',source};
  return {key:'other_utm',source:source||null};
}

// Una venta paga con la ganancia que ya calculó Rentia (lib/order-calculations.ts).
export type OriginOrder=OriginInput&{customerKey:string|null;createdAt:string;total:number;profit:number;costsMissing?:boolean};

type Customer={key:string;origin:OriginKey;source:string|null;first:number;orders:Array<{time:number;total:number;profit:number}>};

const mean=(values:number[])=>values.length?values.reduce((sum,value)=>sum+value,0)/values.length:0;
// Lo acumulado por un cliente hasta `days` días después de su primera compra (0 = solo la primera compra).
function accumulated(customer:Customer,days:number) {
  let total=0,profit=0;
  for(const order of customer.orders){
    if(days===0?order!==customer.orders[0]:order.time-customer.first>days*DAY)continue;
    total+=order.total;profit+=order.profit;
  }
  return {total,profit};
}

export type SpendTotals=Partial<Record<AdChannel,number>>;

export function customerOrigins(input:{
  orders:OriginOrder[];
  // Clientes con alguna compra paga antes del comienzo: no son nuevos.
  priorCustomers:Set<string>;
  windowStart:string;
  now:string;
  sourceMap?:SourceMap;
  captureSince?:string;
}) {
  const now=Date.parse(input.now),start=Date.parse(input.windowStart);
  const options={sourceMap:input.sourceMap,captureSince:input.captureSince};
  const coverage={orders:0,withUtm:0,channel:0,untagged:0,unknown:0,anonymous:0,costsMissing:0};
  const anonymous=new Map<OriginKey,{orders:number;revenue:number;profit:number}>();
  const byCustomer=new Map<string,Array<OriginOrder&{time:number}>>();
  for(const order of input.orders){
    const time=Date.parse(order.createdAt);
    if(Number.isNaN(time)||time<start||time>now)continue;
    coverage.orders++;
    const origin=classifyOrigin(order,options).key;
    if(origin==='unknown')coverage.unknown++;else if(origin==='untagged')coverage.untagged++;else if(origin==='mercadolibre'||origin==='manual')coverage.channel++;else coverage.withUtm++;
    if(!order.customerKey){
      coverage.anonymous++;
      const bucket=anonymous.get(origin)||{orders:0,revenue:0,profit:0};
      bucket.orders++;bucket.revenue+=order.total;bucket.profit+=order.profit;anonymous.set(origin,bucket);
      continue;
    }
    const list=byCustomer.get(order.customerKey)||[];list.push({...order,time});byCustomer.set(order.customerKey,list);
  }
  const customers:Customer[]=[];
  let returningOrders=0;
  for(const [key,list] of byCustomer){
    if(input.priorCustomers.has(key)){returningOrders+=list.length;continue;}
    list.sort((a,b)=>a.time-b.time);
    const origin=classifyOrigin(list[0],options);
    customers.push({key,origin:origin.key,source:origin.source,first:list[0].time,orders:list.map(order=>({time:order.time,total:order.total,profit:order.profit}))});
    coverage.costsMissing+=list.filter(order=>order.costsMissing).length;
  }
  // Desde qué día se sabe el origen de todos los clientes nuevos: el costo por cliente se calcula desde
  // ahí (gasto desde ese día ÷ clientes nuevos desde ese día), si no se dividiría por clientes de menos.
  const lastUnknown=customers.filter(customer=>customer.origin==='unknown').reduce((max,customer)=>Math.max(max,customer.first),-Infinity);
  const windowDay=argentinaDay(new Date(start).toISOString());
  const costSince=lastUnknown===-Infinity?windowDay:argentinaDay(new Date(lastUnknown+DAY).toISOString());
  return {windowStart:new Date(start).toISOString(),now:new Date(now).toISOString(),windowDay,today:argentinaDay(new Date(now).toISOString()),costSince,coverage,anonymous,customers,returningOrders};
}

export type CustomerOrigins=ReturnType<typeof customerOrigins>;

// Arma la vista por origen. spend: lo invertido en cada plataforma desde costSince hasta hoy, en la
// moneda de la tienda (las mismas cuentas que descuenta el Dashboard).
export function originReport(data:CustomerOrigins,spend:SpendTotals,connected:Partial<Record<AdChannel,boolean>>={}) {
  const now=Date.parse(data.now),costStart=Date.parse(`${data.costSince}T03:00:00.000Z`);
  const groups=new Map<OriginKey,Customer[]>();
  for(const customer of data.customers){const list=groups.get(customer.origin)||[];list.push(customer);groups.set(customer.origin,list);}
  const keys=ORIGIN_KEYS.filter(key=>key!=='unknown'&&(groups.has(key)||data.anonymous.has(key)||(ORIGIN_INFO[key].ad&&(spend[ORIGIN_INFO[key].ad!]||0)>0)));
  const origins=keys.map(key=>{
    const info=ORIGIN_INFO[key],members=groups.get(key)||[];
    const ageOk=(customer:Customer,days:number)=>now-customer.first>=days*DAY;
    const point=(days:number)=>{
      const eligible=members.filter(customer=>ageOk(customer,days));
      const values=eligible.map(customer=>accumulated(customer,days));
      return {days,eligible:eligible.length,revenue:mean(values.map(value=>value.total)),profit:mean(values.map(value=>value.profit))};
    };
    const curve=members.length?CURVE_DAYS.map(point).filter(item=>item.eligible>0):[];
    const horizons=HORIZONS.map(point);
    const repeat=HORIZONS.map(days=>{
      const eligible=members.filter(customer=>ageOk(customer,days));
      const back=eligible.filter(customer=>customer.orders.some(order=>order.time>customer.first&&order.time-customer.first<=days*DAY));
      return {days,eligible:eligible.length,returned:back.length,rate:eligible.length?back.length/eligible.length:null};
    });
    // Lo que se muestra en la tarjeta: el plazo más largo con clientes suficientes.
    const repeatShown=[...repeat].reverse().find(item=>item.eligible>=MIN_SAMPLE)||null;
    const valueShown=[...horizons].reverse().find(item=>item.eligible>=MIN_SAMPLE)||null;
    const first=members.length?{revenue:mean(members.map(customer=>customer.orders[0].total)),profit:mean(members.map(customer=>customer.orders[0].profit))}:null;
    let cost:{status:'not_ad'|'no_spend'|'no_customers'|'ok';channel:AdChannel|null;connected:boolean;spend:number;customers:number;perCustomer:number|null};
    if(!info.ad)cost={status:'not_ad',channel:null,connected:false,spend:0,customers:0,perCustomer:null};
    else {
      const total=Math.max(0,spend[info.ad]||0),newSince=members.filter(customer=>customer.first>=costStart).length;
      cost={channel:info.ad,connected:Boolean(connected[info.ad]),spend:total,customers:newSince,perCustomer:total>0&&newSince>0?total/newSince:null,status:total<=0?'no_spend':newSince===0?'no_customers':'ok'};
    }
    // Recupero: el primer punto de la curva (con clientes suficientes) en el que lo que dejó un cliente
    // en promedio alcanza lo que costó conseguirlo.
    let payback:{status:'first'|'days'|'not_yet'|'too_early';days:number|null;checkedDays:number|null}|null=null;
    if(cost.perCustomer!==null){
      const solid=curve.filter(item=>item.eligible>=MIN_SAMPLE);
      const hit=solid.find(item=>item.profit>=cost.perCustomer!);
      const checked=solid.length?solid[solid.length-1].days:null;
      payback=hit?{status:hit.days===0?'first':'days',days:hit.days,checkedDays:checked}:{status:checked!==null&&checked>=30?'not_yet':'too_early',days:null,checkedDays:checked};
    }
    const anon=data.anonymous.get(key)||null;
    return {
      key,label:info.label,color:info.color,note:info.note,ad:info.ad,
      customers:members.length,first,curve,horizons,repeat,repeatShown,valueShown,cost,payback,
      // Ventas sin cliente identificado (Mercado Libre, punto de venta): solo cuántas y cuánto dejan.
      anonymous:anon?{orders:anon.orders,revenue:anon.revenue,profitPerOrder:anon.orders?anon.profit/anon.orders:0}:null,
      // Para que la primera compra pague al cliente, conseguirlo tiene que costar esto o menos.
      breakEvenCost:first?Math.max(0,first.profit):null,
    };
  }).sort((a,b)=>Number(Boolean(b.ad))-Number(Boolean(a.ad))||b.customers-a.customers||(b.anonymous?.orders||0)-(a.anonymous?.orders||0));
  // utm_source que se pueden asignar a mano: las que Rentia no reconoce y las que la tienda ya eligió.
  const sources=new Map<string,{source:string;customers:number;origin:OriginKey}>();
  for(const customer of data.customers){
    if(!customer.source||!['other_utm','meta_ads','google_ads','tiktok_ads','social','email'].includes(customer.origin))continue;
    const item=sources.get(customer.source)||{source:customer.source,customers:0,origin:customer.origin};
    item.customers++;sources.set(customer.source,item);
  }
  const unknownCustomers=data.customers.filter(customer=>customer.origin==='unknown').length;
  return {
    windowStart:data.windowStart,windowDay:data.windowDay,today:data.today,costSince:data.costSince,
    newCustomers:data.customers.length,unknownCustomers,returningOrders:data.returningOrders,
    coverage:data.coverage,origins,
    sources:[...sources.values()].sort((a,b)=>b.customers-a.customers||a.source.localeCompare(b.source)),
  };
}

export type OriginReport=ReturnType<typeof originReport>;

// Lee y limpia lo que guarda la tienda: plazo y mapeo de utm_source.
export function normalizeSourceMap(value:unknown):SourceMap {
  const out:SourceMap={};
  if(!value||typeof value!=='object'||Array.isArray(value))return out;
  for(const [raw,origin] of Object.entries(value as Record<string,unknown>).slice(0,50)){
    const key=sourceKey(raw);
    if(key&&typeof origin==='string'&&(MAPPABLE_ORIGINS as readonly string[]).includes(origin))out[key]=origin as MappableOrigin;
  }
  return out;
}
export const normalizeWindowMonths=(value:unknown)=>(WINDOW_MONTHS as readonly number[]).includes(Number(value))?Number(value):DEFAULT_WINDOW_MONTHS;

// Primer día del plazo: hoy (Argentina) menos N meses de calendario.
export function windowStartDay(today:string,months:number) {
  const [year,month,day]=today.split('-').map(Number);
  const target=new Date(Date.UTC(year,month-1-months,1));
  const last=new Date(Date.UTC(target.getUTCFullYear(),target.getUTCMonth()+1,0)).getUTCDate();
  target.setUTCDate(Math.min(day,last));
  return target.toISOString().slice(0,10);
}
