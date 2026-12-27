import { getIntegrationCredentials, getSelectedMetaAdAccount } from '../db/database';
import { closeLaunch, listLaunches, reserveLaunch } from '../db/ad-launches';
import { adLaunchState, type LaunchDraft, type LaunchIdentity, type LaunchOptions } from '../lib/ad-launch';
import { MetaApiError } from '../lib/meta';
import { createCreative, createPausedAd, fetchIdentity, fetchLaunchAdsets, fetchPageName, readAd, readAdset, videoCover, videoStatus } from '../lib/meta-launch';
import { hitRateLimit } from '../lib/rate-limit';
import { metaUrlTags } from '../lib/utm';
import { AdControlError, adControlAllowed, metaRefusal, type AdControlUser } from './ad-control';
import { HttpError } from './http/route';

const ROUTE='ads/launch';

// Cuenta publicitaria elegida, solo si la persona puede crear anuncios y dio los permisos.
export async function launchAccount(user:AdControlUser) {
  const integration=await getIntegrationCredentials(user.id,'meta');
  if(adLaunchState(adControlAllowed(user),integration?.scopes)!=='ready')throw new AdControlError('meta_permission');
  const account=await getSelectedMetaAdAccount(user.id);
  if(!account)throw new AdControlError('unknown_adset');
  return {id:account.external_account_id,name:account.name||account.external_account_id,currency:account.currency||'ARS'};
}

export async function getLaunchOptions(user:AdControlUser):Promise<LaunchOptions> {
  const empty={account:null,adsets:[],hidden:0,launches:[]};
  if(!adControlAllowed(user))return {state:'off',...empty};
  const state=adLaunchState(true,(await getIntegrationCredentials(user.id,'meta'))?.scopes);
  if(state!=='ready')return {state,...empty};
  const account=await launchAccount(user);
  const [found,launches]=await Promise.all([fetchLaunchAdsets(user.id,account.id),listLaunches(user.id)]);
  return {state,account,...found,launches};
}

export async function getLaunchIdentity(user:AdControlUser,adsetId:string):Promise<LaunchIdentity> {
  const account=await launchAccount(user),target=await readAdset(user.id,adsetId);
  if(target.accountId!==account.id)throw new AdControlError('unknown_adset');
  const identity=await fetchIdentity(user.id,account.id,adsetId);
  if(!identity)throw new AdControlError('no_page');
  return {pageName:await fetchPageName(user.id,identity.pageId).catch(()=>''),instagram:Boolean(identity.instagramId)};
}

// Crea el anuncio, siempre pausado, en un conjunto que ya existe. No toca campañas, públicos ni presupuestos.
export async function launchAd(user:AdControlUser,requestId:string,draft:LaunchDraft) {
  const account=await launchAccount(user);
  if(!(await hitRateLimit({bucket:`ad-launch:${user.id}`,limit:30,windowSeconds:3600})).allowed)throw new AdControlError('too_many');
  const target=await readAdset(user.id,draft.adsetId);
  if(target.accountId!==account.id)throw new AdControlError('unknown_adset');
  if(!target.accepts)throw new AdControlError('adset_not_supported');
  const identity=await fetchIdentity(user.id,account.id,draft.adsetId);
  if(!identity)throw new AdControlError('no_page');
  if(draft.format==='video'){
    const status=await videoStatus(user.id,draft.videoId);
    if(status!=='ready')throw new AdControlError(status==='error'?'video_failed':'video_processing');
  }
  const reserved=await reserveLaunch({userId:user.id,requestId,actor:user.name||'Rentia',accountId:account.id,adsetId:draft.adsetId,name:draft.name,format:draft.format});
  if(reserved.state==='unsure')throw new AdControlError('not_confirmed');
  let adId=reserved.state==='created'?reserved.adId:'';
  if(!adId){
    let creativeId:string;
    try {
      const imageHash=draft.format==='video'?await videoCover(user.id,account.id,draft.videoId):draft.imageHash;
      // Si el link ya trae su propio seguimiento, no se le suma otro.
      const urlTags=/[?&]utm_/i.test(draft.link)?'':metaUrlTags();
      creativeId=await createCreative(user.id,account.id,{...draft,imageHash,urlTags,identity});
    } catch(error) { await closeLaunch(user.id,requestId,null);throw error; }
    try { adId=await createPausedAd(user.id,account.id,{name:draft.name,adsetId:draft.adsetId,creativeId}); }
    catch(error) {
      // Sin respuesta clara (se cortó, o Meta falló de su lado) no se sabe si lo creó: no se deja repetir a ciegas.
      if(!(error instanceof MetaApiError)||[0,1,2].includes(error.code)){metaRefusal(error,'create',ROUTE);throw new AdControlError('not_confirmed');}
      await closeLaunch(user.id,requestId,null);throw error;
    }
    if(!adId)throw new AdControlError('not_confirmed');
    await closeLaunch(user.id,requestId,adId);
  }
  const saved=await readAd(user.id,adId).catch(()=>null);
  return {adId,accountId:account.id,paused:saved?saved.status==='PAUSED':null,tracked:/[?&]utm_/i.test(draft.link)||(saved?Boolean(saved.urlTags):null)};
}

// Pasa cualquier rechazo de Meta a un motivo entendible, y lo deja en los registros.
export async function launchStep<T>(step:string,run:()=>Promise<T>) {
  try { return await run(); }
  catch(error) {
    if(error instanceof HttpError)throw error;
    const known=error instanceof AdControlError?error:metaRefusal(error,step,ROUTE);
    throw new HttpError(known.message==='too_many'?429:409,known.message,known.detail?{meta:known.detail}:undefined);
  }
}
