// Por dónde llegó cada venta de la tienda online: canal → campaña → anuncio, con lo que dejó y lo que se
// gastó. Sale de las marcas de la página de entrada que Rentia ya guarda (lib/customer-origin.ts decide el canal).
// Mercado Libre y las ventas a mano no tienen página de entrada: quedan afuera y se avisa cuántas son.
// "Te dejó" = ganancia de la venta antes de publicidad; resultado = lo que dejaron − lo gastado en anuncios.
// Cálculo puro: sin base de datos, para probar cada número.
import { classifyOrigin, type AdChannel, type OriginInput, type OriginKey, type SourceMap } from './customer-origin';
import { argentinaDay } from './local-date';

// known: no trae marca, pero el comprador ya había comprado antes. Lo decide quien conoce sus compras (orKnown).
export type ArrivalKey='meta_ads'|'google_ads'|'tiktok_ads'|'social'|'email'|'other_utm'|'renewal'|'known'|'none';
export const ARRIVAL_INFO:Record<ArrivalKey,{label:string;sale:string;color:string;ad:AdChannel|null}>={
  meta_ads:{label:'Anuncios de Meta',sale:'Anuncio de Meta',color:'#3b8cff',ad:'meta'},
  google_ads:{label:'Anuncios de Google',sale:'Anuncio de Google',color:'#ff9f43',ad:'google'},
  tiktok_ads:{label:'Anuncios de TikTok',sale:'Anuncio de TikTok',color:'#ff5c8a',ad:'tiktok'},
  social:{label:'Redes y Google sin pagar',sale:'Redes o Google sin pagar',color:'#c77dff',ad:null},
  email:{label:'Email y WhatsApp',sale:'Email o WhatsApp',color:'#32d583',ad:null},
  other_utm:{label:'Otros links',sale:'Otro link',color:'#94a3b8',ad:null},
  renewal:{label:'Renovaciones de suscripción',sale:'Renovación de suscripción',color:'#f2d06b',ad:null},
  known:{label:'Ya te habían comprado',sale:'Ya te había comprado',color:'#e3ebf3',ad:null},
  none:{label:'No sabemos',sale:'No sabemos',color:'#5b6b7d',ad:null},
};
export const ARRIVAL_KEYS=Object.keys(ARRIVAL_INFO) as ArrivalKey[];

const FREE_SOURCES:Array<[RegExp,string]>=[[/instagram|^ig$/,'Instagram sin pagar'],[/facebook|^fb$/,'Facebook sin pagar'],[/google/,'Google sin pagar'],[/youtube|^yt$/,'YouTube sin pagar'],[/tiktok|^tt$/,'TikTok sin pagar'],[/pinterest/,'Pinterest sin pagar']];
const freeName=(source:string|null)=>FREE_SOURCES.find(([rule])=>source&&rule.test(source))?.[1]||null;

// Nombres que llegan en el link: a veces con %20 de más, o con la llave de Meta sin reemplazar.
function linkName(value:string|null) {
  let name=String(value||'').trim();
  if(/%[0-9a-f]{2}/i.test(name))try{name=decodeURIComponent(name.replace(/\+/g,' ')).trim();}catch{/* queda como llegó */}
  return !name||/\{\{.*\}\}|^__\w+__$/.test(name)?null:name;
}
export const nameKey=(value:string)=>value.normalize('NFKC').trim().toLocaleLowerCase('es-AR').replace(/\s+/g,' ');

