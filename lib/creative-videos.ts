// Anuncios con varios videos: cuánto gastó y cuánto vendió cada uno. Meta reparte la plata entre los
// videos que tiene cargados, así que el nombre y la imagen del anuncio pueden ser de otro video.

export type CreativeVideo={id:string;name:string|null;thumbnail:string|null;spend:number;purchases:number;purchaseValue:number;purchasesClick:number;purchaseValueClick:number};
export type VideoShare={id:string;name:string;thumbnail:string|null;spend:number;share:number;purchases:number;profit:number|null};
export type VideoSplit={videos:VideoShare[];rest:VideoShare|null;leader:VideoShare;seller:VideoShare|null;summary:string};

const percent=(value:number)=>`${Math.min(100,Math.round(value*100))} %`;
// "UGC_Hombre.mp4" → "UGC_Hombre".
export const videoName=(value:string)=>value.trim().replace(/\.(mp4|mov|m4v|avi|webm|mkv)$/i,'').trim();

// ad ya viene con las compras elegidas (todas o solo las que llegaron con un clic).
export function splitVideos(ad:{spend:number;purchases:number;purchaseValue:number;videos?:CreativeVideo[]},{margin,clickOnly=false}:{margin:number|null;clickOnly?:boolean}):VideoSplit|null {
  const source=(ad.videos||[]).filter(video=>video.spend>0).sort((a,b)=>b.spend-a.spend);
  if(source.length<2||!(ad.spend>0))return null;
  const profit=(value:number,spend:number)=>margin&&margin>0?value*margin-spend:null;
  const value=(video:CreativeVideo)=>clickOnly?video.purchaseValueClick:video.purchaseValue;
  const videos=source.map((video,index):VideoShare=>({id:video.id,name:video.name||`Video ${index+1}`,thumbnail:video.thumbnail,spend:video.spend,share:video.spend/ad.spend,purchases:clickOnly?video.purchasesClick:video.purchases,profit:profit(value(video),video.spend)}));
  // Lo que Meta no le asigna a ningún video (imágenes, por ejemplo): se muestra para que la suma cierre.
  const spend=ad.spend-videos.reduce((sum,video)=>sum+video.spend,0),purchases=ad.purchases-videos.reduce((sum,video)=>sum+video.purchases,0);
  const restValue=Math.max(0,ad.purchaseValue-source.reduce((sum,video)=>sum+value(video),0));
  const rest=spend>ad.spend*.01||purchases>=.5?{id:'resto',name:'Sin video asignado',thumbnail:null,spend:Math.max(0,spend),share:Math.max(0,spend)/ad.spend,purchases:Math.max(0,purchases),profit:profit(restValue,Math.max(0,spend))}:null;
  const leader=videos[0];
  const best=videos.reduce((top,video)=>video.purchases>top.purchases?video:top,leader);
  const seller=best.purchases>=.5?best:null;
  const total=Math.round(ad.purchases),sold=Math.round(seller?.purchases||0),all=sold>=total;
  const took=`"${leader.name}" se llevó el ${percent(leader.share)} del gasto`;
  const summary=total<=0?`${took}. Este anuncio todavía no vendió.`
    :!seller?`${took}. Meta no dice qué video trajo las ventas.`
    :seller===leader?all?`${took} y todas las ventas de este anuncio (${total}).`:`${took} y ${sold} de las ${total} ventas.`
    :all?`${took}, pero todas las ventas son de "${seller.name}" (${total}).`:`${took}, pero el que más vendió es "${seller.name}": ${sold} de las ${total} ventas.`;
  return {videos,rest,leader,seller,summary};
}
