// Datos de ejemplo para la demo del panel en la página principal (components/site/panel-demo-app.tsx).
// Es una tienda inventada de cosmética: nada sale de la base ni de ninguna cuenta real.
// Todo se arma a partir de órdenes de ejemplo (una por línea, con su costo, envío, comisión,
// impuestos y empaque), así que facturación − costos = ganancia en cada vista, y los totales por
// producto, canal y día coinciden. Cada día usa siempre las mismas órdenes (la semilla es la fecha),
// así el dashboard de 30 días y el estado de resultados del mes muestran las mismas ventas.
import type { ChannelRow, Dashboard, GoogleAdsSummary, MetaAccount, MetaAdsData, MetaCampaign, OrderRow, ProductAnalyticsRow, SyncState, TiktokAdsSummary, TimelinePoint } from '../app/panel/shared';
import type { MeliCampaignInput } from './campaign-profit';

export const DEMO_STORE_NAME='Tu tienda';
export const DEMO_DAYS=30;

type Channel='tiendanube'|'mercadolibre'|'shopify';
const CHANNELS:Channel[]=['tiendanube','mercadolibre','shopify'];
const CHANNEL_LABEL:Record<Channel,string>={tiendanube:'Tiendanube',mercadolibre:'Mercado Libre',shopify:'Shopify'};
// Parte de las órdenes de cada canal.
const CHANNEL_SHARE:Record<Channel,number>={tiendanube:.64,mercadolibre:.29,shopify:.07};

type DemoProduct={id:number;sku:string;name:string;category:string;price:number;meliPrice:number;cost:number;stock:number;weights:Record<Channel,number>;double:number};
// La crema hidratante es la estrella. El protector solar es el más vendido, pero con el envío gratis de la promo y su costo pierde plata.
const PRODUCTS:DemoProduct[]=[
  {id:101,sku:'CRE-HID-50',name:'Crema hidratante 50 ml',category:'Cremas',price:24900,meliPrice:27900,cost:8200,stock:146,weights:{tiendanube:20,mercadolibre:18,shopify:30},double:.08},
  {id:102,sku:'CRE-NIA-50',name:'Crema niacinamida 50 ml',category:'Cremas',price:21500,meliPrice:23900,cost:7100,stock:212,weights:{tiendanube:16,mercadolibre:14,shopify:20},double:.05},
  {id:103,sku:'KIT-RUT-3P',name:'Kit rutina completa',category:'Kits',price:58900,meliPrice:64900,cost:23800,stock:38,weights:{tiendanube:8,mercadolibre:12,shopify:15},double:0},
  {id:104,sku:'AGU-MIC-400',name:'Agua micelar 400 ml',category:'Limpieza',price:12900,meliPrice:14500,cost:4600,stock:320,weights:{tiendanube:14,mercadolibre:26,shopify:10},double:.28},
  {id:105,sku:'PRO-FPS50-200',name:'Protector solar FPS 50',category:'Protección solar',price:15900,meliPrice:17900,cost:10400,stock:410,weights:{tiendanube:34,mercadolibre:20,shopify:15},double:.06},
  {id:106,sku:'CON-OJO-15',name:'Contorno de ojos 15 ml',category:'Ojos',price:18900,meliPrice:20900,cost:6300,stock:57,weights:{tiendanube:12,mercadolibre:12,shopify:10},double:0},
];

// Comisión de cada canal: Pago Nube + plan de Tiendanube, Shopify Payments y Mercado Libre
// (con el costo fijo por unidad de las publicaciones de menos de $ 33.000).
const COMMISSION:Record<Channel,number>={tiendanube:.075,shopify:.059,mercadolibre:.145};
const MELI_FIXED_UNDER=33000,MELI_FIXED=1200;
const TAX_RATE=.035; // Ingresos brutos.
const PACKAGING:Record<Channel,number>={tiendanube:420,shopify:420,mercadolibre:300};
const MONTHLY_FIXED=2350000; // Sueldos, depósito y sistemas.
const BASE_ORDERS_PER_DAY=40;
const AR_OFFSET=3*60*60*1000;
const DAY=24*60*60*1000;

function shippingFor(channel:Channel,product:DemoProduct,total:number) {
  if(channel==='mercadolibre')return total>=MELI_FIXED_UNDER?7200:0;
  if(product.id===105)return 4900; // Promo de envío gratis en el protector.
  return total>=45000?6400:0;
}