export type Arrival={key:ArrivalKey;label:string;source:string|null;campaign:string|null;campaignId:string|null;adset:string|null;ad:string|null};
// null: la venta no entró por la tienda online (Mercado Libre, local, cargada a mano).
export function saleArrival(order:OriginInput,sourceMap?:SourceMap):Arrival|null {
  const origin:{key:OriginKey;source:string|null}=classifyOrigin(order,{sourceMap});
  if(origin.key==='mercadolibre'||origin.key==='manual')return null;
  // Una renovación se cobra sola: no la trajo ningún link ni ningún anuncio.
  if(order.subscription==='renewal')return {key:'renewal',label:ARRIVAL_INFO.renewal.sale,source:null,campaign:null,campaignId:null,adset:null,ad:null};
  if(origin.key==='untagged'||origin.key==='unknown')return {key:'none',label:ARRIVAL_INFO.none.sale,source:null,campaign:null,campaignId:null,adset:null,ad:null};
  const params=new URLSearchParams(String(order.landingUtm||''));
  const label=origin.key==='social'?freeName(origin.source||(params.has('srsltid')?'google':null))||ARRIVAL_INFO.social.sale:ARRIVAL_INFO[origin.key].sale;
  return {key:origin.key,label,source:origin.source,campaign:linkName(params.get('utm_campaign')),campaignId:linkName(params.get('utm_id')),adset:linkName(params.get('utm_term')),ad:linkName(params.get('utm_content'))};
}
// Sin marca, pero de alguien que ya había comprado: no la trajo un anuncio que sepamos.
export const orKnown=<T extends Arrival|null>(arrival:T,boughtBefore:unknown):T=>arrival&&arrival.key==='none'&&boughtBefore===true?{...arrival,key:'known' as const,label:ARRIVAL_INFO.known.sale}:arrival;

// first: por dónde entró en su primera compra, si esta no es la primera. items: lo que llevó.
export type ArrivalItem={name:string;image:string|null;quantity:number;revenue:number};
export type ArrivalOrder=OriginInput&{id:string;number:string|null;createdAt:string;total:number;profit:number;costsMissing?:boolean;customerKey?:string|null;firstOrderAt?:string|null;first?:OriginInput|null;items?:ArrivalItem[]};
// claimed: las compras que se anota la plataforma en esa campaña.
export type ArrivalCampaign={channel:AdChannel;id:string;name:string;spend:number;claimed?:number};
export type ArrivalSpend={spend:number;manual:number;connected:boolean};
export type Sum={orders:number;revenue:number;profit:number};
// est: la parte de las ventas sin campaña (o sin anuncio) que le toca, según lo que se anota la plataforma.
export type ArrivalAd=Sum&{key:string;name:string|null;spend:number|null;est:Sum|null};
export type ArrivalGroup=Sum&{key:string;kind:'campaign'|'noName'|'manual'|'source';name:string|null;ids:string[];spend:number|null;claimed:number;est:Sum|null;result:number|null;unsure:boolean;ads:ArrivalAd[]};
export type ArrivalProduct={name:string;image:string|null;orders:number;units:number;revenue:number};
// fresh: primera compra de esa persona; back: ya había comprado. Las que no dicen quién compró no suman en ninguna.
export type ArrivalRow=Sum&{key:ArrivalKey;label:string;color:string;ad:AdChannel|null;spend:number|null;result:number|null;fresh:number;back:number;clickOnly:number;shared:boolean;groups:ArrivalGroup[];products:ArrivalProduct[]};
export type ArrivalSale={id:string;provider:string;number:string|null;at:string;total:number;profit:number;costsMissing:boolean;arrival:Arrival;returning:boolean|null;first:string|null;what:string|null};
export type ArrivalDay={date:string;spend:number;orders:Partial<Record<ArrivalKey,number>>;profit:Partial<Record<ArrivalKey,number>>};
export const MAX_SALES=300;
const MAX_PRODUCTS=6;

const add=(sum:Sum,order:{total:number;profit:number})=>{sum.orders++;sum.revenue+=order.total;sum.profit+=order.profit;};
const seen=(sum:Sum&{est?:Sum|null})=>sum.orders+(sum.est?.orders||0);
const byWeight=(a:Sum&{spend:number|null;est?:Sum|null},b:Sum&{spend:number|null;est?:Sum|null})=>seen(b)-seen(a)||(b.spend||0)-(a.spend||0)||b.revenue-a.revenue;

// Una pérdida que podrían tapar las ventas que no dicen de qué campaña (o anuncio) vinieron no es una pérdida: no se sabe.
export const maybeCovered=(result:number|null,hidden:number)=>result!==null&&result<0&&hidden>0&&result+hidden>=0;
export const unnamedProfit=(groups:Iterable<Pick<ArrivalGroup,'kind'|'profit'>>)=>[...groups].reduce((sum,group)=>sum+(group.kind==='noName'?group.profit:0),0);

