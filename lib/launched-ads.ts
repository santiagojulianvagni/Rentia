import { analyzeCreatives, type CreativeRow } from './creative-analysis';
import type { AdFormat } from './ad-launch';

// Cómo le va a cada anuncio creado desde Rentia. Cálculo puro, con la misma regla que la pestaña Creativos: así
// el aviso y el tablero nunca se contradicen.
export type AdResult={spend:number;purchases:number;value:number;margin:number|null;perSale:number|null};
export type LosingAd={adId:string;name:string;spend:number;lost:number};

export function adOutcome({spend,purchases,value,margin,perSale}:AdResult):{profit:number|null;losing:boolean} {
  if(!margin||margin<=0||!(spend>0))return {profit:null,losing:false};
  const row:CreativeRow={adId:'',name:'',campaign:'',adset:'',status:'',kind:'imagen' as const,thumbnail:null,spend,impressions:0,linkClicks:0,purchases,purchaseValue:value,purchasesClick:purchases,purchaseValueClick:value,videoViews3s:0,thruplays:0};
  const [ad]=analyzeCreatives([row],{margin,averageTicket:perSale&&perSale>0?perSale/margin:null}).ads;
  // Sin saber cuánto deja una venta no se puede decir si ya gastó suficiente: no se avisa.
  return {profit:ad.profit,losing:Boolean(perSale&&perSale>0)&&ad.verdict==='apagar'&&(ad.profit||0)<0};
}

// Lo que se guarda al crear el anuncio para poder avisar después: qué parte de la venta queda y cuánta plata es.
export type AdWatch={margin:number;perSale:number};
export function watchNumbers(product:{maxPerSale:number|null;minRoas:number|null}|null,store:{margin:number|null;averageTicket:number|null}):AdWatch|null {
  if(product?.maxPerSale&&product.minRoas)return {margin:Math.min(1,1/product.minRoas),perSale:product.maxPerSale};
  return store.margin&&store.margin>0&&store.averageTicket?{margin:Math.min(1,store.margin),perSale:store.margin*store.averageTicket}:null;
}

// Estado de un anuncio para mostrar. on: el interruptor del anuncio está prendido.
export function adStatusText(status:string|null):{text:string;live:boolean;on:boolean|null} {
  switch(status){
    case 'ACTIVE':return {text:'Activo',live:true,on:true};
    case 'PAUSED':return {text:'Pausado',live:false,on:false};
    case 'CAMPAIGN_PAUSED':return {text:'Campaña pausada',live:false,on:true};
    case 'ADSET_PAUSED':return {text:'Conjunto pausado',live:false,on:true};
    case 'PENDING_REVIEW':case 'IN_PROCESS':case 'PREAPPROVED':return {text:'En revisión',live:false,on:true};
    case 'DISAPPROVED':return {text:'Rechazado por Meta',live:false,on:true};
    case 'WITH_ISSUES':case 'PENDING_BILLING_INFO':return {text:'Con un problema en Meta',live:false,on:true};
    case 'ARCHIVED':case 'DELETED':return {text:'Archivado o borrado',live:false,on:null};
    default:return {text:'',live:false,on:null};
  }
}
export const FORMAT_NAME:Record<AdFormat|'carousel',string>={image:'Foto',video:'Video',carousel:'Carrusel'};