// Número pseudoaleatorio estable a partir de un texto (la fecha): siempre da lo mismo.
function seeded(text:string) {
  let hash=2166136261;
  for(let index=0;index<text.length;index++){hash^=text.charCodeAt(index);hash=Math.imul(hash,16777619);}
  let state=hash>>>0;
  return ()=>{state=(state+0x6D2B79F5)>>>0;let value=state;value=Math.imul(value^value>>>15,value|1);value^=value+Math.imul(value^value>>>7,value|61);return ((value^value>>>14)>>>0)/4294967296;};
}
function pick<T>(items:Array<[T,number]>,random:number):T {
  const total=items.reduce((sum,[,weight])=>sum+weight,0);let roll=random*total;
  for(const [item,weight] of items){roll-=weight;if(roll<=0)return item;}
  return items[items.length-1][0];
}

const dayMs=(day:string)=>Date.parse(`${day}T00:00:00Z`);
const shiftDay=(day:string,offset:number)=>new Date(dayMs(day)+offset*DAY).toISOString().slice(0,10);
export const argentinaToday=(now:Date)=>new Date(now.getTime()-AR_OFFSET).toISOString().slice(0,10);
const daysInMonth=(day:string)=>{const [year,month]=day.split('-').map(Number);return new Date(Date.UTC(year,month,0)).getUTCDate();};
// La tienda crece de a poco: los días más viejos venden un poco menos.
const growth=(day:string,today:string)=>Math.max(.4,Math.pow(.9965,Math.max(0,(dayMs(today)-dayMs(day))/DAY)));

const HOUR_WEIGHTS=[.6,.4,.2,.1,.1,.2,.4,.8,1.2,1.6,1.9,2,1.8,1.6,1.5,1.5,1.6,1.7,1.9,2.2,2.4,2.3,1.8,1.1];
const WEEKDAY=[.8,1.08,1.03,1,1.05,.97,.78]; // Domingo a sábado.

type DemoOrder={day:string;minute:number;channel:Channel;product:DemoProduct;quantity:number;unitPrice:number;total:number;productCost:number;shipping:number;commission:number;tax:number;additional:number;profit:number;sequence:number};

function ordersForDay(day:string,today:string):DemoOrder[] {
  const random=seeded(`rentia-demo:${day}`);
  const weekday=WEEKDAY[new Date(`${day}T12:00:00Z`).getUTCDay()];
  const count=Math.round(BASE_ORDERS_PER_DAY*weekday*growth(day,today)*(.86+random()*.28));
  const orders:DemoOrder[]=[];
  for(let index=0;index<count;index++) {
    const channel=pick(CHANNELS.map(item=>[item,CHANNEL_SHARE[item]] as [Channel,number]),random());
    const product=pick(PRODUCTS.map(item=>[item,item.weights[channel]] as [DemoProduct,number]),random());
    const quantity=random()<product.double?2:1;
    const unitPrice=channel==='mercadolibre'?product.meliPrice:product.price;
    const total=unitPrice*quantity;
    const productCost=product.cost*quantity;
    const shipping=shippingFor(channel,product,total);
    const commission=Math.round(total*COMMISSION[channel])+(channel==='mercadolibre'&&unitPrice<MELI_FIXED_UNDER?MELI_FIXED*quantity:0);
    const tax=Math.round(total*TAX_RATE);
    const additional=PACKAGING[channel];
    const hour=pick(HOUR_WEIGHTS.map((weight,item)=>[item,weight] as [number,number]),random());
    const minute=hour*60+Math.floor(random()*60);
    orders.push({day,minute,channel,product,quantity,unitPrice,total,productCost,shipping,commission,tax,additional,profit:total-productCost-shipping-commission-tax-additional,sequence:0});
  }
  orders.sort((a,b)=>a.minute-b.minute);
  // Números de orden correlativos y estables (los de Mercado Libre son largos, como los reales).
  const base=Math.round((dayMs(day)-dayMs('2026-01-01'))/DAY)*48;
  orders.forEach((order,index)=>{order.sequence=base+index;});
  return orders;
}

// Una devolución cada tantos días (siempre de Tiendanube): se pierde el envío de ida y vuelta.
function refundLossForDay(day:string) { return Math.round(dayMs(day)/DAY)%9===4?9800:0; }