/** Reparte ventas enteras según el peso de cada uno (los restos, a los que más cerca quedaron). Sin pesos, null. */
export function shareOrders(total:number,weights:number[]):number[]|null {
  const sum=weights.reduce((all,value)=>all+value,0);
  if(total<=0||sum<=0)return null;
  const exact=weights.map(value=>value/sum*total),out=exact.map(Math.floor);
  let left=total-out.reduce((all,value)=>all+value,0);
  for(const index of exact.map((value,position)=>position).sort((a,b)=>(exact[b]-out[b])-(exact[a]-out[a])||weights[b]-weights[a])){if(left<=0)break;if(weights[index]<=0)continue;out[index]++;left--;}
  return out;
}
// Las ventas sin nombre se reparten entre los que la plataforma dice que vendieron más de lo que vimos llegar con su nombre;
// si ninguno pasa, según todo lo que se anota cada uno. La plata va en la misma proporción que las ventas.
function shareHidden(hidden:Sum,rows:Array<{orders:number;claimed:number}>):Array<Sum|null>|null {
  const extra=rows.map(row=>Math.max(0,row.claimed-row.orders)),shares=shareOrders(hidden.orders,extra)||shareOrders(hidden.orders,rows.map(row=>Math.max(0,row.claimed)));
  return shares&&shares.map(orders=>orders?{orders,revenue:hidden.revenue*orders/hidden.orders,profit:hidden.profit*orders/hidden.orders}:null);
}

type ReportInput={orders:ArrivalOrder[];sourceMap?:SourceMap;spend:Record<AdChannel,ArrivalSpend>;campaigns:ArrivalCampaign[];metaPurchases:number|null;daily?:Array<{date:string;spend:number}>;maxSales?:number};
const CHANNEL_ROW:Record<AdChannel,ArrivalKey>={meta:'meta_ads',google:'google_ads',tiktok:'tiktok_ads'};

