// Por dónde llegó cada venta de la tienda online: canal → campaña → anuncio, con lo que dejó y lo que se
// gastó. Sale de las UTM de la página de entrada que Rentia ya guarda (lib/customer-origin.ts decide el canal).
// Mercado Libre y las ventas a mano no tienen página de entrada: quedan afuera y se avisa cuántas son.
// "Te dejó" = ganancia de la venta antes de publicidad; resultado = lo que dejaron − lo gastado en anuncios.
// Cálculo puro: sin base de datos, para probar cada número.
import { classifyOrigin, type AdChannel, type OriginInput, type OriginKey, type SourceMap } from './customer-origin';

export type ArrivalKey='meta_ads'|'google_ads'|'tiktok_ads'|'social'|'email'|'other_utm'|'none';
export const ARRIVAL_INFO:Record<ArrivalKey,{label:string;sale:string;color:string;ad:AdChannel|null}>={
  meta_ads:{label:'Anuncios de Meta',sale:'Anuncio de Meta',color:'#3b8cff',ad:'meta'},
  google_ads:{label:'Anuncios de Google',sale:'Anuncio de Google',color:'#ff9f43',ad:'google'},
  tiktok_ads:{label:'Anuncios de TikTok',sale:'Anuncio de TikTok',color:'#ff5c8a',ad:'tiktok'},
  social:{label:'Redes y Google sin pagar',sale:'Redes o Google sin pagar',color:'#c77dff',ad:null},
  email:{label:'Email y WhatsApp',sale:'Email o WhatsApp',color:'#32d583',ad:null},
  other_utm:{label:'Otros links',sale:'Otro link',color:'#94a3b8',ad:null},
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
  if(origin.key==='untagged'||origin.key==='unknown')return {key:'none',label:ARRIVAL_INFO.none.sale,source:null,campaign:null,campaignId:null,adset:null,ad:null};
  const params=new URLSearchParams(String(order.landingUtm||''));
  const label=origin.key==='social'?freeName(origin.source)||ARRIVAL_INFO.social.sale:ARRIVAL_INFO[origin.key].sale;
  return {key:origin.key,label,source:origin.source,campaign:linkName(params.get('utm_campaign')),campaignId:linkName(params.get('utm_id')),adset:linkName(params.get('utm_term')),ad:linkName(params.get('utm_content'))};
}

export type ArrivalOrder=OriginInput&{id:string;number:string|null;createdAt:string;total:number;profit:number;costsMissing?:boolean};
export type ArrivalCampaign={channel:AdChannel;id:string;name:string;spend:number};
export type ArrivalSpend={spend:number;manual:number;connected:boolean};
type Sum={orders:number;revenue:number;profit:number};
export type ArrivalAd=Sum&{key:string;name:string|null;spend:number|null};
export type ArrivalGroup=Sum&{key:string;kind:'campaign'|'noName'|'manual'|'source';name:string|null;ids:string[];spend:number|null;result:number|null;unsure:boolean;ads:ArrivalAd[]};
export type ArrivalRow=Sum&{key:ArrivalKey;label:string;color:string;ad:AdChannel|null;spend:number|null;result:number|null;groups:ArrivalGroup[]};
export type ArrivalSale={id:string;provider:string;number:string|null;at:string;total:number;profit:number;costsMissing:boolean;arrival:Arrival};
export const MAX_SALES=300;

const add=(sum:Sum,order:ArrivalOrder)=>{sum.orders++;sum.revenue+=order.total;sum.profit+=order.profit;};
const byWeight=(a:Sum&{spend:number|null},b:Sum&{spend:number|null})=>b.orders-a.orders||(b.spend||0)-(a.spend||0)||b.revenue-a.revenue;

// Una pérdida que podrían tapar las ventas que no dicen de qué campaña (o anuncio) vinieron no es una pérdida: no se sabe.
export const maybeCovered=(result:number|null,hidden:number)=>result!==null&&result<0&&hidden>0&&result+hidden>=0;
export const unnamedProfit=(groups:Iterable<Pick<ArrivalGroup,'kind'|'profit'>>)=>[...groups].reduce((sum,group)=>sum+(group.kind==='noName'?group.profit:0),0);