type Campaign={platform:'meta'|'google'|'tiktok'|'meli';id:string;name:string;daily:number;roas:number;budget?:boolean;objective?:string;bid?:string;started?:string;ctr:number;cpc:number;product?:number};
// ROAS fijos elegidos contra el margen de la tienda (≈ 35 % antes de publicidad, equilibrio ≈ 2,8x):
// algunas campañas son rentables, otras quedan al límite y otras pierden plata.
const CAMPAIGNS:Campaign[]=[
  {platform:'meta',id:'120210984411',name:'Prospección · Crema hidratante',daily:17500,roas:4.6,budget:true,objective:'OUTCOME_SALES',bid:'LOWEST_COST_WITHOUT_CAP',started:'2026-09-02',ctr:.018,cpc:118},
  {platform:'meta',id:'120210984502',name:'Retargeting · Carrito abandonado',daily:8600,roas:7.4,budget:true,objective:'OUTCOME_SALES',bid:'LOWEST_COST_WITHOUT_CAP',started:'2026-08-14',ctr:.027,cpc:96},
  {platform:'meta',id:'120210984619',name:'Advantage+ · Catálogo completo',daily:14200,roas:2.97,budget:true,objective:'PRODUCT_CATALOG_SALES',bid:'COST_CAP',started:'2026-10-20',ctr:.015,cpc:132},
  {platform:'meta',id:'120210984733',name:'Protector FPS 50 · Verano',daily:8100,roas:1.7,budget:true,objective:'OUTCOME_SALES',bid:'LOWEST_COST_WITHOUT_CAP',started:'2026-11-10',ctr:.014,cpc:141},
  {platform:'google',id:'21458830112',name:'Search · Marca',daily:4700,roas:8.6,ctr:.071,cpc:84},
  {platform:'google',id:'21458830245',name:'Performance Max · Skincare',daily:12600,roas:2.94,ctr:.012,cpc:152},
  {platform:'tiktok',id:'1817330056021',name:'Spark Ads · Rutina en 3 pasos',daily:6300,roas:3.9,ctr:.011,cpc:74},
  {platform:'tiktok',id:'1817330056188',name:'UGC · Contorno de ojos',daily:4000,roas:1.6,ctr:.009,cpc:69},
  {platform:'meli',id:'PADS-KIT',name:'Product Ads · Kit rutina completa',daily:5000,roas:6.8,ctr:.006,cpc:42,product:103},
  {platform:'meli',id:'PADS-FPS50',name:'Product Ads · Protector solar',daily:3000,roas:2.3,ctr:.005,cpc:38,product:105},
];
// Escala de toda la inversión publicitaria (≈ 13 % de la facturación).
const AD_SCALE=1.45;
type CampaignDay={spend:number;value:number;impressions:number;clicks:number};
// Presupuesto diario de la campaña (Meta): un poco arriba de lo que gasta en promedio.
const dailyBudget=(campaign:Campaign)=>campaign.budget?Math.round(campaign.daily*AD_SCALE*1.08/500)*500:0;
// share: parte del día ya transcurrida (hoy las plataformas informan lo gastado hasta ahora).
function campaignDay(campaign:Campaign,day:string,today:string,share=1):CampaignDay {
  const random=seeded(`rentia-ads:${campaign.id}:${day}`);
  const spend=Math.round(share*campaign.daily*AD_SCALE*(.84+random()*.32)*Math.max(.6,Math.pow(.998,Math.max(0,(dayMs(today)-dayMs(day))/DAY))));
  const value=Math.round(spend*campaign.roas*(.82+random()*.36));
  const clicks=Math.max(1,Math.round(spend/campaign.cpc*(.9+random()*.2)));
  return {spend,value,impressions:Math.round(clicks/campaign.ctr),clicks};
}

type Totals={orders:number;revenue:number;productCost:number;shipping:number;commissions:number;taxes:number;additional:number;profit:number;refundLoss:number};
const emptyTotals=():Totals=>({orders:0,revenue:0,productCost:0,shipping:0,commissions:0,taxes:0,additional:0,profit:0,refundLoss:0});
function add(totals:Totals,order:DemoOrder) {
  totals.orders++;totals.revenue+=order.total;totals.productCost+=order.productCost;totals.shipping+=order.shipping;totals.commissions+=order.commission;totals.taxes+=order.tax;totals.additional+=order.additional;totals.profit+=order.profit;
}