export function arrivalReport(input:ReportInput) {
  type Building=ArrivalRow&{byKey:Map<string,ArrivalGroup&{byAd:Map<string,ArrivalAd>}>;byProduct:Map<string,ArrivalProduct>};
  const rows=new Map<ArrivalKey,Building>(),days=new Map<string,ArrivalDay>();
  const rowOf=(key:ArrivalKey)=>{
    let row=rows.get(key);
    if(!row){const info=ARRIVAL_INFO[key];row={key,label:info.label,color:info.color,ad:info.ad,orders:0,revenue:0,profit:0,spend:null,result:null,fresh:0,back:0,clickOnly:0,shared:false,groups:[],products:[],byKey:new Map(),byProduct:new Map()};rows.set(key,row);}
    return row;
  };
  const groupOf=(row:Building,kind:ArrivalGroup['kind'],name:string|null)=>{
    const key=`${kind}:${name?nameKey(name):''}`;
    let group=row.byKey.get(key);
    if(!group){group={key,kind,name,ids:[],orders:0,revenue:0,profit:0,spend:null,claimed:0,est:null,result:null,unsure:false,ads:[],byAd:new Map()};row.byKey.set(key,group);}
    return group;
  };
  const dayOf=(date:string)=>{let day=days.get(date);if(!day){day={date,spend:0,orders:{},profit:{}};days.set(date,day);}return day;};
  for(const day of input.daily||[])if(day.spend)dayOf(day.date).spend+=day.spend;
  // Las campañas con el mismo nombre van juntas: el link puede traer solo el nombre, no cuál de las dos es.
  const currentName=new Map<string,string>();
  for(const campaign of input.campaigns){
    currentName.set(`${campaign.channel}:${campaign.id}`,campaign.name);
    if(campaign.spend<=0)continue;
    const group=groupOf(rowOf(CHANNEL_ROW[campaign.channel]),'campaign',campaign.name);
    group.ids.push(campaign.id);group.spend=(group.spend||0)+campaign.spend;group.claimed+=campaign.claimed||0;
  }
  let outside=0,costsMissing=0;
  const sales:ArrivalSale[]=[];
  for(const order of input.orders){
    let arrival=saleArrival(order,input.sourceMap);
    if(!arrival){outside++;continue;}
    if(order.costsMissing)costsMissing++;
    const returning=order.customerKey&&order.firstOrderAt?Date.parse(order.firstOrderAt)<Date.parse(order.createdAt):null;
    const start=returning&&order.first?saleArrival(order.first,input.sourceMap):null;
    arrival=orKnown(arrival,returning);
    const row=rowOf(arrival.key);add(row,order);
    if(returning)row.back++;else if(returning===false)row.fresh++;
    if(row.ad){
      // La campaña pudo cambiar de nombre después de la venta: si el link trae su número, manda el nombre de hoy.
      const name=(arrival.campaignId&&currentName.get(`${row.ad}:${arrival.campaignId}`))||arrival.campaign;
      const group=groupOf(row,name?'campaign':'noName',name);add(group,order);
      const adKey=arrival.ad?nameKey(arrival.ad):'';
      const ad=group.byAd.get(adKey)||{key:adKey,name:arrival.ad,orders:0,revenue:0,profit:0,spend:null,est:null};
      add(ad,order);group.byAd.set(adKey,ad);
      if(arrival.key==='meta_ads'&&!arrival.source)row.clickOnly++;
    } else if(arrival.key==='known')add(groupOf(row,'source',start&&start.key!=='none'?ARRIVAL_INFO[start.key].label:null),order);
    else if(arrival.key!=='none'&&arrival.key!=='renewal')add(groupOf(row,'source',arrival.key==='social'?arrival.label:arrival.campaign||arrival.source),order);
    const bought=new Set<string>();
    for(const item of order.items||[]){
      const key=nameKey(item.name),product=row.byProduct.get(key)||{name:item.name,image:item.image,orders:0,units:0,revenue:0};
      if(!bought.has(key)){bought.add(key);product.orders++;}
      product.units+=item.quantity;product.revenue+=item.revenue;product.image||=item.image;row.byProduct.set(key,product);
    }
    const day=dayOf(argentinaDay(order.createdAt));
    day.orders[arrival.key]=(day.orders[arrival.key]||0)+1;day.profit[arrival.key]=(day.profit[arrival.key]||0)+order.profit;
    sales.push({id:order.id,provider:order.provider,number:order.number,at:order.createdAt,total:order.total,profit:order.profit,costsMissing:Boolean(order.costsMissing),arrival,returning,first:start&&start.key!=='none'?start.label:null,
      what:order.items?.length?order.items.map(item=>`${item.quantity} × ${item.name}`).join(' + '):null});
  }
  for(const channel of Object.keys(CHANNEL_ROW) as AdChannel[]){
    const spend=input.spend[channel],key=CHANNEL_ROW[channel];
    if(!rows.has(key)&&spend.spend<=0)continue;
    const row=rowOf(key);
    // Sin la plataforma conectada ni gasto cargado a mano no sabemos cuánto costó: queda sin resultado.
    if(spend.connected||spend.spend>0){row.spend=spend.spend;row.result=row.profit-spend.spend;}
    if(spend.manual>0){const group=groupOf(row,'manual',null);group.spend=spend.manual;}
    const noName=row.byKey.get('noName:'),campaigns=[...row.byKey.values()].filter(group=>group.kind==='campaign'&&group.spend!==null);
    const shares=noName&&shareHidden(noName,campaigns);
    if(shares){row.shared=true;campaigns.forEach((group,index)=>{group.est=shares[index];});}
    for(const group of row.byKey.values()){
      // Campaña que vendió pero no aparece entre las que gastaron en el período (o es de otra cuenta): sin resultado.
      if(group.spend!==null)group.result=group.profit+(group.est?.profit||0)-group.spend;
      if(group.kind==='campaign'&&!row.shared)group.unsure=maybeCovered(group.result,unnamedProfit(row.byKey.values()));
    }
  }
  const list=ARRIVAL_KEYS.flatMap(key=>{
    const row=rows.get(key);if(!row)return [];
    const {byKey,byProduct,...rest}=row;
    if(!rest.ad&&key!=='none')rest.result=rest.profit;
    // Lo que no dice la campaña va al final: si se pudo repartir, ya está sumado arriba.
    rest.groups=[...byKey.values()].map(({byAd,...group}):ArrivalGroup=>({...group,result:rest.ad?group.result:group.profit,ads:[...byAd.values()].sort(byWeight)})).sort((a,b)=>Number(a.kind==='noName'&&rest.shared)-Number(b.kind==='noName'&&rest.shared)||byWeight(a,b));
    rest.products=[...byProduct.values()].sort((a,b)=>b.revenue-a.revenue||b.orders-a.orders).slice(0,MAX_PRODUCTS);
    return [rest as ArrivalRow];
  }).sort((a,b)=>Number(a.key==='none')-Number(b.key==='none')||byWeight(a,b));
  sales.sort((a,b)=>b.at.localeCompare(a.at));
  const total=sales.length,unknown=rows.get('none')?.orders||0,arrived=rows.get('meta_ads')?.orders||0;
  return {total,known:total-unknown,unknown,outside,costsMissing,rows:list,sales:sales.slice(0,input.maxSales??MAX_SALES),days:[...days.values()].sort((a,b)=>a.date.localeCompare(b.date)),ads:adsAnswer(list),
    meta:input.metaPurchases!==null&&(input.metaPurchases>0||arrived>0)?{claimed:Math.round(input.metaPurchases),arrived}:null};
}
export type ArrivalReport=ReturnType<typeof arrivalReport>;

