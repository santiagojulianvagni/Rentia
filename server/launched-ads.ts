import { getAccount, getSelectedMetaAdAccount } from '../db/database';
import { logAdChange } from '../db/ad-changes';
import { findLaunch, launchRows, saveAdNumbers, saveAdStatus, watchedUsers, type LaunchRow } from '../db/ad-launches';
import type { AdAction } from '../lib/ad-control';
import type { AdLaunch } from '../lib/ad-launch';
import { losingAdsEmail } from '../lib/email/losing-ads-email';
import { sendEmail } from '../lib/email/send';
import { adOutcome, type LosingAd } from '../lib/launched-ads';
import { readAd, readAdNumbers, setAdStatus } from '../lib/meta-launch';
import { notifyMany, storeName, type Sender } from '../lib/notifications';
import { AdControlError, metaRefusal, type AdControlUser } from './ad-control';
import { launchAccount } from './ad-launch';

// Cómo les va a los anuncios creados desde Rentia: cuánto gastaron contra lo que dejaron sus ventas. Solo se
// avisa: pausar uno lo decide y lo toca siempre una persona.
const HOUR=3_600_000,DAYS=90;
const since=()=>new Date(Date.now()-DAYS*24*HOUR).toISOString();
const outcome=(row:LaunchRow)=>adOutcome({spend:Number(row.spend||0),purchases:Number(row.purchases||0),value:Number(row.purchase_value||0),margin:row.margin,perSale:row.per_sale});

// Lo último guardado; si tiene más de maxAge, antes se le pregunta a Meta (un pedido cada 50 anuncios).
async function freshRows(userId:string,accountId:string,maxAge:number) {
  const rows=await launchRows(userId,accountId,since()),limit=Date.now()-maxAge;
  if(!rows.some(row=>!row.checked_at||Date.parse(row.checked_at)<limit))return rows;
  const numbers=await readAdNumbers(userId,accountId,rows.map(row=>row.external_ad_id));
  await saveAdNumbers(userId,rows.map(({external_ad_id:adId})=>{const found=numbers.get(adId);return {adId,status:found?.status||'ARCHIVED',spend:found?.spend??null,purchases:found?.purchases??null,value:found?.value??null};}));
  return launchRows(userId,accountId,since());
}

export async function launchedAds(userId:string,accountId:string,limit=12):Promise<AdLaunch[]> {
  const rows=await freshRows(userId,accountId,10*60_000).catch(()=>launchRows(userId,accountId,since()));
  return rows.slice(0,limit).map(row=>{const {profit,losing}=outcome(row);return {id:Number(row.id),at:row.at,actor:row.actor,name:row.ad_name,format:row.format,adId:row.external_ad_id,accountId:row.external_account_id,status:row.ad_status,spend:row.spend,profit,losing,watch:Number(row.watch)===1};});
}

// Los que están activos, perdiendo plata y con el aviso pedido. El peor, primero.
export async function losingAds(userId:string,maxAge=3*HOUR):Promise<LosingAd[]> {
  const account=await getSelectedMetaAdAccount(userId);
  if(!account)return [];
  return (await freshRows(userId,account.external_account_id,maxAge)).filter(row=>Number(row.watch)===1&&row.ad_status==='ACTIVE').flatMap(row=>{
    const {profit,losing}=outcome(row);
    return losing?[{adId:row.external_ad_id,name:row.ad_name,spend:Number(row.spend),lost:-Number(profit)}]:[];
  }).sort((a,b)=>b.lost-a.lost);
}

// Una vez por día: un mail por cada anuncio que empezó a perder plata (nunca dos veces por el mismo).
export async function dailyLosingAds(send:Sender=sendEmail,budgetMs=30_000) {
  const result={checked:0,sent:0,failed:0},end=Date.now()+budgetMs;
  for(const userId of await watchedUsers(since())){
    if(Date.now()>end)break;
    result.checked++;
    try {
      const [ads,account]=await Promise.all([losingAds(userId,HOUR),getAccount(userId)]);
      const mail=await notifyMany(userId,ads.map(ad=>({kind:'ad_losing',ref:ad.adId})),(owner,fresh)=>losingAdsEmail({ownerName:owner.owner_name,storeName:storeName(owner),currency:account?.currency||'ARS',ads:ads.filter(ad=>fresh.some(key=>key.ref===ad.adId))}),send);
      if(mail.sent)result.sent++;
    } catch { result.failed++; }
  }
  return result;
}

// Pausar o activar un anuncio que se creó desde Rentia, a pedido de una persona que ya lo confirmó en pantalla.
export async function changeLaunchedAd(user:AdControlUser,adId:string,action:AdAction) {
  const account=await launchAccount(user),known=await findLaunch(user.id,adId);
  if(known?.external_account_id!==account.id)throw new AdControlError('unknown_ad');
  const target=action==='pause'?'PAUSED':'ACTIVE',read=()=>readAd(user.id,adId),before=await read();
  if(before.accountId!==account.id)throw new AdControlError('unknown_ad');
  if(!['ACTIVE','PAUSED'].includes(before.status))throw new AdControlError('ad_closed');
  let after=before;
  if(before.status!==target){
    try { await setAdStatus(user.id,adId,target);after=await read(); }
    catch(error) { const refused=metaRefusal(error,'ad-status','ads/launch');throw refused.message==='meta_error'?new AdControlError('change_unsure',refused.detail):refused; }
    if(after.status!==target)throw new AdControlError('change_unsure');
    await logAdChange({userId:user.id,actor:user.name||'Rentia',accountId:account.id,campaignId:after.campaignId,adId,name:after.name||known.ad_name,action,before:before.status,after:after.status});
  }
  const status=!after.effectiveStatus||after.effectiveStatus==='IN_PROCESS'?after.status:after.effectiveStatus;
  await saveAdStatus(user.id,adId,status);
  return {status};
}