type CampaignTotals={campaign:Campaign}&CampaignDay&{purchases:number};
// Resumen de un rango de días (de start a end inclusive). El día de hoy solo cuenta las órdenes
// que ya entraron a esta hora.
function summarize(start:string,end:string,now:Date) {
  const today=argentinaToday(now);
  const nowMinute=Math.floor((now.getTime()-AR_OFFSET-dayMs(today))/60000);
  const days:string[]=[];for(let day=start;day<=end;day=shiftDay(day,1))days.push(day);
  const orders:DemoOrder[]=[];
  const channelTotals=new Map<Channel,Totals>(CHANNELS.map(channel=>[channel,emptyTotals()]));
  const total=emptyTotals();
  const timeline:TimelinePoint[]=[];
  const channelTimelines:Record<string,TimelinePoint[]>={tiendanube:[],mercadolibre:[],shopify:[]};
  const metaTimeline:TimelinePoint[]=[],googleTimeline:TimelinePoint[]=[],tiktokTimeline:TimelinePoint[]=[];
  const campaignTotals=new Map<string,CampaignTotals>(CAMPAIGNS.map(campaign=>[campaign.id,{campaign,spend:0,value:0,impressions:0,clicks:0,purchases:0}]));
  const metaDaily:MetaAdsData['daily']=[];
  const metaSpendRows:Array<{campaign:string;date:string;spend:number}>=[];
  let fixed=0;
  for(const day of days) {
    if(day>today)break;
    const dayOrders=ordersForDay(day,today).filter(order=>day<today||order.minute<=nowMinute);
    orders.push(...dayOrders);
    const dayTotals=emptyTotals();
    const dayChannel=new Map<Channel,Totals>(CHANNELS.map(channel=>[channel,emptyTotals()]));
    for(const order of dayOrders){add(total,order);add(dayTotals,order);add(channelTotals.get(order.channel)!,order);add(dayChannel.get(order.channel)!,order);}
    const refund=day<today?refundLossForDay(day):0;
    total.refundLoss+=refund;channelTotals.get('tiendanube')!.refundLoss+=refund;
    // Publicidad del día (hoy, lo gastado hasta esta hora).
    const dayShare=day<today?1:Math.max(0,Math.min(1,nowMinute/1440));
    const ads={meta:{spend:0,value:0,impressions:0,clicks:0},google:{spend:0,value:0,impressions:0,clicks:0},tiktok:{spend:0,value:0,impressions:0,clicks:0},meli:{spend:0,value:0,impressions:0,clicks:0}};
    for(const campaign of CAMPAIGNS) {
      const result=campaignDay(campaign,day,today,dayShare),bucket=ads[campaign.platform],sum=campaignTotals.get(campaign.id)!;
      bucket.spend+=result.spend;bucket.value+=result.value;bucket.impressions+=result.impressions;bucket.clicks+=result.clicks;
      if(campaign.platform==='meta')metaSpendRows.push({campaign:campaign.id,date:day,spend:result.spend});
      sum.spend+=result.spend;sum.value+=result.value;sum.impressions+=result.impressions;sum.clicks+=result.clicks;
    }
    const adSpend=ads.meta.spend+ads.google.spend+ads.tiktok.spend+ads.meli.spend;
    const dayFixed=MONTHLY_FIXED/daysInMonth(day)*dayShare;
    fixed+=dayFixed;
    const operating=(row:Totals)=>row.productCost+row.shipping+row.commissions+row.taxes+row.additional;
    timeline.push({date:day,orders:dayTotals.orders,storeRevenue:dayTotals.revenue,externalRevenue:0,profit:dayTotals.profit-refund-adSpend-dayFixed,adSpend,operatingCosts:operating(dayTotals),adsDeducted:adSpend,fixedCosts:dayFixed});
    for(const channel of CHANNELS){const row=dayChannel.get(channel)!;const productAds=channel==='mercadolibre'?ads.meli.spend:0;channelTimelines[channel].push({date:day,orders:row.orders,storeRevenue:row.revenue,externalRevenue:0,profit:row.profit-(channel==='tiendanube'?refund:0)-productAds,adSpend:productAds,operatingCosts:operating(row)});}
    metaTimeline.push({date:day,orders:0,storeRevenue:0,externalRevenue:0,profit:0,adSpend:ads.meta.spend,operatingCosts:0});
    googleTimeline.push({date:day,orders:0,storeRevenue:ads.google.value,externalRevenue:0,profit:0,adSpend:ads.google.spend,operatingCosts:0});
    tiktokTimeline.push({date:day,orders:0,storeRevenue:ads.tiktok.value,externalRevenue:0,profit:0,adSpend:ads.tiktok.spend,operatingCosts:0});
    metaDaily.push({date:day,spend:ads.meta.spend,impressions:ads.meta.impressions,clicks:ads.meta.clicks,purchases:0,purchase_value:ads.meta.value});
  }
  // Compras atribuidas: valor atribuido sobre el ticket promedio de la tienda online.
  const storeAov=(()=>{const row=channelTotals.get('tiendanube')!;return row.orders?row.revenue/row.orders:20000;})();
  const meliAov=(()=>{const row=channelTotals.get('mercadolibre')!;return row.orders?row.revenue/row.orders:20000;})();
  for(const row of campaignTotals.values())row.purchases=Math.max(row.value>0?1:0,Math.round(row.value/(row.campaign.platform==='meli'?meliAov:storeAov)));
  for(const point of metaDaily)point.purchases=Math.round(point.purchase_value/storeAov);
  return {days,today,orders,total,channelTotals,timeline,channelTimelines,metaTimeline,googleTimeline,tiktokTimeline,campaignTotals:[...campaignTotals.values()],metaDaily,metaSpendRows,fixed:Math.round(fixed)};
}
type Summary=ReturnType<typeof summarize>;

function platformSum(summary:Summary,platform:Campaign['platform']) {
  return summary.campaignTotals.filter(row=>row.campaign.platform===platform).reduce((sum,row)=>({spend:sum.spend+row.spend,value:sum.value+row.value,impressions:sum.impressions+row.impressions,clicks:sum.clicks+row.clicks,purchases:sum.purchases+row.purchases}),{spend:0,value:0,impressions:0,clicks:0,purchases:0});
}

