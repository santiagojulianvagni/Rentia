import { getAccount, getCostRules, getMetaAnalyticsData } from '../db/database';
import { argentinaDay } from '../lib/local-date';
import { brandBreakEven, campaignMargins, campaignProfits, type CampaignProfitRow } from '../lib/campaign-profit';
import { cashflow, MIN_MONTH_ORDERS, type CashflowRule } from '../lib/cashflow';
import { dashboardPayload } from './dashboard-payload';
import { planAnalyticsRange } from './analytics-window';
import { productAnalytics } from './product-analytics';
import { sharedStockRows } from '../lib/stock-packs';
import { stockDepots } from '../lib/stock-depots';

// Resumen en texto de los números de una tienda para Renti con IA. Usa los mismos cálculos que el
// panel (dashboard, productos, campañas y cashflow), así Renti nunca dice algo distinto de lo que
// ve la tienda. Se guarda unos minutos para que varias preguntas seguidas no lo rearmen.

const DAY=86_400_000;
const iso=(value:number)=>new Date(value).toISOString().slice(0,10);
const money=(value:number|null|undefined)=>`$ ${Math.round(Number(value)||0).toLocaleString('es-AR')}`;
const pct=(value:number|null|undefined,digits=1)=>value===null||value===undefined||!Number.isFinite(value)?'s/d':`${(Number(value)).toLocaleString('es-AR',{maximumFractionDigits:digits,minimumFractionDigits:digits})} %`;
const ratio=(value:number|null|undefined)=>value===null||value===undefined||!Number.isFinite(value)||value<=0?'s/d':`${value.toLocaleString('es-AR',{maximumFractionDigits:2,minimumFractionDigits:2})}x`;
// Los nombres de productos y campañas los escribe la tienda: se recortan y se limpian.
const label=(value:unknown)=>String(value??'').replace(/[\u0000-\u001f\u007f<>]/g,' ').replace(/\s+/g,' ').trim().slice(0,80)||'(sin nombre)';

type Payload=Awaited<ReturnType<typeof dashboardPayload>>;
type Metrics=Payload['metrics'];

function periodBlock(title:string,from:string,to:string,payload:Payload) {
  const m:Metrics=payload.metrics;
  const revenue=Number(m.totalRevenue||0);
  const share=(value:number)=>revenue>0?pct(Math.abs(value)/revenue*100):'s/d';
  const ads=Number(m.totalAdSpend||0);
  const lines=[
    `## ${title} (${from} a ${to})`,
    `- Facturación: ${money(revenue)} · órdenes: ${Number(m.totalOrders||0)} · ticket promedio: ${money(Number(m.totalAov||0))}`,
    `- Costo de productos: ${money(Number(m.productCost||0))} (${share(Number(m.productCost||0))})`,
    `- Envíos: ${money(Number(m.shipping||0))} (${share(Number(m.shipping||0))}) · comisiones: ${money(Number(m.commissions||0))} (${share(Number(m.commissions||0))}) · impuestos: ${money(Number(m.taxes||0))} (${share(Number(m.taxes||0))})`,
    `- Otros costos variables: ${money(Number(m.additional||0))} · devoluciones: ${money(Number(m.refundLoss||0))}`,
    `- Ganancia antes de publicidad: ${money(Number(m.profitBeforeAds||0))}`,
    `- Publicidad total: ${money(ads)} (${share(ads)}) · Meta: ${money(Number(m.adSpend||0))} · Mercado Libre Ads: ${money(Number(m.meliAdSpend||0))} · TikTok: ${money(Number(m.tiktokAdSpend||0))} · Google: ${money(Number(m.googleAdSpend||0))} · ROAS de la marca (facturación / publicidad): ${ratio(ads>0?Number(m.revenue||0)/ads:null)}`,
    `- Gastos fijos del período: ${money(Number(m.fixedCosts||0))}`,
    `- Ganancia real (después de publicidad y gastos fijos): ${money(Number(m.profit||0))} · margen real: ${pct(Number(m.margin||0))}`,
  ];
  const quality=payload.quality as {completeOrders?:number;totalOrders?:number}|undefined;
  if (quality&&Number(quality.totalOrders)>Number(quality.completeOrders)) lines.push(`- Ojo: ${Number(quality.totalOrders)-Number(quality.completeOrders)} de ${Number(quality.totalOrders)} órdenes tienen costos incompletos (falta cargar costos de producto o comisiones), así que la ganancia puede estar sobreestimada.`);
  return lines.join('\n');
}

