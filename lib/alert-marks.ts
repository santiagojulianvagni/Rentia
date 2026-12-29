import type { BusinessAlert } from './alerts';

// Alertas vistas u ocultadas. Cada marca guarda de qué cosa habla la alerta (esa campaña, el margen, los
// productos sin costo) y qué tan grave estaba al marcarla. Vuelve a aparecer como nueva solo si aparece
// otra cosa o si la misma empeoró de verdad: que una cifra se mueva un poco no alcanza.
//
// «Ya lo hice» y «Recordámelo en 7 días» también sacan la alerta, pero con fecha: si para ese día sigue
// pasando, vuelve sola. La fecha va adentro de la marca ("done:2027-01-04").
export type AlertMark='seen'|'dismissed'|`snoozed:${string}`|`done:${string}`;
export type AlertReads=Record<string,AlertMark>;
export type AlertState='new'|'seen'|'dismissed'|'snoozed'|'done';
export const SNOOZE_DAYS=7;
export const ALERT_MARK=/^(?:seen|dismissed|(?:snoozed|done):\d{4}-\d{2}-\d{2})$/;
const today=()=>new Date(Date.now()-3*3600000).toISOString().slice(0,10);
export const markBase=(mark:AlertMark)=>mark.split(':')[0] as Exclude<AlertState,'new'>;
export const markUntil=(mark:AlertMark):string|null=>mark.split(':')[1]||null;
// La marca con fecha, a contar desde hoy (hora de Argentina).
export function timedMark(kind:'snoozed'|'done',from=today()):AlertMark {
  const date=new Date(`${from}T12:00:00Z`);date.setUTCDate(date.getUTCDate()+SNOOZE_DAYS);
  return `${kind}:${date.toISOString().slice(0,10)}`;
}
// Ya pasó la fecha: la alerta vuelve a aparecer.
const expired=(mark:AlertMark,day:string)=>{const until=markUntil(mark);return until!==null&&day>=until;};
// Marcar todo como visto no trae de vuelta lo que se sacó de la lista.
const keeps=(mark:AlertMark|undefined,day:string)=>Boolean(mark&&markBase(mark)!=='seen'&&!expired(mark,day));
export const isHidden=(state:AlertState)=>state!=='new'&&state!=='seen';

const things=(alert:BusinessAlert)=>alert.things?.length?alert.things:[{name:'',level:1}];
const prefix=(id:string,name:string)=>`${id}|${name}=`;
export const markKey=(id:string,name:string,level:number)=>`${prefix(id,name)}${level}`;
export const alertKeys=(alert:BusinessAlert)=>things(alert).map(thing=>markKey(alert.id,thing.name,thing.level));

// "margin-low|=3.3" → margen, sin nombre, nivel 3,3. Las marcas viejas (id:título) no se leen.
export function readMarkKey(key:string):{id:string;name:string;level:number}|null {
  const match=key.match(/^([a-z0-9-]+)\|([\s\S]*)=(\d+(?:\.\d+)?)$/);
  return match?{id:match[1],name:match[2],level:Number(match[3])}:null;
}
// La parte que identifica a la cosa, sin el nivel: al guardar una marca nueva se borra la anterior.
export function markPrefix(key:string) {
  const mark=readMarkKey(key);
  return mark?prefix(mark.id,mark.name):null;
}

// Puntos que tiene que empeorar cada una para volver a avisar. Margen y ventas, en puntos porcentuales;
// reputación, en puntos de reclamos, cancelaciones o demoras (un color menos siempre avisa).
const STEP:Record<string,number>={'margin-low':3,'margin-drop':3,'sales-drop':10,'meli-reputation':.5};
const COUNTS=new Set(['costs','products','stock','carts','dispatch-overdue-tiendanube','dispatch-overdue-shopify']);

export function gotWorse(id:string,now:number,before:number) {
  if(now<=before)return false;
  if(STEP[id])return now-before>=STEP[id]-1e-9;
  // Cantidades: con pocas, una más ya cuenta; con muchas, desde un 20 % más.
  if(COUNTS.has(id))return now>before+Math.floor(before*.2);
  if(id==='campaigns'||id==='launched-ads')return now>=before*1.5;
  return true;
}

type Marks=Map<string,{id:string;name:string;level:number;state:AlertMark}>;
function readMarks(reads:AlertReads):Marks {
  const marks:Marks=new Map();
  for(const [key,state] of Object.entries(reads)){
    const mark=readMarkKey(key);
    if(mark)marks.set(prefix(mark.id,mark.name),{...mark,state});
  }
  return marks;
}

export function alertState(alert:BusinessAlert,reads:AlertReads,day=today()):AlertState {
  const marks=readMarks(reads);
  let hidden:AlertState|null=null,shown=false;
  for(const thing of things(alert)){
    const mark=marks.get(prefix(alert.id,thing.name));
    if(!mark||expired(mark.state,day)||gotWorse(alert.id,thing.level,mark.level))return 'new';
    const state=markBase(mark.state);
    if(state==='seen')shown=true;else hidden=hidden||state;
  }
  return shown||!hidden?'seen':hidden;
}

// Hasta cuándo está guardada, o cómo se había marcado si ya volvió («lo marcaste como hecho y sigue igual»).
export function alertMarkOf(alert:BusinessAlert,reads:AlertReads):AlertMark|null {
  const marks=readMarks(reads);
  return things(alert).map(thing=>marks.get(prefix(alert.id,thing.name))?.state).find(state=>state&&state!=='seen')||null;
}
export const cameBack=(alert:BusinessAlert,reads:AlertReads,day=today())=>{const mark=alertMarkOf(alert,reads);return mark&&expired(mark,day)?markBase(mark):null;};

// Volver a mostrar: se borran las marcas de esas cosas.
export function withoutMarks(reads:AlertReads,keys:string[]):AlertReads {
  const removed=new Set(keys.map(markPrefix));
  return Object.fromEntries(Object.entries(reads).filter(([key])=>!removed.has(markPrefix(key))));
}

// Cómo quedan las marcas al guardar otras: reemplazan a las que había de la misma cosa.
export function withMarks(reads:AlertReads,keys:string[],state:AlertMark,day=today()):AlertReads {
  const replaced=new Set(keys.map(markPrefix)),next:AlertReads={};
  for(const [key,value] of Object.entries(reads)){const own=markPrefix(key);if(!own||!replaced.has(own))next[key]=value;}
  for(const key of keys)next[key]=state==='seen'&&keeps(reads[key],day)?reads[key]:state;
  return next;
}

// Marcas para bajar: lo que se marcó mejoró, o se resolvió. Así, si más adelante vuelve a empeorar, se
// compara contra lo mejor que estuvo y no contra el peor momento. "reviewed" son las alertas que hoy se
// pudieron revisar con datos completos: solo esas se dan por resueltas.
export function marksToLower(alerts:BusinessAlert[],reviewed:string[],reads:AlertReads):Array<{key:string;state:AlertMark}> {
  const current=new Map(alerts.flatMap(alert=>things(alert).map(thing=>[prefix(alert.id,thing.name),thing.level] as const)));
  const lower:Array<{key:string;state:AlertMark}>=[];
  for(const [own,mark] of readMarks(reads)){
    const known=current.get(own);
    if(known===undefined&&!reviewed.some(id=>mark.id===id||mark.id.startsWith(`${id}-`)&&id==='meta-account'))continue;
    const level=known??0;
    if(gotWorse(mark.id,mark.level,level))lower.push({key:markKey(mark.id,mark.name,level),state:mark.state});
  }
  return lower;
}