function channelRows(summary:Summary,meliAdSpend:number):ChannelRow[] {
  const rows:ChannelRow[]=CHANNELS.map(channel=>{
    const row=summary.channelTotals.get(channel)!;
    const profit=row.profit-row.refundLoss;
    const base:ChannelRow={provider:channel,label:CHANNEL_LABEL[channel],orders:row.orders,revenue:row.revenue,netRevenue:row.revenue-row.shipping-row.commissions-row.taxes,profit,aov:row.orders?row.revenue/row.orders:0,costCoverage:true,completeOrders:row.orders,pendingOrders:0,productCost:row.productCost,shipping:row.shipping,commissions:row.commissions,taxes:row.taxes,additional:row.additional,refundLoss:row.refundLoss,refundPending:0,refundOrders:row.refundLoss?Math.round(row.refundLoss/9800):0};
    return channel==='mercadolibre'?{...base,profitBeforeAds:profit,profit:profit-meliAdSpend,adSpend:meliAdSpend,adsCoverage:true}:base;
  });
  rows.push({provider:'external',label:'Facturación externa',orders:0,revenue:0,netRevenue:0,profit:null,aov:0,costCoverage:false,completeOrders:0,pendingOrders:0});
  return rows;
}

function metricsOf(summary:Summary) {
  const {total}=summary;
  const meta=platformSum(summary,'meta'),google=platformSum(summary,'google'),tiktok=platformSum(summary,'tiktok'),meli=platformSum(summary,'meli');
  const totalAdSpend=meta.spend+google.spend+tiktok.spend+meli.spend;
  const profitBeforeAds=total.profit-total.refundLoss;
  const profit=profitBeforeAds-totalAdSpend-summary.fixed;
  return {meta,google,tiktok,meli,metrics:{
    refundLoss:total.refundLoss,meliAdSpend:meli.spend,meliAdsComparable:true,
    tiktokAdSpend:tiktok.spend,tiktokAdsComparable:true,tiktokReportedRevenue:tiktok.value,tiktokPurchases:tiktok.purchases,tiktokCurrency:'ARS',tiktokRoas:tiktok.spend?tiktok.value/tiktok.spend:0,tiktokCpa:tiktok.purchases?tiktok.spend/tiktok.purchases:0,
    googleAdSpend:google.spend,googleAdsComparable:true,googleReportedRevenue:google.value,googleConversions:google.purchases,googleCurrency:'ARS',googleRoas:google.spend?google.value/google.spend:0,googleCpa:google.purchases?google.spend/google.purchases:0,
    totalAdSpend,revenue:total.revenue,externalRevenue:0,totalRevenue:total.revenue,profitBeforeAds,profit,margin:total.revenue?profit/total.revenue*100:0,
    orders:total.orders,externalOrders:0,totalOrders:total.orders,aov:total.orders?total.revenue/total.orders:0,totalAov:total.orders?total.revenue/total.orders:0,
    netRevenue:total.revenue-total.shipping-total.commissions-total.taxes,productCost:total.productCost,shipping:total.shipping,commissions:total.commissions,taxes:total.taxes,additional:total.additional,
    fixedCosts:summary.fixed,marginBeforeFixed:total.revenue?(profit+summary.fixed)/total.revenue*100:0,
    adSpend:meta.spend,metaReportedRevenue:meta.value,metaPurchases:meta.purchases,reportedRoas:meta.spend?meta.value/meta.spend:0,blendedRoas:totalAdSpend?total.revenue/totalAdSpend:0,cpa:meta.purchases?meta.spend/meta.purchases:0,adSpendComparable:true,metaCurrency:'ARS',
  } satisfies Dashboard['metrics']};
}

function orderRow(order:DemoOrder):OrderRow {
  const created=new Date(dayMs(order.day)+AR_OFFSET+order.minute*60000+(order.sequence%47)*1000).toISOString();
  const number=order.channel==='mercadolibre'?String(2000011000000+order.sequence*7):String(18000+order.sequence);
  return {provider:order.channel,external_order_id:`${order.channel}-${order.sequence}`,order_number:number,currency:'ARS',status:'paid',payment_status:'paid',payment_method:order.channel==='mercadolibre'?'Mercado Pago':'Tarjeta de crédito',shipping_status:'shipped',source_shipping_cost:order.shipping,source_commission_cost:order.commission,manual_commission_cost:null,total:order.total,source_created_at:created,product_cost:order.productCost,shipping_cost:order.shipping,shipping_source:order.channel,commission_cost:order.commission,commission_source:order.channel,commission_missing_reason:null,tax_cost:order.tax,additional_cost:order.additional,profit:order.profit,margin:order.total?order.profit/order.total*100:0,
    items:[{external_product_id:String(order.product.id),external_variant_id:`${order.product.id}1`,external_line_id:`${order.sequence}-1`,name:order.product.name,sku:order.product.sku,quantity:order.quantity,unit_price:order.unitPrice,unit_cost:order.product.cost,cost_source:'manual'}]};
}

