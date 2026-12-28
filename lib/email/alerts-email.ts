import { APP_URL, render, type Email } from './templates';
import type { BusinessAlert } from '../alerts';

// Mail de cosas urgentes: lo nuevo de alta prioridad, con la plata en juego. Lo prende cada tienda en Acciones.
const hello=(name:string|null)=>{const first=(name||'').trim().split(/\s+/)[0];return first?`¡Hola, ${first}!`:'¡Hola!';};
export function alertsEmail(input:{ownerName:string|null;storeName:string;alerts:BusinessAlert[];money:(value:number)=>string}):Email {
  const {alerts}=input,[first]=alerts,rest=alerts.length-1;
  const title=alerts.length===1?first.title:`${alerts.length} cosas nuevas para resolver`;
  return {subject:rest?`${first.title} y ${rest===1?'1 cosa más':`${rest} cosas más`}`:first.title,...render({
    preheader:first.detail.slice(0,140),eyebrow:'Para resolver',title,greeting:hello(input.ownerName),
    blocks:[{kind:'p',text:`Esto es nuevo en ${input.storeName} y conviene mirarlo hoy.`},
      ...alerts.slice(0,6).map(alert=>({kind:'box' as const,tone:'warn' as const,title:alert.title,text:`${alert.detail}${alert.amount?` En juego: ${input.money(alert.amount.value)} (${alert.amount.label}).`:''}`}))],
    cta:{label:'Ver qué hacer',url:`${APP_URL}/panel?section=acciones`},
    note:'Te llega porque prendiste los avisos urgentes en Acciones › Cuándo avisarte. Es como mucho uno por día y lo podés apagar ahí mismo.',
  })};
}