export function arrivalReport(input:{orders:ArrivalOrder[];sourceMap?:SourceMap;spend:Record<AdChannel,ArrivalSpend>;campaigns:ArrivalCampaign[];metaPurchases:number|null}) {
  const rows=new Map<ArrivalKey,ArrivalRow&{byKey:Map<string,ArrivalGroup&{byAd:Map<string,ArrivalAd>}>}>();
  const rowOf=(key:ArrivalKey)=>{
    let row=rows.get(key);
    if(!row){const info=ARRIVAL_INFO[key];row={key,label:info.label,color:info.color,ad:info.ad,orders:0,revenue:0,profit:0,spend:null,result:null,groups:[],byKey:new Map()};rows.set(key,row);}
    return row;
  };
  const groupOf=(row:ReturnType<typeof rowOf>,kind:ArrivalGroup['kind'],name:string|null)=>{
    const key=`${kind}:${name?nameKey(name):''}`;
    let group=row.byKey.get(key);
    if(!group){group={key,kind,name,ids:[],orders:0,revenue:0,profit:0,spend:null,result:null,unsure:false,ads:[],byAd:new Map()};row.byKey.set(key,group);}
    return group;
  };
  // Las campañas con el mismo nombre van juntas: el link puede traer solo el nombre, no cuál de las dos es.
  const channelRow:Record<AdChannel,ArrivalKey>={meta:'meta_ads',google:'google_ads',tiktok:'tiktok_ads'};
  const currentName=new Map<string,string>();
  for(const campaign of input.campaigns){
    currentName.set(`${campaign.channel}:${campaign.id}`,campaign.name);
    if(campaign.spend<=0)continue;
    const group=groupOf(rowOf(channelRow[campaign.channel]),'campaign',campaign.name);
    group.ids.push(campaign.id);group.spend=(group.spend||0)+campaign.spend;
  }
  let outside=0,costsMissing=0;
  const sales:ArrivalSale[]=[];
  for(const order of input.orders){
    const arrival=saleArrival(order,input.sourceMap);
    if(!arrival){outside++;continue;}
    if(order.costsMissing)costsMissing++;
    const row=rowOf(arrival.key);add(row,order);
    if(row.ad){
      // La campaña pudo cambiar de nombre después de la venta: si el link trae su número, manda el nombre de hoy.
      const name=(arrival.campaignId&&currentName.get(`${row.ad}:${arrival.campaignId}`))||arrival.campaign;
      const group=groupOf(row,name?'campaign':'noName',name);add(group,order);
      const adKey=arrival.ad?nameKey(arrival.ad):'';
      const ad=group.byAd.get(adKey)||{key:adKey,name:arrival.ad,orders:0,revenue:0,profit:0,spend:null};
      add(ad,order);group.byAd.set(adKey,ad);
    } else if(arrival.key!=='none')add(groupOf(row,'source',arrival.key==='social'?arrival.label:arrival.campaign||arrival.source),order);
    sales.push({id:order.id,provider:order.provider,number:order.number,at:order.createdAt,total:order.total,profit:order.profit,costsMissing:Boolean(order.costsMissing),arrival});
  }
  for(const channel of Object.keys(channelRow) as AdChannel[]){
    const spend=input.spend[channel],key=channelRow[channel];
    if(!rows.has(key)&&spend.spend<=0)continue;
    const row=rowOf(key);
    // Sin la plataforma conectada ni gasto cargado a mano no sabemos cuánto costó: queda sin resultado.
    if(spend.connected||spend.spend>0){row.spend=spend.spend;row.result=row.profit-spend.spend;}
    if(spend.manual>0){const group=groupOf(row,'manual',null);group.spend=spend.manual;}
    for(const group of row.byKey.values()){
      // Campaña que vendió pero no aparece entre las que gastaron en el período (o es de otra cuenta).
      if(group.spend!==null)group.result=group.profit-group.spend;
      if(group.kind==='campaign')group.unsure=maybeCovered(group.result,unnamedProfit(row.byKey.values()));
    }
  }
  const list=ARRIVAL_KEYS.flatMap(key=>{
    const row=rows.get(key);if(!row)return [];
    const {byKey,...rest}=row;
    if(!rest.ad&&key!=='none')rest.result=rest.profit;
    rest.groups=[...byKey.values()].map(({byAd,...group}):ArrivalGroup=>({...group,result:rest.ad?group.result:group.profit,ads:[...byAd.values()].sort(byWeight)})).sort(byWeight);
    return [rest as ArrivalRow];
  }).sort((a,b)=>Number(a.key==='none')-Number(b.key==='none')||byWeight(a,b));
  sales.sort((a,b)=>b.at.localeCompare(a.at));
  const total=sales.length,unknown=rows.get('none')?.orders||0,arrived=rows.get('meta_ads')?.orders||0;
  return {total,known:total-unknown,unknown,outside,costsMissing,rows:list,sales:sales.slice(0,MAX_SALES),
    meta:input.metaPurchases!==null&&(input.metaPurchases>0||arrived>0)?{claimed:Math.round(input.metaPurchases),arrived}:null};
}
export type ArrivalReport=ReturnType<typeof arrivalReport>;