const DEMO_ACCOUNT_IDS={meta:'act_2741093388',google:'463-118-9027',tiktok:'7301556482019'};
function sync(now:Date,minutesAgo:number):SyncState {
  const at=new Date(now.getTime()-minutesAgo*60000).toISOString();
  return {status:'idle',last_started_at:at,last_completed_at:at,last_error:null,orders_synced:0,products_synced:0,details_version:1,webhook_status:'active',last_webhook_at:at,webhooks_registered_at:at,webhook_error:null};
}

function buildDashboard(summary:Summary,now:Date):Dashboard {
  const {google,tiktok,meli,metrics}=metricsOf(summary);
  const metaAccount:MetaAccount={external_account_id:DEMO_ACCOUNT_IDS.meta,name:'Tu tienda · Ads',currency:'ARS',timezone_name:'America/Argentina/Buenos_Aires',account_status:1,selected:1,synced_at:now.toISOString()};
  const byPlatform=(platform:Campaign['platform'])=>summary.campaignTotals.filter(row=>row.campaign.platform===platform);
  const orders=summary.orders.slice(-40).reverse().map(orderRow);
  const totalOrders=summary.total.orders;
  const dimension={complete:totalOrders,total:totalOrders,missing:0,percent:100};
  return {
    historyFrom:null,
    tiktokAds:{connected:true,selected:{external_account_id:DEMO_ACCOUNT_IDS.tiktok,name:'Tu tienda · TikTok',currency:'ARS',timezone_name:'America/Argentina/Buenos_Aires',account_status:'STATUS_ENABLE',selected:1,history_synced_at:now.toISOString(),synced_at:now.toISOString()},sync:sync(now,12),summary:{spend:tiktok.spend,impressions:tiktok.impressions,clicks:tiktok.clicks,purchases:tiktok.purchases,purchaseValue:tiktok.value},campaigns:byPlatform('tiktok').map(row=>({external_campaign_id:row.campaign.id,name:row.campaign.name,spend:row.spend,impressions:row.impressions,clicks:row.clicks,purchases:row.purchases,purchase_value:row.value}))} satisfies TiktokAdsSummary,
    googleAds:{connected:true,selected:{external_account_id:DEMO_ACCOUNT_IDS.google,name:'Tu tienda · Google Ads',currency:'ARS',timezone_name:'America/Argentina/Buenos_Aires',account_status:'ENABLED',login_customer_id:null,selected:1,history_synced_at:now.toISOString(),synced_at:now.toISOString()},sync:sync(now,15),summary:{spend:google.spend,impressions:google.impressions,clicks:google.clicks,conversions:google.purchases,conversionsValue:google.value},campaigns:byPlatform('google').map(row=>({external_campaign_id:row.campaign.id,name:row.campaign.name,status:'ENABLED',spend:row.spend,impressions:row.impressions,clicks:row.clicks,conversions:row.purchases,conversions_value:row.value}))} satisfies GoogleAdsSummary,
    metrics,
    ads:{connected:true,selected:metaAccount,sync:sync(now,9)},
    integrations:{tiendanube:{paymentAccess:true}},
    orders,
    paymentMethods:['Tarjeta de crédito','Mercado Pago','Transferencia'],
    products:[],
    metaTimeline:summary.metaTimeline,googleTimeline:summary.googleTimeline,tiktokTimeline:summary.tiktokTimeline,
    timeline:summary.timeline,channelTimelines:summary.channelTimelines,
    channels:channelRows(summary,meli.spend),
    exchangeRate:null,
    sync:sync(now,4),
    quality:{score:100,status:'excellent',totalOrders,completeOrders:totalOrders,coveredRevenue:summary.total.revenue,coveredProfit:metrics.profitBeforeAds,configurationSaved:true,dimensions:{products:dimension,shipping:dimension,commissions:dimension,taxes:dimension},incompleteOrders:[]},

  };
}

