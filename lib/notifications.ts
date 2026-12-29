import { claimEmail, finishEmail, getAccount, releaseEmail, trialsEndingSoon, trialsRecentlyEnded } from '../db/database';
import { sendEmail, type SendResult } from './email/send';
import { forTeam, trialEndedEmail, trialEndingEmail, type Email } from './email/templates';
import { teamRecipients } from '../server/team-notices';

// Avisos por mail al dueño de la tienda. Cada uno lleva un tipo y una referencia: el mismo aviso
// nunca sale dos veces. Un mail que falla nunca rompe lo que lo disparó (cobro, baja, etc.).
type Account={email:string;owner_name:string|null;store_name:string|null};
export type Sender=(to:string,email:Email,options:{idempotencyKey:string})=>Promise<SendResult>;
const TRANSIENT=new Set(['not_configured','network','timeout']);

// El mail va al dueño y a quienes él haya elegido en Equipo. Cada uno lleva su propio registro: que falle el de una
// persona no frena ni repite el de las demás. La respuesta es la del dueño.
type Outcome=SendResult|{sent:false;reason:string};
async function deliver(userId:string,keys:NoticeKey[],build:(account:Account,fresh:NoticeKey[])=>Email|null,send:Sender):Promise<Outcome> {
  const account=await getAccount(userId) as Account|null;
  if (!account?.email||account.email.endsWith('.invalid')) return {sent:false,reason:'no_recipient'};
  const own=await sendTo(userId,account,'',keys,build,send);
  for(const person of await teamRecipients(userId,keys.map(key=>key.kind))) {
    if(person.email.toLowerCase()===account.email.toLowerCase()) continue;
    await sendTo(userId,{...account,email:person.email,owner_name:person.name},`@${person.key}`,keys,build,send).catch(()=>undefined);
  }
  return own;
}
async function sendTo(userId:string,account:Account,mark:string,keys:NoticeKey[],build:(account:Account,fresh:NoticeKey[])=>Email|null,send:Sender):Promise<Outcome> {
  const claimed:Array<NoticeKey&{id:number}>=[];
  for (const key of keys) { const id=await claimEmail(userId,key.kind,`${key.ref}${mark}`); if (id!==null) claimed.push({...key,id}); }
  if (!claimed.length) return {sent:false,reason:'already_sent'};
  const email=build(account,claimed.map(({kind,ref})=>({kind,ref})));
  if (!email) { for (const item of claimed) await releaseEmail(item.id); return {sent:false,reason:'nothing_new'}; }
  const refs=claimed.length===1&&keys.length===1?claimed[0].ref:hashKey(claimed.map(item=>`${item.kind}:${item.ref}`).join('|'));
  const result=await send(account.email,mark?forTeam(email,storeName(account)):email,{idempotencyKey:`${userId}:${claimed[0].kind}:${refs}${mark}`});
  for (const item of claimed) {
    if (result.sent) await finishEmail(item.id,{status:'sent',providerId:result.id});
    else if (TRANSIENT.has(result.reason)||/^resend_5/.test(result.reason)) await releaseEmail(item.id);
    else await finishEmail(item.id,{status:result.reason==='invalid_recipient'?'skipped':'failed',error:result.reason});
  }
  return result;
}

export async function notify(userId:string,kind:string,ref:string,build:(account:Account)=>Email,send:Sender=sendEmail):Promise<Outcome> {
  try { return await deliver(userId,[{kind,ref}],account=>build(account),send); }
  catch { return {sent:false,reason:'error'}; }
}

export const storeName=(account:Account)=>account.store_name?.trim()||'tu tienda';

// Tarea diaria: aviso 3 días y 1 día antes de que termine la prueba, y cuando terminó.
export async function dailyTrialNotifications(now=new Date(),send:Sender=sendEmail) {
  const result={ending:0,ended:0};
  for (const trial of await trialsEndingSoon(now)) {
    const daysLeft=Math.max(1,Math.ceil((Date.parse(trial.trial_ends_at)-now.getTime())/86400000));
    const bucket=daysLeft<=1?'1':'3';
    const sent=await notify(trial.user_id,'trial_ending',`${trial.trial_ends_at}:${bucket}`,account=>trialEndingEmail({ownerName:account.owner_name,storeName:storeName(account),daysLeft,trialEndsAt:trial.trial_ends_at}),send);
    if (sent.sent) result.ending++;
  }
  for (const trial of await trialsRecentlyEnded(now)) {
    const sent=await notify(trial.user_id,'trial_ended',trial.trial_ends_at,account=>trialEndedEmail({ownerName:account.owner_name,storeName:storeName(account)}),send);
    if (sent.sent) result.ended++;
  }
  return result;
}

// Un mail que junta varios avisos (por ejemplo, varias ventas atrasadas): cada aviso se registra
// por separado y solo salen los que nunca se mandaron. Si no queda ninguno nuevo, no se manda nada.
export type NoticeKey={kind:string;ref:string};
const hashKey=(value:string)=>{let hash=2166136261;for (let index=0;index<value.length;index++) hash=Math.imul(hash^value.charCodeAt(index),16777619)>>>0;return hash.toString(36);};
export async function notifyMany(userId:string,keys:NoticeKey[],build:(account:Account,fresh:NoticeKey[])=>Email|null,send:Sender=sendEmail):Promise<Outcome> {
  try { return keys.length?await deliver(userId,keys,build,send):{sent:false,reason:'nothing_new'}; }
  catch { return {sent:false,reason:'error'}; }
}