export type AdSpendRow={campaignId:string;ad:string;spend:number};
// Suma a los anuncios de una campaña lo que gastó cada uno. Meta lo informa en la moneda de su cuenta: se
// reparte el gasto de la campaña (que ya está en la moneda de la tienda) según el peso de cada anuncio.
export function withAdSpend(group:Pick<ArrivalGroup,'ids'|'spend'|'ads'>,rows:AdSpendRow[]):ArrivalAd[] {
  const mine=rows.filter(row=>group.ids.includes(row.campaignId)&&row.spend>0),raw=mine.reduce((sum,row)=>sum+row.spend,0);
  if(!raw||!group.spend)return group.ads;
  const ads=new Map(group.ads.map(ad=>[ad.key,{...ad}]));
  for(const row of mine){
    const key=nameKey(row.ad),ad=ads.get(key)||{key,name:row.ad,orders:0,revenue:0,profit:0,spend:null};
    ad.spend=(ad.spend||0)+row.spend/raw*group.spend;ads.set(key,ad);
  }
  return [...ads.values()].sort(byWeight);
}

export type ArrivalTip={kind:'losing';name:string;spend:number;profit:number;orders:number}|{kind:'free';name:string;profit:number;orders:number}|{kind:'unknown';orders:number;total:number}|{kind:'unnamed';orders:number};
// Lo más útil para mirar: la campaña que más pierde, lo que más dejó sin pagar y si falta mucho dato.
export function arrivalTips(report:Pick<ArrivalReport,'rows'|'total'|'unknown'>):ArrivalTip[] {
  const tips:ArrivalTip[]=[];
  const unnamed=report.rows.reduce((sum,row)=>sum+row.groups.reduce((orders,group)=>orders+(group.kind==='noName'?group.orders:0),0),0),fromAds=report.rows.reduce((sum,row)=>sum+(row.ad?row.orders:0),0);
  if(unnamed>=3&&unnamed/fromAds>=0.25)tips.push({kind:'unnamed',orders:unnamed});
  const losing=report.rows.flatMap(row=>row.groups).filter(group=>group.kind==='campaign'&&!group.unsure&&group.result!==null&&group.result<0).sort((a,b)=>a.result!-b.result!)[0];
  if(losing)tips.push({kind:'losing',name:losing.name!,spend:losing.spend!,profit:losing.profit,orders:losing.orders});
  const free=report.rows.filter(row=>row.key==='social'||row.key==='email').flatMap(row=>row.key==='email'?[{name:row.label,profit:row.profit,orders:row.orders}]:row.groups.map(group=>({name:group.name||row.label,profit:group.profit,orders:group.orders}))).filter(item=>item.orders>=3&&item.profit>0).sort((a,b)=>b.profit-a.profit)[0];
  if(free)tips.push({kind:'free',...free});
  if(report.total>=10&&report.unknown/report.total>=0.25)tips.push({kind:'unknown',orders:report.unknown,total:report.total});
  return tips;
}
