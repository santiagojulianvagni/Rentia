// Análisis de creativos de Meta: ganancia real de cada anuncio (con el margen de la tienda antes
// de publicidad), su ROAS contra el de equilibrio y un veredicto: escalar, mantener, apagar o
// "aprendiendo" cuando todavía gastó muy poco para decidir.

import type { VideoRetention } from './video-retention';
import type { CreativeVideo } from './creative-videos';

// Presupuesto asignado: el del conjunto del anuncio o, si está en la campaña, el de la campaña (compartido).
export type CreativeBudget={id:string;level:'conjunto'|'campaña';period:'día'|'total';amount:number};
export type CreativeRow={adId:string;name:string;campaign:string;adset:string;status:string;kind:'video'|'imagen';thumbnail:string|null;spend:number;impressions:number;linkClicks:number;purchases:number;purchaseValue:number;purchasesClick:number;purchaseValueClick:number;videoViews3s:number;thruplays:number;budget?:CreativeBudget|null;retention?:VideoRetention|null;severalVideos?:boolean;videos?:CreativeVideo[];confirmed?:{orders:number;revenue:number}};
export type CreativeVerdict='escalar'|'mantener'|'apagar'|'aprendiendo';
// purchases y purchaseValue son los que se usan (con o sin las compras por solo ver el anuncio);
// viewPurchases son las que Meta cuenta solo porque la persona vio el anuncio, sin clic.
export type AnalyzedCreative=CreativeRow&{viewPurchases:number;roas:number|null;profit:number|null;ctr:number|null;cpa:number|null;hookRate:number|null;holdRate:number|null;verdict:CreativeVerdict;reason:string};

const SCALE_ABOVE=1.3,STOP_BELOW=0.95;
const ratio=(part:number,total:number)=>total>0?part/total:null;

export function analyzeCreatives(source:CreativeRow[],input:{margin:number|null;averageTicket:number|null;clickOnly?:boolean;currency?:string}) {
  const margin=input.margin&&input.margin>0?input.margin:null;
  // Con clickOnly, solo cuentan las compras que llegaron después de un clic en el anuncio.
  const rows=source.map(row=>{const viewPurchases=Math.max(0,row.purchases-row.purchasesClick);return input.clickOnly?{...row,purchases:row.purchasesClick,purchaseValue:row.purchaseValueClick,viewPurchases}:{...row,viewPurchases};});
  const breakEven=margin?1/margin:null;
  const totals=rows.reduce((sum,row)=>({spend:sum.spend+row.spend,purchases:sum.purchases+row.purchases,views:sum.views+row.videoViews3s,videoImpressions:sum.videoImpressions+(row.kind==='video'?row.impressions:0)}),{spend:0,purchases:0,views:0,videoImpressions:0});
  // Para decidir hace falta haber gastado al menos 1,5 ventas "de equilibrio" (o 1,5 veces el costo
  // por compra promedio de la cuenta si todavía no sabemos el margen).
  const breakEvenCpa=margin&&input.averageTicket?input.averageTicket*margin:null;
  const accountCpa=totals.purchases>0?totals.spend/totals.purchases:null;
  const learning=1.5*(breakEvenCpa??accountCpa??0);
  const ads:AnalyzedCreative[]=rows.map(row=>{
    const roas=row.spend>0?row.purchaseValue/row.spend:null;
    const profit=margin?row.purchaseValue*margin-row.spend:null;
    const ctr=ratio(row.linkClicks,row.impressions);
    const hookRate=row.kind==='video'?ratio(row.videoViews3s,row.impressions):null;
    const holdRate=row.kind==='video'?ratio(row.thruplays,row.videoViews3s):null;
    const base={...row,roas,profit,ctr,cpa:row.purchases>0?row.spend/row.purchases:null,hookRate,holdRate};
    // Si ya gastó más de lo que deja una venta y no vendió nada, no puede ganar plata aunque venda
    // la próxima: se apaga aunque todavía esté "aprendiendo".
    if(breakEven&&breakEvenCpa&&row.purchases<=0&&row.spend>=breakEvenCpa)return {...base,verdict:'apagar' as const,reason:'Ya gastó más de lo que te deja una venta y no vendió nada.'};
    if(!breakEven||row.spend<learning||!(row.spend>0))return {...base,verdict:'aprendiendo' as const,reason:breakEven?'Todavía gastó poco para decidir.':'Cargá tus costos para saber si este anuncio gana plata.'};
    const value=roas||0;
    if(value>=breakEven*SCALE_ABOVE)return {...base,verdict:'escalar' as const,reason:'Gana bien por encima de tu equilibrio.'};
    if(value>=breakEven*STOP_BELOW)return {...base,verdict:'mantener' as const,reason:'Está cerca del equilibrio: cubre costos con poco margen.'};
    const reason=hookRate!==null&&hookRate<0.15?'Engancha poco: casi nadie pasa de los 3 segundos.':ctr!==null&&ctr<0.008?'Pocos clics: el anuncio no convence.':'Atrae clics pero no se convierten en ventas.';
    return {...base,verdict:'apagar' as const,reason};
  });
  const count=(verdict:CreativeVerdict)=>ads.filter(ad=>ad.verdict===verdict).length;
  const profits=ads.map(ad=>ad.profit).filter((value):value is number=>value!==null);
  return {ads,breakEven,summary:{escalar:count('escalar'),mantener:count('mantener'),apagar:count('apagar'),aprendiendo:count('aprendiendo'),hookRate:ratio(totals.views,totals.videoImpressions),spend:totals.spend,profit:profits.length?profits.reduce((sum,value)=>sum+value,0):null,spendWithoutSales:ads.filter(ad=>ad.purchases<=0).reduce((sum,ad)=>sum+ad.spend,0),...assignedBudget(ads)},insight:creativeInsight(ads),insights:creativeInsights(ads,input.currency)};
}