function productRows(summary:Summary):ProductAnalyticsRow[] {
  const days=Math.max(1,summary.days.length);
  return PRODUCTS.map(product=>{
    const lines=summary.orders.filter(order=>order.product.id===product.id);
    const sum=(pick:(order:DemoOrder)=>number)=>lines.reduce((total,order)=>total+pick(order),0);
    const units=sum(order=>order.quantity),revenue=sum(order=>order.total),productCost=sum(order=>order.productCost),shipping=sum(order=>order.shipping),commission=sum(order=>order.commission),tax=sum(order=>order.tax),additional=sum(order=>order.additional);
    const totalCosts=productCost+shipping+commission+tax+additional,profit=revenue-totalCosts,perDay=units/days;
    return {categories:JSON.stringify([product.category]),product_id:product.id,rentia_archived:0,variant_id:product.id*10+1,provider:'tiendanube',external_product_id:String(product.id),external_variant_id:`${product.id}1`,sku:product.sku,price:product.price,effective_cost:product.cost,stock:product.stock,product_name:product.name,image_url:null,cost_source:'manual',units_sold:units,orders:lines.length,revenue,product_cost:productCost,shipping_cost:shipping,commission_cost:commission,commission_pending:false,commission_estimated:false,tax_cost:tax,additional_cost:additional,total_costs:totalCosts,profit,margin:revenue?profit/revenue*100:0,sales_per_day:perDay,days_stock:perDay>0?product.stock/perDay:null,currency:'ARS'};
  });
}

function metaAdsData(summary:Summary,now:Date,account:MetaAccount):MetaAdsData {
  const meta=platformSum(summary,'meta');
  const campaigns:MetaCampaign[]=summary.campaignTotals.filter(row=>row.campaign.platform==='meta').map(row=>({external_campaign_id:row.campaign.id,name:row.campaign.name,status:'ACTIVE',effective_status:'ACTIVE',daily_budget:dailyBudget(row.campaign),lifetime_budget:0,objective:row.campaign.objective||null,bid_strategy:row.campaign.bid||null,start_time:row.campaign.started?`${row.campaign.started}T03:00:00.000Z`:null,stop_time:null,adset_daily_budget:0,adset_lifetime_budget:0,active_adsets:2,spend:row.spend,impressions:row.impressions,clicks:row.clicks,purchases:row.purchases,purchase_value:row.value,reported_roas:row.spend?row.value/row.spend:0,cpa:row.purchases?row.spend/row.purchases:0}));
  return {accounts:[account],selected:account,sync:sync(now,9),summary:{spend:meta.spend,impressions:meta.impressions,clicks:meta.clicks,purchases:meta.purchases,purchaseValue:meta.value,reportedRoas:meta.spend?meta.value/meta.spend:0,cpa:meta.purchases?meta.spend/meta.purchases:0,ctr:meta.impressions?meta.clicks/meta.impressions*100:0,cpc:meta.clicks?meta.spend/meta.clicks:0},campaigns,daily:summary.metaDaily,pacing:null};
}

function meliCampaigns(summary:Summary):MeliCampaignInput[] {
  return summary.campaignTotals.filter(row=>row.campaign.platform==='meli').map(row=>({id:row.campaign.id,name:row.campaign.name,status:'active',spend:row.spend,attributedRevenue:row.value,units:row.purchases}));
}

// Todo lo que muestra la demo: los últimos 30 días, el período anterior (para las variaciones),
// productos, Meta Ads y las campañas de Product Ads.
export function buildPanelDemo(now=new Date()) {
  const today=argentinaToday(now);
  const start=shiftDay(today,-(DEMO_DAYS-1));
  const current=summarize(start,today,now);
  const previous=summarize(shiftDay(start,-DEMO_DAYS),shiftDay(start,-1),now);
  const dashboard=buildDashboard(current,now);
  return {
    today,
    range:{start,end:today},
    dashboard,
    previousDashboard:buildDashboard(previous,now),
    products:productRows(current),
    previousProducts:productRows(previous),
    metaAds:metaAdsData(current,now,dashboard.ads.selected!),
    meliCampaigns:meliCampaigns(current),
    // Gasto de cada campaña de Meta por día, para el ritmo de gasto (lib/ad-pacing).
    metaSpendRows:current.metaSpendRows,
  };
}

export type DemoIncomeMonth={metrics:{revenue:number;refundLoss:number;productCost:number;shipping:number;commissions:number;taxes:number;additional:number;profitBeforeAds:number;totalAdSpend:number;fixedCosts:number;profit:number;externalRevenue:number;orders:number;metaAdSpend:number;googleAdSpendStore:number;tiktokAdSpendStore:number;meliAdSpend:number;meliAdsComparable:boolean};channels:Array<{provider:string;label:string;orders:number;revenue:number;productCost?:number;shipping?:number;commissions?:number;taxes?:number;profitBeforeAds?:number|null}>};

