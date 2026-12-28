import { getAlertReads, getStoreIdentityByAccount, saveAlertReads } from '../db/database';
import { alertKeys, alertState, isHidden, marksToLower } from './alert-marks';
import { buildAlerts, reviewedAlerts, type AlertInput, type BusinessAlert } from './alerts';
import { alertsEmail } from './email/alerts-email';
import { sendEmail } from './email/send';
import { argentinaDay } from './local-date';
import { notify, storeName, type Sender } from './notifications';

// Mail de cosas urgentes: solo para quien lo prendió en Acciones, como mucho uno por día y solo si hay algo NUEVO
// de alta prioridad. Usa las mismas reglas que la campanita. Lo que ya se avisó queda marcado (como si el mail fuera
// una persona más del equipo) y vuelve a salir solo si empeora o si se resuelve y pasa de nuevo.
export const MAIL_VIEWER='mail';
export const pesos=(value:number)=>`${Math.round(value)<0?'-':''}$ ${Math.abs(Math.round(value)).toLocaleString('es-AR')}`;
export type LoadedAlerts={input:AlertInput;reputation:boolean;syncDone:boolean};

// Lo nuevo de alta prioridad: ni avisado antes por mail ni guardado por el dueño en el panel.
export function freshUrgent(alerts:BusinessAlert[],mailed:Parameters<typeof alertState>[1],owner:Parameters<typeof alertState>[1],day:string) {
  return alerts.filter(alert=>alert.kind==='danger'&&alertState(alert,mailed,day)==='new'&&!isHidden(alertState(alert,owner,day)));
}

export async function alertEmailFor(userId:string,options:{load:(userId:string,now:Date)=>Promise<LoadedAlerts>;now?:Date;send?:Sender}) {
  const now=options.now||new Date(),day=argentinaDay(now.toISOString());
  const {input,reputation,syncDone}=await options.load(userId,now),alerts=buildAlerts(input);
  const identity=await getStoreIdentityByAccount(userId),owner=await getAlertReads(userId,identity?.owner_clerk_user_id||userId);
  let mailed=await getAlertReads(userId,MAIL_VIEWER);
  for(const {key,state} of marksToLower(alerts,reviewedAlerts(input,{products:true,costs:true,reputation,syncDone}),mailed))mailed=await saveAlertReads(userId,MAIL_VIEWER,[key],state);
  const fresh=freshUrgent(alerts,mailed,owner,day);
  if(!fresh.length)return {sent:false,reason:'nothing_new'};
  const result=await notify(userId,'alerts',day,account=>alertsEmail({ownerName:account.owner_name,storeName:storeName(account),alerts:fresh,money:pesos}),options.send||sendEmail);
  if(result.sent)await saveAlertReads(userId,MAIL_VIEWER,fresh.flatMap(alertKeys),'seen');
  return result;
}
