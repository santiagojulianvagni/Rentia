// Aviso de reputación de Mercado Libre en el Dashboard: el vendedor lo puede cerrar con la X.
// Se guarda (en este navegador, por tienda) cómo estaba la reputación al cerrarlo: el color y los
// porcentajes de reclamos, cancelaciones y demoras. El aviso vuelve a abrirse solo si la reputación
// empeora respecto de ese momento: baja de color o sube alguno de los porcentajes.
import { COLOR_LABELS, formatRate, reputationView, type ColorId, type MetricKey, type ReputationAlert, type StoredReputation } from './meli-reputation';

export type ReputationSnapshot={color:ColorId;rates:Record<MetricKey,number|null>};
export type ReputationDismissal=ReputationSnapshot&{at:string};

const KEYS:MetricKey[]=['claims','cancellations','delayed'];
// De peor a mejor. Gris (sin color todavía) no se compara.
const RANK:Record<ColorId,number|null>={red:1,orange:2,yellow:3,light_green:4,green:5,gray:null};
const finite=(value:unknown):value is number=>typeof value==='number'&&Number.isFinite(value);
// Se compara con la misma precisión que se muestra (11,1 %): un cambio que no se ve no reabre el aviso.
const shown=(rate:number)=>Math.round(rate*1000);

// Color que manda (el real si está protegido) y los tres porcentajes de hoy.
export function reputationSnapshot(stored:StoredReputation,site:string|null='MLA'):ReputationSnapshot {
  const view=reputationView(stored,site);
  const rate=(key:MetricKey)=>{const value=stored.metrics[key]?.rate;return finite(value)?value:null;};
  return {color:view.realColor||view.color,rates:{claims:rate('claims'),cancellations:rate('cancellations'),delayed:rate('delayed')}};
}

// ¿Empeoró desde que se cerró el aviso? Bajó de color, o subió algún porcentaje que se conocía
// en los dos momentos.
export function reputationGotWorse(before:ReputationSnapshot,now:ReputationSnapshot) {
  const was=RANK[before.color],is=RANK[now.color];
  if(was!==null&&is!==null&&is<was)return true;
  return KEYS.some(key=>{
    const a=before.rates[key],b=now.rates[key];
    return finite(a)&&finite(b)&&shown(b)>shown(a);
  });
}

// Lo guardado en el navegador, validado antes de usarlo (puede estar roto o ser de otra versión).
export function readReputationDismissal(json:string|null):ReputationDismissal|null {
  if(!json)return null;
  try {
    const value=JSON.parse(json) as Partial<ReputationDismissal>;
    if(!value||typeof value!=='object'||typeof value.color!=='string'||!(value.color in RANK)||!value.rates||typeof value.rates!=='object')return null;
    const rates={} as Record<MetricKey,number|null>;
    for(const key of KEYS) {const rate=(value.rates as Record<string,unknown>)[key];rates[key]=finite(rate)?rate:null;}
    return {color:value.color as ColorId,rates,at:typeof value.at==='string'?value.at:''};
  }catch{return null;}
}

// Clave de guardado por tienda (cuenta de Mercado Libre conectada).
export const reputationDismissKey=(storeId:string|null|undefined)=>`rentia-meli-rep-hidden:${storeId||'tienda'}`;

// Qué mostrar: el aviso abierto, o cerrado (queda el puntito rojo). Si se había cerrado y empeoró,
// vuelve a abrirse con la marca "Empeoró".
export function reputationNoticeState(dismissal:ReputationDismissal|null,now:ReputationSnapshot):{hidden:boolean;worse:boolean} {
  if(!dismissal)return {hidden:false,worse:false};
  const worse=reputationGotWorse(dismissal,now);
  return {hidden:!worse,worse};
}

// Cómo mantener al día lo guardado, ya con los datos de hoy cargados (now: null = hoy no hay aviso).
// - Si ya no hay aviso (la reputación se recuperó), se borra: si después vuelve a caer, el aviso
//   aparece de nuevo aunque los números sean mejores que cuando se cerró.
// - Si sigue cerrado y la reputación mejoró, se guarda lo de hoy: una caída posterior cuenta como
//   que empeoró. Un porcentaje o color que hoy no se conoce conserva el guardado.
// - Si empeoró (el aviso está abierto con "Empeoró") no se toca.
// Devuelve undefined si no hay que cambiar nada, null para borrarlo o lo nuevo para guardar.
export function nextReputationDismissal(dismissal:ReputationDismissal|null,now:ReputationSnapshot|null):ReputationDismissal|null|undefined {
  if(!dismissal)return undefined;
  if(!now)return null;
  if(reputationGotWorse(dismissal,now))return undefined;
  const color=RANK[now.color]!==null?now.color:dismissal.color;
  const rates={} as Record<MetricKey,number|null>;
  for(const key of KEYS) {const rate=now.rates[key];rates[key]=finite(rate)?rate:dismissal.rates[key];}
  const same=color===dismissal.color&&KEYS.every(key=>rates[key]===dismissal.rates[key]);
  return same?undefined:{color,rates,at:dismissal.at};
}

// La línea corta del aviso: "Reputación en Rojo · reclamos 11,1 % (máx 6 %) · cancelaciones 3,7 % (máx 3 %)".
// Si no hay nada pasado del límite (o es un aviso de "cuidá tu reputación"), va la frase del aviso.
const LINE_NOUNS:Record<MetricKey,string>={claims:'reclamos',cancellations:'cancelaciones',delayed:'demoras'};
export type ReputationLine={label:string;parts:Array<{key:MetricKey;noun:string;rate:string;max:string}>;text:string|null};
export function reputationLine(alert:ReputationAlert):ReputationLine {
  const label=alert.tone==='risk'?'Cuidá tu reputación':`Reputación en ${COLOR_LABELS[alert.color]}`;
  const parts=alert.tone==='risk'?[]:alert.goals.filter(goal=>goal.state==='over').map(goal=>({key:goal.key,noun:LINE_NOUNS[goal.key],rate:formatRate(goal.rate),max:formatRate(goal.limit)}));
  return {label,parts,text:parts.length?null:alert.sub};
}