function channelBlock(payload:Payload) {
  const rows=(payload.channels as Array<{label?:string;provider?:string;orders?:number;revenue?:number;profit?:number|null}>|undefined)||[];
  const used=rows.filter(row=>Number(row.revenue||0)>0||Number(row.orders||0)>0);
  if (!used.length) return '';
  return ['## Canales de venta este mes',...used.map(row=>`- ${label(row.label||row.provider)}: ${money(Number(row.revenue||0))} en ${Number(row.orders||0)} órdenes · ganancia ${row.profit===null||row.profit===undefined?'sin calcular':money(Number(row.profit))}`)].join('\n');
}

function campaignBlock(rows:CampaignProfitRow[],brand:{breakEven:number|null;roas:number|null}) {
  const channel:Record<string,string>={meta:'Meta',mercadolibre:'Mercado Libre Ads',tiktok:'TikTok',google_ads:'Google Ads'};
  const verdict:Record<string,string>={gana:'gana plata','limite':'al límite',pierde:'pierde plata','sin-margen':'sin margen calculable'};
  const lines=[`## Publicidad este mes`,`- ROAS de equilibrio de la marca: ${ratio(brand.breakEven)} (abajo de eso la publicidad pierde plata) · ROAS actual de la marca: ${ratio(brand.roas)}`];
  if (!rows.length) { lines.push('- No hay campañas con gasto en el período (o la publicidad no está conectada).'); return lines.join('\n'); }
  for (const row of rows.filter(item=>item.spend>0).slice(0,15)) lines.push(`- [${channel[row.channel]||row.channel}] «${label(row.name)}» ${row.active?'activa':'pausada'}: gasto ${money(row.spend)}, ventas atribuidas ${money(row.revenue)}, ROAS ${ratio(row.roas)}, ROAS de equilibrio ${ratio(row.breakEvenRoas)}, ganancia estimada ${money(row.profit)} → ${verdict[row.verdict]||row.verdict}`);
  return lines.join('\n');
}

type ProductRow={product_name:string;units_sold:number;revenue:number;profit:number;stock:number|null;sales_per_day:number;effective_cost:number;rentia_archived:number};
function productBlock(rows:ProductRow[]) {
  const byName=new Map<string,{name:string;units:number;revenue:number;profit:number;stock:number|null;perDay:number;missingCost:boolean}>();
  for (const row of rows) {
    if (Number(row.rentia_archived)) continue;
    const key=label(row.product_name);
    const item=byName.get(key)||{name:key,units:0,revenue:0,profit:0,stock:null as number|null,perDay:0,missingCost:false};
    item.units+=Number(row.units_sold||0);item.revenue+=Number(row.revenue||0);item.profit+=Number(row.profit||0);item.perDay+=Number(row.sales_per_day||0);
    if (row.stock!==null&&row.stock!==undefined) item.stock=(item.stock??0)+Math.max(0,Number(row.stock));
    if (Number(row.units_sold||0)>0&&!(Number(row.effective_cost)>0)) item.missingCost=true;
    byName.set(key,item);
  }
  const sold=[...byName.values()].filter(item=>item.units>0);
  if (!sold.length) return '## Productos este mes\n- Todavía no hay ventas de productos en el período.';
  const line=(item:typeof sold[number])=>`- «${item.name}»: ${item.units} unidades, facturó ${money(item.revenue)}, ganancia antes de publicidad ${money(item.profit)} (margen ${pct(item.revenue>0?item.profit/item.revenue*100:null)})${item.stock!==null?`, stock ${item.stock}${item.perDay>0?` (alcanza ~${Math.round(item.stock/item.perDay)} días)`:''}`:''}${item.missingCost?', FALTA CARGAR EL COSTO':''}`;
  const best=[...sold].sort((a,b)=>b.profit-a.profit).slice(0,10);
  const worst=sold.filter(item=>item.profit<0).sort((a,b)=>a.profit-b.profit).slice(0,5);
  const lowStock=sold.filter(item=>item.stock!==null&&item.perDay>0&&item.stock/item.perDay<=15).sort((a,b)=>a.stock!/a.perDay-b.stock!/b.perDay).slice(0,5);
  const missing=sold.filter(item=>item.missingCost).length;
  return [
    `## Productos este mes (${sold.length} con ventas; ganancia antes de publicidad y gastos fijos)`,
    '### Los que más ganancia dejan',...best.map(line),
    ...(worst.length?['### Los que pierden plata',...worst.map(line)]:[]),
    ...(lowStock.length?['### Stock por terminarse (15 días o menos)',...lowStock.map(line)]:[]),
    ...(missing?[`- ${missing} productos vendidos no tienen costo cargado.`]:[]),
  ].join('\n');
}