// Un mes del estado de resultados (AAAA-MM), con las mismas órdenes y la misma publicidad que el dashboard.
// until: hasta qué día (para comparar los mismos días del mes anterior).
export function demoIncomeMonth(month:string,now=new Date(),until?:string):DemoIncomeMonth|null {
  const current=argentinaToday(now),today=until&&until<current?until:current;
  const start=`${month}-01`;
  if(start>today)return null;
  const last=new Date(Date.UTC(Number(month.slice(0,4)),Number(month.slice(5,7)),0)).toISOString().slice(0,10);
  const summary=summarize(start,last>today?today:last,now);
  const {metrics,meli,meta,google,tiktok}=metricsOf(summary);
  return {
    metrics:{metaAdSpend:meta.spend,googleAdSpendStore:google.spend,tiktokAdSpendStore:tiktok.spend,meliAdSpend:meli.spend,meliAdsComparable:true,revenue:metrics.revenue,refundLoss:metrics.refundLoss,productCost:metrics.productCost,shipping:metrics.shipping,commissions:metrics.commissions,taxes:metrics.taxes,additional:metrics.additional,profitBeforeAds:metrics.profitBeforeAds,totalAdSpend:metrics.totalAdSpend,fixedCosts:metrics.fixedCosts,profit:metrics.profit,externalRevenue:0,orders:metrics.orders},
    channels:channelRows(summary,meli.spend).filter(row=>row.provider!=='external').map(row=>({provider:row.provider,label:row.label,orders:row.orders,revenue:row.revenue,productCost:row.productCost,shipping:row.shipping,commissions:row.commissions,taxes:row.taxes,profitBeforeAds:row.profitBeforeAds??row.profit})),
  };
}

// Quién cobró las comisiones y qué son los costos fijos de ese mes, para abrir los renglones.
export function demoIncomeDetail(month:string,now=new Date()) {
  const data=demoIncomeMonth(month,now),fixed=data?.metrics.fixedCosts||0;
  const commissions=(data?.channels||[]).filter(row=>row.commissions).map(row=>({label:row.provider==='tiendanube'?'Pago Nube':row.label,amount:row.commissions||0,estimated:0}));
  return {firstMonth:null,visibleFrom:null,commissions,fixed:fixed?[{name:'Alquiler y servicios',amount:fixed}]:[],withheld:0};
}

// El mes anterior al actual (el último mes cerrado), para abrir el estado de resultados ahí.
export function lastClosedMonth(now=new Date()) {
  const today=argentinaToday(now);
  const [year,month]=today.split('-').map(Number);
  return new Date(Date.UTC(year,month-2,1)).toISOString().slice(0,7);
}

// Para la sección "centro de control" de la portada: la última venta de Tiendanube de hoy desglosada
// y la plata por cobrar, con las mismas órdenes del panel de ejemplo.
// Pago Nube libera a los 7 días de la venta, descontada su comisión. Mercado Libre libera al
// entregar: las ventas de los últimos 3 días siguen en camino (menos el cargo por venta y el envío).
const DEMO_PAYOUT_DAYS=7;
export type DemoSale={number:number;day:string;today:boolean;clock:string;product:string;quantity:number;unitPrice:number;total:number;productCost:number;shipping:number;commission:number;tax:number;additional:number;profit:number};
export type DemoFinance={sale:DemoSale|null;payouts:Array<{date:string;amount:number;orders:number}>;meli:{amount:number;orders:number};payoutDays:number};
export function demoFinance(now=new Date()):DemoFinance {
  const today=argentinaToday(now);
  const nowMinute=Math.floor((now.getTime()-AR_OFFSET-dayMs(today))/60000);
  const recent:DemoOrder[]=[];
  for(let back=DEMO_PAYOUT_DAYS;back>=0;back--){const day=shiftDay(today,-back);recent.push(...ordersForDay(day,today).filter(order=>day<today||order.minute<=nowMinute));}
  const store=recent.filter(order=>order.channel==='tiendanube');
  const last=[...store].reverse().find(order=>order.product.id===101)||store[store.length-1];
  const clock=(minute:number)=>`${String(Math.floor(minute/60)).padStart(2,'0')}:${String(minute%60).padStart(2,'0')}`;
  const sale=last?{number:last.sequence,day:last.day,today:last.day===today,clock:clock(last.minute),product:last.product.name,quantity:last.quantity,unitPrice:last.unitPrice,total:last.total,productCost:last.productCost,shipping:last.shipping,commission:last.commission,tax:last.tax,additional:last.additional,profit:last.profit}:null;
  const byDate=new Map<string,{date:string;amount:number;orders:number}>();
  for(const order of store){
    const date=shiftDay(order.day,DEMO_PAYOUT_DAYS);
    if(date<=today)continue;
    const entry=byDate.get(date)||{date,amount:0,orders:0};
    entry.amount+=order.total-order.commission;entry.orders++;byDate.set(date,entry);
  }
  const meli={amount:0,orders:0};
  for(const order of recent)if(order.channel==='mercadolibre'&&order.day>=shiftDay(today,-2)){meli.amount+=order.total-order.commission-order.shipping;meli.orders++;}
  return {sale,payouts:[...byDate.values()].sort((a,b)=>a.date.localeCompare(b.date)),meli,payoutDays:DEMO_PAYOUT_DAYS};
}
