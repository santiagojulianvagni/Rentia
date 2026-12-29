import { CONNECTIONS, whenLabel, type ConnectionKey } from '../connections';
import { APP_URL, render, type Block, type Email } from './templates';

// Una conexión que se cortó, o un permiso que está por vencer. Un solo mail por corte y por vencimiento.
export type ConnectionTrouble={key:ConnectionKey;kind:'reconnect'|'expiring';lastAt:string|null;until:string|null};
const hello=(name:string|null)=>{const first=(name||'').trim().split(/\s+/)[0];return first?`¡Hola, ${first}!`:'¡Hola!';};
const missing=(key:ConnectionKey)=>({stores:'No entran ventas nuevas y tu ganancia queda incompleta.',money:'No vemos la plata que se te va a liberar.',ads:'No vemos lo que gastás en anuncios, así que tu ganancia se ve más alta de lo que es.'})[CONNECTIONS[key].group];

export function connectionsEmail(input:{ownerName:string|null;storeName:string;items:ConnectionTrouble[];now:Date}):Email|null {
  const now=input.now.getTime(),cut=input.items.filter(item=>item.kind==='reconnect'),soon=input.items.filter(item=>item.kind==='expiring');
  if(!cut.length&&!soon.length)return null;
  const name=(item:ConnectionTrouble)=>CONNECTIONS[item.key].name;
  const title=cut.length?cut.length===1?`${name(cut[0])} se desconectó de Rentia`:`${cut.length} conexiones se cortaron`:soon.length===1?`El permiso de ${name(soon[0])} está por vencer`:`${soon.length} permisos están por vencer`;
  const blocks:Block[]=[
    ...cut.map(item=>({kind:'box' as const,tone:'warn' as const,title:name(item),text:`${item.lastAt?`Trajo datos hasta ${whenLabel(item.lastAt,now)}. `:''}${missing(item.key)}`})),
    ...soon.map(item=>({kind:'box' as const,tone:'info' as const,title:name(item),text:`El permiso vence ${whenLabel(item.until,now)}. Si lo renovás antes, no se corta nada.`})),
    {kind:'p',text:cut.length?'Volver a conectar lleva unos segundos. Lo que ya se importó no se borra y Rentia completa sola los días que faltan.':'Renovarlo lleva unos segundos: entrás, aceptás y listo.'},
  ];
  return {subject:title,...render({
    preheader:cut.length?`Volvé a conectarla para que ${input.storeName} no pierda datos.`:'Renovalo ahora y no se corta nada.',
    eyebrow:'Integraciones',title,greeting:hello(input.ownerName),blocks,
    cta:{label:cut.length?'Volver a conectar':'Renovar el permiso',url:`${APP_URL}/panel?section=integraciones`},
    note:'Te avisamos una sola vez por cada corte.',
  })};
}