function cashflowBlock(result:ReturnType<typeof cashflow>) {
  const status:Record<string,string>={cubierto:'ya cubrió el punto de equilibrio','en-camino':'va camino a cubrirlo','en-riesgo':'en riesgo de no cubrirlo','sin-datos':'sin datos suficientes'};
  return ['## Punto de equilibrio del mes',
    `- Gastos fijos del mes: ${money(result.fixed)} · margen de contribución (después de costos variables y publicidad): ${pct(result.margin===null?null:result.margin*100)}`,
    `- Punto de equilibrio (facturación necesaria para cubrir los gastos fijos): ${result.breakEven===null?'no calculable (el margen no alcanza o no hay gastos fijos cargados)':money(result.breakEven)}`,
    `- Proyección a fin de mes: facturación ${money(result.projectedRevenue)}, ganancia ${money(result.projectedProfit)} · estado: ${status[result.status]||result.status}${result.shortfall>0?` · faltan ${money(result.shortfall)} (${money(result.perDay)} por día)`:''}`,
    `- Días transcurridos: ${result.elapsed} de ${result.totalDays}`,
  ].join('\n');
}

export async function storeSnapshot(userId:string,now=new Date()) {
  const today=argentinaDay(now.toISOString());
  const base=Date.parse(`${today}T00:00:00Z`);
  const month=today.slice(0,7);
  const monthStart=`${month}-01`;
  const prevEnd=iso(Date.parse(`${monthStart}T00:00:00Z`)-DAY),prevStart=`${prevEnd.slice(0,7)}-01`;
  const weekStart=iso(base-6*DAY),prevWeekStart=iso(base-13*DAY),prevWeekEnd=iso(base-7*DAY);
  const recentStart=iso(base-14*DAY),recentEnd=iso(base-DAY);
  const url=(start:string,end:string)=>new URL(`https://rentia.local/api/dashboard?start=${start}&end=${end}`);
  const [account,current,previous,week,prevWeek,recent,products,rulesResult,range]=await Promise.all([
    getAccount(userId),
    dashboardPayload(userId,url(monthStart,today)),
    dashboardPayload(userId,url(prevStart,prevEnd)),
    dashboardPayload(userId,url(weekStart,today)),
    dashboardPayload(userId,url(prevWeekStart,prevWeekEnd)),
    dashboardPayload(userId,url(recentStart,recentEnd)),
    productAnalytics(userId,url(monthStart,today)),
    getCostRules(userId),
    planAnalyticsRange(userId,url(monthStart,today)),
  ]);
  const m=current.metrics;
  // Campañas: igual que la sección Publicidad del panel (solo plataformas con gasto comparable).
  const meta=m.adSpendComparable?await getMetaAnalyticsData(userId,range.days,0,range.range).then(data=>(data.campaigns as Array<Record<string,unknown>>).map(row=>({external_campaign_id:String(row.external_campaign_id),name:String(row.name??''),status:row.status as string|null,effective_status:row.effective_status as string|null,spend:Number(row.spend||0),purchases:Number(row.purchases||0),purchase_value:Number(row.purchase_value||0),daily_budget:row.daily_budget===null||row.daily_budget===undefined?null:Number(row.daily_budget)}))).catch(()=>[]):[];
  const margins=campaignMargins(current as never);
  const campaigns=campaignProfits({meta:meta as never,mercadolibre:m.meliAdsComparable?((current.meliAds as {campaigns?:unknown[]}|null)?.campaigns||[]) as never:[],tiktok:m.tiktokAdsComparable?(current.tiktokAds?.campaigns||[]) as never:[],google:m.googleAdsComparable?(current.googleAds?.campaigns||[]) as never:[],metaMargin:margins.meta,meliMargin:margins.mercadolibre});
  // ROAS de la marca con toda la publicidad contada (cuentas en dólares pasadas a pesos y la cargada a mano), igual que el panel.
  const comparableAds=Number(m.totalAdSpend||0);
  const brand=brandBreakEven(margins.overall,Number(m.revenue||0),comparableAds);
  const recentByDate=new Map((recent.timeline as Array<{date:string;storeRevenue:number}>).map(point=>[point.date.slice(0,10),Number(point.storeRevenue||0)]));
  const recentDaily=Array.from({length:14},(_,index)=>recentByDate.get(iso(base-(14-index)*DAY))||0);
  // Publicidad de los mismos 14 días que el ritmo de venta: misma cuenta que el Cashflow del panel.
  const recentAds=recent.metrics as {totalAdSpend?:number;adSpend?:number};
  // Principio de mes con pocas ventas: lo que deja cada venta sale de los últimos 30 días, igual que en el panel.
  const reference=Number((m as {orders?:number}).orders||0)<MIN_MONTH_ORDERS?(await dashboardPayload(userId,url(iso(base-30*DAY),recentEnd))).metrics:null;
  const flow=cashflow({month,today,metrics:m as never,reference:reference as never,rules:rulesResult.results as unknown as CashflowRule[],recentDaily,recentAdsDaily:Number(recentAds.totalAdSpend??recentAds.adSpend??0)/14});

  const profile=account as unknown as {store_name?:string;business_category?:string;business_category_detail?:string;tax_condition?:string}|null;
  const header=[`# Tienda: ${label(profile?.store_name)}`,`- Hoy es ${today} (hora de Argentina). Moneda: pesos argentinos.`,profile?.business_category?`- Rubro: ${label(profile.business_category_detail||profile.business_category)}`:'',profile?.tax_condition?`- Condición fiscal: ${label(profile.tax_condition)}`:'',current.historyFrom?`- Su plan solo deja ver datos desde ${current.historyFrom}.`:''].filter(Boolean).join('\n');
  return [
    header,
    periodBlock('Este mes hasta hoy',monthStart,today,current),
    periodBlock('Mes anterior completo',prevStart,prevEnd,previous),
    periodBlock('Últimos 7 días',weekStart,today,week),
    periodBlock('Los 7 días anteriores',prevWeekStart,prevWeekEnd,prevWeek),
    channelBlock(current),
    campaignBlock(campaigns,{breakEven:brand.breakEven,roas:brand.roas}),
    productBlock(sharedStockRows(products.products,products.stockLinks) as unknown as ProductRow[]),
    depotBlock(products),
    cashflowBlock(flow),
  ].filter(Boolean).join('\n\n');
}

