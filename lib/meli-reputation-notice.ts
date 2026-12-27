import { COLOR_LABELS, reputationAlert, type ColorId, type ReputationAlert, type StoredReputation } from './meli-reputation';
import type { AlertInput, AlertThing } from './alerts';

// La reputación de Mercado Libre como una alerta más de la campanita. Lleva por separado el color y cada
// porcentaje pasado del límite, para volver a avisar si baja de color o si alguno empeora.
const BADNESS:Record<ColorId,number>={gray:0,green:1,light_green:2,yellow:3,orange:4,red:5};

// "Reputación en Rojo", para el puntito al lado de Mercado Libre.
export const reputationLabel=(alert:ReputationAlert)=>alert.tone==='risk'?'Cuidá tu reputación':`Reputación en ${COLOR_LABELS[alert.color]}`;

export function reputationNotice(stored:StoredReputation|null|undefined,site:string|null):AlertInput['reputation'] {
  const alert=stored?reputationAlert(stored,site):null;
  if(!alert)return null;
  const over:AlertThing[]=alert.goals.filter(goal=>goal.state==='over'&&goal.rate!==null).map(goal=>({name:goal.key,level:Math.round((goal.rate||0)*1000)/10}));
  return {kind:alert.tone==='red'?'danger':'warning',title:alert.title,detail:alert.sub,things:[{name:'color',level:BADNESS[alert.color]},...over]};
}