// La respuesta de arriba: ¿los anuncios dejaron plata? Con las ventas que vimos llegar y, si las que no sabemos también
// hubieran entrado por un anuncio, cuánto sería como mucho. a: con lo que se ve se pierde, pero podría ser que no.
export function adsAnswer(rows:ArrivalRow[]) {
  const paid=rows.filter(row=>row.ad&&row.spend!==null),spend=paid.reduce((sum,row)=>sum+row.spend!,0);
  if(spend<=0)return null;
  const profit=paid.reduce((sum,row)=>sum+row.profit,0),orders=paid.reduce((sum,row)=>sum+row.orders,0),result=profit-spend,none=rows.find(row=>row.key==='none');
  const best=result+Math.max(0,none?.profit||0);
  return {spend,profit,orders,result,perPeso:profit/spend,best,unknown:none?.orders||0,state:result>=0?'g' as const:best>=0?'a' as const:'r' as const};
}

// El período anterior, en lo justo para comparar.
export const arrivalSummary=(report:ArrivalReport)=>({total:report.total,known:report.known,ads:report.ads&&{orders:report.ads.orders,profit:report.ads.profit,spend:report.ads.spend,result:report.ads.result},orders:Object.fromEntries(report.rows.map(row=>[row.key,row.orders])) as Partial<Record<ArrivalKey,number>>});
export type ArrivalSummary=ReturnType<typeof arrivalSummary>;

export type AdSpendRow={campaignId:string;ad:string;spend:number;claimed?:number};
// Suma a los anuncios de una campaña lo que gastó cada uno. Meta lo informa en la moneda de su cuenta: se
// reparte el gasto de la campaña (que ya está en la moneda de la tienda) según el peso de cada anuncio. Las ventas de la
// campaña que no dicen el anuncio (y las que se le estimaron) se reparten según lo que Meta se anota en cada uno.
export function withAdSpend(group:Pick<ArrivalGroup,'ids'|'spend'|'ads'>&{est?:Sum|null},rows:AdSpendRow[]):ArrivalAd[] {
  const mine=rows.filter(row=>group.ids.includes(row.campaignId)&&row.spend>0),raw=mine.reduce((sum,row)=>sum+row.spend,0);
  if(!raw||!group.spend)return group.ads;
  const ads=new Map(group.ads.map(ad=>[ad.key,{...ad,claimed:0}]));
  for(const row of mine){
    const key=nameKey(row.ad),ad=ads.get(key)||{key,name:row.ad,orders:0,revenue:0,profit:0,spend:null,est:null,claimed:0};
    ad.spend=(ad.spend||0)+row.spend/raw*group.spend;ad.claimed+=row.claimed||0;ads.set(key,ad);
  }
  const blank=ads.get(''),named=[...ads.values()].filter(ad=>ad.key&&ad.spend!==null);
  const hidden=[blank,group.est].reduce<Sum>((sum,item)=>item?{orders:sum.orders+item.orders,revenue:sum.revenue+item.revenue,profit:sum.profit+item.profit}:sum,{orders:0,revenue:0,profit:0});
  const shares=hidden.orders?shareHidden(hidden,named):null;
  if(shares){named.forEach((ad,index)=>{ad.est=shares[index];});ads.delete('');}
  return [...ads.values()].map(({key,name,orders,revenue,profit,spend,est})=>({key,name,orders,revenue,profit,spend,est})).sort(byWeight);
}

