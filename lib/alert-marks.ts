import type { BusinessAlert } from './alerts';

// Alertas vistas u ocultadas. Cada marca guarda de qué cosa habla la alerta (esa campaña, el margen, los
// productos sin costo) y qué tan grave estaba al marcarla. Vuelve a aparecer como nueva solo si aparece
// otra cosa o si la misma empeoró de verdad: que una cifra se mueva un poco no alcanza.
export type AlertMark='seen'|'dismissed';
export type AlertReads=Record<string,AlertMark>;
export type AlertState='new'|AlertMark;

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
const COUNTS=new Set(['costs','products','stock']);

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

export function alertState(alert:BusinessAlert,reads:AlertReads):AlertState {
  const marks=readMarks(reads);
  let hidden=true;
  for(const thing of things(alert)){
    const mark=marks.get(prefix(alert.id,thing.name));
    if(!mark||gotWorse(alert.id,thing.level,mark.level))return 'new';
    if(mark.state!=='dismissed')hidden=false;
  }
  return hidden?'dismissed':'seen';
}

// Cómo quedan las marcas al guardar otras: reemplazan a las que había de la misma cosa.
export function withMarks(reads:AlertReads,keys:string[],state:AlertMark):AlertReads {
  const replaced=new Set(keys.map(markPrefix)),next:AlertReads={};
  for(const [key,value] of Object.entries(reads)){const own=markPrefix(key);if(!own||!replaced.has(own))next[key]=value;}
  for(const key of keys)next[key]=reads[key]==='dismissed'?'dismissed':state;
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