// Presupuesto asignado a los anuncios: cada conjunto o campaña se cuenta una sola vez aunque tenga
// varios anuncios. Los presupuestos totales (de por vida) se cuentan aparte: no son por día.
export function assignedBudget(ads:CreativeRow[]) {
  const daily=new Map<string,number>(),lifetime=new Map<string,number>();
  for (const ad of ads) if (ad.budget) (ad.budget.period==='día'?daily:lifetime).set(`${ad.budget.level}:${ad.budget.id}`,ad.budget.amount);
  return {dailyBudget:[...daily.values()].reduce((sum,value)=>sum+value,0),dailyBudgets:daily.size,lifetimeBudgets:lifetime.size};
}

function formatMoney(value:number,currency='ARS') {
  try {return new Intl.NumberFormat('es-AR',{style:'currency',currency,maximumFractionDigits:0}).format(value);}
  catch {return `${currency} ${Math.round(value).toLocaleString('es-AR')}`;}
}

// El anuncio que más ganancia dejó, al lado de cuánto gastó comparado con el resto; el que más
// gastó, si perdió plata; y después el patrón de lo que mejor funciona (videos que enganchan, etc.).
export function creativeInsights(ads:AnalyzedCreative[],currency='ARS'):string[] {
  const money=(value:number)=>formatMoney(value,currency);
  const ranked=ads.filter(ad=>ad.spend>0).sort((a,b)=>b.spend-a.spend);
  const total=ranked.reduce((sum,ad)=>sum+ad.spend,0);
  const best=ads.filter(ad=>ad.profit!==null&&ad.profit>0&&ad.verdict!=='aprendiendo').sort((a,b)=>(b.profit||0)-(a.profit||0))[0];
  const out:string[]=[];
  if (best) {
    const rank=ranked.indexOf(best)+1,profit=money(best.profit||0),spend=money(best.spend);
    if (ranked.length<3) out.push(`"${best.name}" es el anuncio que más ganancia dejó: ${profit}, con ${spend} de gasto.`);
    else if (rank===1) out.push(`"${best.name}" es el anuncio que más ganancia dejó (${profit}), pero también es el que más gastó: ${spend}, el ${Math.round(best.spend/total*100)} % de lo invertido.`);
    else if (rank<=3) out.push(`"${best.name}" es el anuncio que más ganancia dejó (${profit}), pero también es uno de los que más gastó: ${spend}, el ${rank}.º de ${ranked.length}.`);
    else out.push(`"${best.name}" es el anuncio que más ganancia dejó (${profit}) y gastó poco: ${spend}, el ${rank}.º de ${ranked.length} en gasto.`);
  }
  const top=ranked[0];
  if (top&&top!==best&&top.profit!==null&&top.profit<0&&top.verdict!=='aprendiendo') out.push(`"${top.name}" es el que más gastó (${money(top.spend)}) y perdió ${money(-top.profit)}.`);
  const pattern=patternInsight(ads);
  if (pattern) out.push(pattern);
  return out;
}