export type ArrivalTip={kind:'losing'|'winning';name:string;amount:number;orders:number;estimated:boolean}|{kind:'free';name:string;profit:number;orders:number}|{kind:'unknown';orders:number;total:number}|{kind:'unnamed';orders:number}|{kind:'other';orders:number};
const WINNING=3;
// Lo más útil para mirar: a qué ventas les falta la marca, la campaña que más gana y la que más pierde, lo que más dejó sin pagar y si falta mucho dato.
export function arrivalTips(report:Pick<ArrivalReport,'rows'|'total'|'unknown'>):ArrivalTip[] {
  const tips:ArrivalTip[]=[];
  const unnamed=report.rows.reduce((sum,row)=>sum+row.groups.reduce((orders,group)=>orders+(group.kind==='noName'?group.orders:0),0),0),fromAds=report.rows.reduce((sum,row)=>sum+(row.ad?row.orders:0),0);
  if(unnamed>=3&&unnamed/fromAds>=0.25)tips.push({kind:'unnamed',orders:unnamed});
  const campaigns=report.rows.flatMap(row=>row.groups).filter(group=>group.kind==='campaign'&&!group.unsure&&group.result!==null).sort((a,b)=>a.result!-b.result!);
  const tip=(kind:'losing'|'winning',group:ArrivalGroup)=>tips.push({kind,name:group.name!,amount:Math.abs(group.result!),orders:seen(group),estimated:Boolean(group.est)});
  const best=campaigns.at(-1),worst=campaigns[0];
  if(best&&best.result!>0&&seen(best)>=WINNING)tip('winning',best);
  if(worst&&worst.result!<0)tip('losing',worst);
  const free=report.rows.filter(row=>row.key==='social'||row.key==='email').flatMap(row=>row.key==='email'?[{name:row.label,profit:row.profit,orders:row.orders}]:row.groups.map(group=>({name:group.name||row.label,profit:group.profit,orders:group.orders}))).filter(item=>item.orders>=3&&item.profit>0).sort((a,b)=>b.profit-a.profit)[0];
  if(free)tips.push({kind:'free',...free});
  const other=report.rows.find(row=>row.key==='other_utm')?.orders||0;
  if(other>=3)tips.push({kind:'other',orders:other});
  if(report.total>=10&&report.unknown/report.total>=0.25)tips.push({kind:'unknown',orders:report.unknown,total:report.total});
  return tips;
}

/** Junta los días en tramos parejos para el gráfico: 1, 7 o por mes de calendario. */
export function arrivalBuckets(days:ArrivalDay[],since:string,until:string,step:1|7|'month') {
  const out:Array<ArrivalDay&{until:string}>=[],byDate=new Map(days.map(day=>[day.date,day]));
  let bucket:(ArrivalDay&{until:string})|null=null,size=0;
  for(let time=Date.parse(`${since}T12:00:00Z`);time<=Date.parse(`${until}T12:00:00Z`);time+=86_400_000) {
    const date=new Date(time).toISOString().slice(0,10);
    if(!bucket||(step==='month'?date.slice(0,7)!==bucket.date.slice(0,7):size>=step)){bucket={date,until:date,spend:0,orders:{},profit:{}};out.push(bucket);size=0;}
    bucket.until=date;size++;
    const day=byDate.get(date);if(!day)continue;
    bucket.spend+=day.spend;
    for(const key of ARRIVAL_KEYS){if(day.orders[key])bucket.orders[key]=(bucket.orders[key]||0)+day.orders[key]!;if(day.profit[key])bucket.profit[key]=(bucket.profit[key]||0)+day.profit[key]!;}
  }
  return out;
}