// Solo si la tienda usa Full: cuánto hay ahí y qué conviene mandar (mismas cuentas que Inventario · Depósitos).
function depotBlock(data:Awaited<ReturnType<typeof productAnalytics>>) {
  const {depots,hasFull,toSend}=stockDepots(data.products.filter(row=>!row.rentia_archived),data.stockLinks,data.stockLocations,{paceDays:data.days});
  if(!hasFull)return '';
  return ['## Dónde está el stock',...depots.map(depot=>`- ${label(depot.name)}: ${depot.units} unidades, ${money(depot.value)} al costo`),toSend.length?`- Conviene mandar a Full: ${toSend.slice(0,5).map(item=>`${item.full!.send} u. de «${label(item.row.product_name)}» (en Full quedan ${item.full!.units})`).join('; ')}`:'- Hoy no hace falta mandar nada a Full'].join('\n');
}

// Unos minutos de memoria por tienda: preguntas seguidas usan el mismo resumen (y la IA lo reutiliza del caché).
const cache=new Map<string,{at:number;text:string}>();
export async function cachedSnapshot(userId:string,ttlMs=10*60_000) {
  const hit=cache.get(userId);
  if (hit&&Date.now()-hit.at<ttlMs) return hit.text;
  const text=await storeSnapshot(userId);
  cache.set(userId,{at:Date.now(),text});
  if (cache.size>500) cache.delete(cache.keys().next().value!);
  return text;
}
// Al apagar Renti en la tienda, el resumen no queda en memoria.
export function forgetSnapshot(userId:string) {
  cache.delete(userId);
}
