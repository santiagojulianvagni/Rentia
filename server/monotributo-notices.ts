import { database } from '../db/client';
import { getMonotributoData } from '../db/monotributo';
import { daysBetween, monotributoAdvice, monotributoModel } from '../lib/monotributo';
import { monotributoEmail } from '../lib/email/monotributo-email';
import { notify, storeName, type Sender } from '../lib/notifications';
import { sendEmail } from '../lib/email/send';

// Mail de la recategorización del monotributo (tarea diaria). Solo a monotributistas con categoría y solo cuando hay
// algo para hacer: 15 días antes de la fecha límite, si les toca subir, bajar o salir; y de nuevo 3 días antes, si
// les toca subir o salir. Quien sigue en la misma categoría no recibe nada. notify() evita repetirlo.
export const FIRST_NOTICE_DAYS=15,LAST_NOTICE_DAYS=3;
export async function monotributoNoticeFor(userId:string,options:{now?:Date;send?:Sender}={}) {
  const now=options.now||new Date(),data=await getMonotributoData(userId,now,{onlyIfMonotributo:true});
  if('skipped' in data||!data.settings.category)return {sent:false,reason:'not_monotributista'};
  const model=monotributoModel({today:data.today,months:data.months,category:data.settings.category,activity:data.settings.activity,firstMonth:data.firstMonth});
  const recat=model.recats[0],days=daysBetween(data.today,recat.deadline),advice=monotributoAdvice(model);
  if(!recat.closed||recat.change==='same'||days>FIRST_NOTICE_DAYS)return {sent:false,reason:'nothing_new'};
  // Sin todos los meses solo se avisa lo que ya es seguro: con más ventas la categoría solo puede ser mayor.
  if(recat.partial&&recat.change==='down')return {sent:false,reason:'missing_months'};
  const last=days<=LAST_NOTICE_DAYS;
  if(last&&recat.change==='down')return {sent:false,reason:'nothing_new'};
  return notify(userId,'monotributo_recat',`${recat.month}:${last?'2':'1'}`,account=>monotributoEmail({ownerName:account.owner_name,storeName:storeName(account),model,out:advice==='out'||advice==='exit',days}),options.send||sendEmail);
}

const TIME_LIMIT=20_000;
export async function dailyMonotributoNotices(now=new Date(),send:Sender=sendEmail) {
  const users=await database().prepare("SELECT user_id FROM monotributo_settings WHERE enabled=1 AND category IS NOT NULL UNION SELECT user_id FROM arca_settings WHERE iva_condition='monotributo' AND monotributo_category IS NOT NULL").all<{user_id:string}>();
  const result={checked:0,sent:0},started=Date.now();
  for(const {user_id:userId} of users.results) {
    if(Date.now()-started>TIME_LIMIT)break;
    result.checked++;
    if((await monotributoNoticeFor(userId,{now,send}).catch(()=>({sent:false}))).sent)result.sent++;
  }
  return result;
}
