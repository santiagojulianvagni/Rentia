// Retención de los videos de Meta: qué porcentaje de las reproducciones llegó a cada segundo, en qué
// momento se va la gente y cómo se compara con los otros videos de la tienda. Dice dónde se van, no
// por qué: Meta no informa el motivo.

// Meta entrega la curva (video_play_curve_actions) por segundo hasta el 14 y después por tramos:
// 15-20, 20-25, 25-30, 30-40, 40-50, 50-60 y más de 60. Cada punto va en el comienzo de su tramo.
export const CURVE_SECONDS=[0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,20,25,30,40,50,60] as const;
const LAST_EXACT=14;
// Con menos reproducciones la curva cambia mucho de un día al otro: no se muestra.
export const MIN_PLAYS=300;

export type VideoRetention={curve:number[]|null;plays:number;averageSeconds:number|null};
export type RetentionDrop={kind:'arranque'|'caida';from:number;to:number};
// sellsWell: el anuncio ya gana bien, no conviene tocarlo. severalVideos: la curva junta varios videos.
export type RetentionContext={sellsWell?:boolean;severalVideos?:boolean};
export type RetentionReading={summary:string;drops:Array<RetentionDrop&{title:string;detail:string}>};

// La curva que manda Meta, lista para usar: sin los ceros del final (el video ya terminó).
export function parseCurve(value:unknown):number[]|null {
  const first=(Array.isArray(value)?value:[]).find(item=>item&&typeof item==='object'&&Array.isArray((item as {value?:unknown}).value)) as {value:unknown[]}|undefined;
  if(!first)return null;
  const curve=first.value.slice(0,CURVE_SECONDS.length).map(Number);
  if(curve.some(point=>!Number.isFinite(point)))return null;
  const points=curve.map(point=>Math.min(100,Math.max(0,point)));
  while(points.length&&points[points.length-1]===0)points.pop();
  return points.length>3&&points[0]>0?points:null;
}

export const hasCurve=(value:VideoRetention|null|undefined):value is VideoRetention&{curve:number[]}=>Boolean(value?.curve&&value.plays>=MIN_PLAYS);

// Si la curva sigue después de que el video terminó, el anuncio mostró también otros videos más largos.
export const outlastsVideo=(curve:number[],length:number)=>length>0&&CURVE_SECONDS[curve.length-1]>length+2;

// Promedio de los otros videos. Cada segundo parte del anterior y solo mira los videos que siguen: así
// la línea no sube cuando termina uno corto. Corta donde ya terminó más de la mitad.
export function averageRetention(others:Array<VideoRetention|null|undefined>):{curve:number[];averageSeconds:number|null}|null {
  const valid=others.filter(hasCurve);
  if(!valid.length)return null;
  const curve:number[]=[];
  for(let index=0;index<CURVE_SECONDS.length;index++) {
    const running=valid.filter(item=>item.curve.length>index);
    if(!running.length||running.length*2<valid.length)break;
    const total=(at:number)=>running.reduce((sum,item)=>sum+item.curve[at],0);
    const before=index?total(index-1):0;
    curve.push(index?before>0?curve[index-1]*total(index)/before:0:total(0)/running.length);
  }
  const times=valid.map(item=>item.averageSeconds).filter((time):time is number=>time!==null);
  return {curve,averageSeconds:times.length?times.reduce((sum,time)=>sum+time,0)/times.length:null};
}

const percent=(value:number)=>`${Math.round(value)} %`;

export function readRetention(curve:number[],average:number[]|null,{sellsWell=false,severalVideos=false}:RetentionContext={}):RetentionReading {
  const at3=curve[3],usual=average?.[3]??null;
  const weakStart=usual!==null&&at3<=usual-5&&at3<=usual*.85;
  const strongStart=usual!==null&&at3>=usual+5&&at3>=usual*1.15;
  const drops:RetentionReading['drops']=[];
  if(weakStart)drops.push({kind:'arranque',from:0,to:3,title:'Pierde más gente que tus otros videos en el arranque.',detail:`A los 3 segundos sigue mirando el ${percent(at3)}, contra el ${percent(usual)} de tus otros videos. ${sellsWell?'Igual es de los que mejor venden: no lo toques. Si querés mejorarlo, probá otro comienzo en una copia.':'Probá otro comienzo.'}`});
  // Con varios videos juntos, una caída puede ser solo que uno de ellos terminó.
  const drop=severalVideos?null:sharpestDrop(curve,average);
  if(drop)drops.push({kind:'caida',...drop,title:`Hay una caída fuerte entre los segundos ${drop.from} y ${drop.to}.`,detail:`Se va el ${percent((1-curve[drop.to]/curve[drop.from])*100)} de los que seguían mirando. ${sellsWell?'Igual es de los que mejor venden: si querés probar un cambio ahí, hacelo en una copia.':'Fijate qué pasa en esa parte del video.'}`});
  const summary=weakStart?sellsWell?'Vende bien, aunque en los primeros 3 segundos se va más gente que en tus otros videos.':'En los primeros 3 segundos se va más gente que en tus otros videos.'
    :drop?`Caída fuerte entre los segundos ${drop.from} y ${drop.to}.`
    :strongStart?`Engancha más que tus otros videos: a los 3 segundos sigue el ${percent(at3)}.`
    :`A los 3 segundos sigue mirando el ${percent(at3)}.`;
  return {summary,drops};
}

// El tramo de 2 segundos, después del arranque, donde se va la mayor parte de los que quedaban. Tiene
// que ser una caída grande y bastante mayor que la habitual de la tienda en ese mismo momento.
function sharpestDrop(curve:number[],average:number[]|null) {
  // Si el video terminó antes, sus últimos segundos siempre caen: no es un problema del video.
  const end=Math.min(LAST_EXACT,curve.length<CURVE_SECONDS.length?curve.length-3:LAST_EXACT);
  let best:{from:number;to:number;lost:number}|null=null;
  for(let from=3;from+2<=end;from++) {
    const to=from+2;
    if(curve[from]<=0||curve[from]-curve[to]<4)continue;
    const lost=1-curve[to]/curve[from];
    const usual=average&&average.length>to&&average[from]>0?1-average[to]/average[from]:0;
    if(lost>=.25&&lost>=usual*1.5&&(!best||lost>best.lost))best={from,to,lost};
  }
  return best&&{from:best.from,to:best.to};
}

// "Segundo 7" o, en los tramos, "Segundos 15 a 20".
export function secondLabel(index:number) {
  const second=CURVE_SECONDS[index];
  if(index<=LAST_EXACT)return `Segundo ${second}`;
  return index===CURVE_SECONDS.length-1?'Más de 60 segundos':`Segundos ${second} a ${CURVE_SECONDS[index+1]}`;
}