// Un dato de lo que mejor le funciona a la tienda, si hay datos suficientes para decirlo.
export function creativeInsight(ads:AnalyzedCreative[]):string|null {
  const pattern=patternInsight(ads);
  if (pattern) return pattern;
  const best=[...ads].filter(ad=>ad.profit!==null&&ad.verdict!=='aprendiendo').sort((a,b)=>(b.profit||0)-(a.profit||0))[0];
  return best&&(best.profit||0)>0?`Tu anuncio que más ganancia dejó es "${best.name}".`:null;
}

function patternInsight(ads:AnalyzedCreative[]):string|null {
  const roasOf=(list:AnalyzedCreative[])=>{const spend=list.reduce((sum,ad)=>sum+ad.spend,0),value=list.reduce((sum,ad)=>sum+ad.purchaseValue,0);return spend>0?value/spend:null;};
  const videos=ads.filter(ad=>ad.kind==='video'&&ad.hookRate!==null&&ad.spend>0);
  const hooked=videos.filter(ad=>(ad.hookRate||0)>=0.3),rest=videos.filter(ad=>(ad.hookRate||0)<0.3);
  const high=roasOf(hooked),low=roasOf(rest);
  if(hooked.length&&rest.length&&high&&low&&high>=low*1.2)return `Tus videos que enganchan a más del 30 % en los primeros 3 segundos venden ${(high/low).toLocaleString('es-AR',{maximumFractionDigits:1})} veces más por peso invertido.`;
  const images=ads.filter(ad=>ad.kind==='imagen'&&ad.spend>0),videoRoas=roasOf(ads.filter(ad=>ad.kind==='video'&&ad.spend>0)),imageRoas=roasOf(images);
  if(videoRoas&&imageRoas&&Math.max(videoRoas,imageRoas)>=Math.min(videoRoas,imageRoas)*1.3)return videoRoas>imageRoas?`Tus videos venden ${(videoRoas/imageRoas).toLocaleString('es-AR',{maximumFractionDigits:1})} veces más por peso invertido que tus imágenes.`:`Tus imágenes venden ${(imageRoas/videoRoas).toLocaleString('es-AR',{maximumFractionDigits:1})} veces más por peso invertido que tus videos.`;
  return null;
}

// Ventas que confirma la tienda: órdenes cuya UTM utm_content es el nombre del anuncio (así lo
// arman los parámetros de URL que recomienda Rentia: utm_content={{ad.name}}).
export function confirmSales(ads:CreativeRow[],orders:Array<{utm:string;total:number}>) {
  const key=(value:string)=>value.normalize('NFKC').trim().toLocaleLowerCase('es-AR').replace(/\s+/g,' ');
  const byName=new Map<string,{orders:number;revenue:number}>();
  let fromMeta=0;
  for(const order of orders){
    const params=new URLSearchParams(order.utm);
    const source=(params.get('utm_source')||'').toLowerCase();
    if(params.has('fbclid')||/facebook|instagram|meta|^fb$|^ig$/.test(source))fromMeta++;
    const content=params.get('utm_content');
    if(!content)continue;
    const current=byName.get(key(content))||{orders:0,revenue:0};
    current.orders++;current.revenue+=order.total;byName.set(key(content),current);
  }
  return {ads:ads.map(ad=>({...ad,confirmed:byName.get(key(ad.name))||{orders:0,revenue:0}})),ordersWithUtm:orders.length,ordersFromMeta:fromMeta,matched:[...byName.keys()].filter(name=>ads.some(ad=>key(ad.name)===name)).length};
}
