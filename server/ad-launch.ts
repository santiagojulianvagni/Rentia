import { getAccount, getIntegrationCredentials, getSelectedMetaAdAccount } from '../db/database';
import { ownAdsets } from '../db/ad-campaigns';
import { closeLaunch, reserveLaunch } from '../db/ad-launches';
import { sameMoment, startProblem, type LaunchStart } from '../lib/ad-campaign';
import { adLaunchState, stopsLaunch, type LaunchAccount, type LaunchDraft, type LaunchIdentity, type LaunchOptions, type LaunchResult, type LaunchTarget } from '../lib/ad-launch';
import type { LinkState } from '../lib/ad-launch-checks';
import type { AdWatch } from '../lib/launched-ads';
import { MetaApiError } from '../lib/meta';
import { createAd, createCreative, fetchAccountStatus, fetchIdentity, fetchLaunchAdsets, fetchPageName, readAds, readAdsets, readWinners, setAdStatus, type Identity } from '../lib/meta-launch';
import { hitRateLimit } from '../lib/rate-limit';
import { metaUrlTags } from '../lib/utm';
import { AdControlError, adControlAllowed, metaRefusal, type AdControlUser } from './ad-control';
import { HttpError } from './http/route';
import { launchedAds } from './launched-ads';
import { checkLink } from './link-check';

const ROUTE='ads/launch';

// Cuenta publicitaria elegida, solo si la persona puede crear anuncios y dio los permisos.
export async function launchAccount(user:AdControlUser):Promise<LaunchAccount> {
  const integration=await getIntegrationCredentials(user.id,'meta');
  if(adLaunchState(adControlAllowed(user),integration?.scopes)!=='ready')throw new AdControlError('meta_permission');
  const [account,store]=await Promise.all([getSelectedMetaAdAccount(user.id),getAccount(user.id)]);
  if(!account)throw new AdControlError('unknown_adset');
  const currency=account.currency||'ARS';
  return {id:account.external_account_id,name:account.name||account.external_account_id,currency,sameCurrency:currency===(store?.currency||'ARS')};
}

// Google Drive se elige en el navegador, con el permiso de la persona solo para los archivos que marca: Rentia no
// guarda nada. Estos tres datos son públicos. Sin configurar, el botón no aparece.
export function drivePicker(env:Record<string,string|undefined>=process.env) {
  const clientId=env.GOOGLE_PICKER_CLIENT_ID,apiKey=env.GOOGLE_PICKER_API_KEY,appId=env.GOOGLE_PICKER_APP_ID;
  return clientId&&apiKey&&appId?{clientId,apiKey,appId}:null;
}

export async function getLaunchOptions(user:AdControlUser):Promise<LaunchOptions> {
  const empty={account:null,adsets:[],hidden:0,launches:[],drive:null};
  if(!adControlAllowed(user))return {state:'off',...empty};
  const state=adLaunchState(true,(await getIntegrationCredentials(user.id,'meta'))?.scopes);
  if(state!=='ready')return {state,...empty};
  const account=await launchAccount(user);
  const [found,launches]=await Promise.all([fetchLaunchAdsets(user.id,account.id),launchedAds(user.id,account.id)]);
  return {state,account,...found,launches,drive:drivePicker()};
}

// Sin conjunto (campaña nueva), la página es la que usan los demás anuncios de la cuenta.
export async function getLaunchIdentity(user:AdControlUser,adsetId:string):Promise<LaunchIdentity> {
  const account=await launchAccount(user),target=adsetId?(await readAdsets(user.id,[adsetId])).get(adsetId):null;
  if(adsetId&&target?.accountId!==account.id)throw new AdControlError('unknown_adset');
  const identity=target?.identity||await fetchIdentity(user.id,account.id);
  if(!identity)throw new AdControlError('no_page');
  return {pageName:await fetchPageName(user.id,identity.pageId).catch(()=>''),instagram:Boolean(identity.instagramId)};
}

// Lo que solo se puede saber preguntando: si la cuenta está al día y si el link abre.
// Al volver a lanzar un ganador no hay link nuevo que revisar.
export async function checkLaunch(user:AdControlUser,link:string):Promise<{account:number|null;link:LinkState}> {
  const account=await launchAccount(user);
  if(!(await hitRateLimit({bucket:`ad-check:${user.id}`,limit:120,windowSeconds:3600})).allowed)throw new AdControlError('too_many');
  const [status,opened]=await Promise.all([fetchAccountStatus(user.id,account.id).catch(()=>null),link?checkLink(link):'unknown' as const]);
  return {account:status,link:opened};
}

// Código 100: Meta entendió el pedido y no le gustó un dato. Seguro que no creó nada.
const rejectsData=(error:unknown)=>error instanceof MetaApiError&&error.code===100;

// Crea un anuncio en cada conjunto elegido (que ya existen). No toca campañas, públicos ni presupuestos.
// Nace pausado. Hay dos excepciones, y en ninguna gasta en el momento: adentro de una campaña nueva de Rentia que sigue
// pausada (o que todavía no empezó) queda prendido, para que alcance con activar la campaña; y si la persona eligió un día, se prende recién
// después de leer en Meta que ese día quedó guardado. Si Meta no lo acepta, queda pausado y se avisa.
// Si Meta no acepta la versión vertical o apagar sus retoques, se prueba sin eso y se avisa.
// Un ganador se vuelve a lanzar con su mismo creativo: mismas fotos, mismo texto y mismo link.
export async function launchAd(user:AdControlUser,targets:LaunchTarget[],draft:LaunchDraft,start:LaunchStart={mode:'paused'},numbers:AdWatch|null=null):Promise<{accountId:string;results:LaunchResult[]}> {
  const account=await launchAccount(user),main=draft.main,startAt=start.mode==='date'?start.at:'',watch=account.sameCurrency?numbers:null;
  if(startAt&&startProblem(startAt,Date.now(),5*60_000))throw new AdControlError('bad_start');
  if(!main&&!draft.winner&&draft.format!=='carousel')throw new AdControlError('unknown_adset');
  if(!(await hitRateLimit({bucket:`ad-launch:${user.id}`,limit:120,windowSeconds:3600})).allowed)throw new AdControlError('too_many');
  const winner=draft.winner?(await readWinners(user.id,[draft.winner]).catch(error=>{if(rejectsData(error))throw new AdControlError('unknown_winner');throw error;})).get(draft.winner):null;
  if(draft.winner&&(winner?.accountId!==account.id||!winner.creativeId))throw new AdControlError('unknown_winner');
  const ids=targets.map(target=>target.adsetId),adsets=await readAdsets(user.id,ids),own=start.mode==='campaign'?await ownAdsets(user.id,ids):new Set<string>();
  let fallback:Identity|null|undefined;
  // Si el link ya trae su propio seguimiento, no se le suma otro.
  const ownTracking=/[?&]utm_/i.test(draft.link),urlTags=ownTracking?'':metaUrlTags();
  const ways=winner?[[true,true]]:[[true,true],[true,false],[false,true],[false,false]].filter(([vertical,untouched])=>(!vertical||draft.vertical)&&(!untouched||draft.untouched));
  // Falta para que empiece ese conjunto: lo que se ponga adentro todavía no gasta.
  const later=(startTime:string)=>Date.parse(startTime)>Date.now()+5*60_000;
  let way=0;
  const creatives=new Map<string,string>(),results:LaunchResult[]=[];
  const refused=(error:unknown,step:string)=>error instanceof AdControlError?error:metaRefusal(error,step,ROUTE);

  async function create(target:LaunchTarget):Promise<string> {
    const adset=adsets.get(target.adsetId);
    if(adset?.accountId!==account.id)throw new AdControlError('unknown_adset');
    if(!adset.accepts)throw new AdControlError('adset_not_supported');
    if(!winner&&!adset.identity&&fallback===undefined)fallback=await fetchIdentity(user.id,account.id);
    const identity=adset.identity||fallback||{pageId:'',instagramId:''};
    if(!winner&&!identity.pageId)throw new AdControlError('no_page');
    const reserved=await reserveLaunch({userId:user.id,requestId:target.requestId,actor:user.name||'Rentia',accountId:account.id,adsetId:target.adsetId,name:draft.name,format:draft.format,watch});
    if(reserved.state==='unsure')throw new AdControlError('not_confirmed');
    if(reserved.state==='created')return reserved.adId;
    const firstWay=way,active=own.has(target.adsetId)&&(adset.campaignPaused||later(adset.startTime));let first:unknown,dated=Boolean(startAt);
    for(;;){
      const [vertical,untouched]=ways[way],key=`${identity.pageId}:${identity.instagramId}:${way}`;
      let creating=false;
      try {
        let creativeId=winner?.creativeId||creatives.get(key);
        if(!creativeId){
          creativeId=await createCreative(user.id,account.id,{...draft,main,vertical:vertical?draft.vertical:null,untouched,urlTags,identity});
          creatives.set(key,creativeId);
        }
        creating=true;
        const adId=await createAd(user.id,account.id,{name:draft.name,adsetId:target.adsetId,creativeId,active,startAt:dated?startAt:''});
        if(!adId)throw new AdControlError('not_confirmed');
        await closeLaunch(user.id,target.requestId,adId);
        return adId;
      } catch(error) {
        first??=error;
        // Sin respuesta clara (se cortó, o Meta falló de su lado) no se sabe si lo creó: no se deja repetir a ciegas.
        if(creating&&(!(error instanceof MetaApiError)||[0,1,2].includes(error.code))){if(!(error instanceof AdControlError))metaRefusal(error,'create',ROUTE);throw new AdControlError('not_confirmed');}
        // Hay campañas que no aceptan anuncios con fecha: se crea pausado, sin fecha.
        if(creating&&dated&&rejectsData(error)){metaRefusal(error,'undated',ROUTE);dated=false;first=undefined;continue;}
        if(rejectsData(error)&&way+1<ways.length){metaRefusal(error,'retry',ROUTE);way++;dated=Boolean(startAt);continue;}
        // Si no era por eso, el motivo que vale es el primero.
        way=firstWay;await closeLaunch(user.id,target.requestId,null);throw first;
      }
    }
  }

  let stopped:AdControlError|null=null;
  for(const target of targets){
    let adId='',failure:AdControlError|null=stopped;
    if(!stopped)try { adId=await create(target); } catch(error) { failure=refused(error,'create');if(stopsLaunch(failure.message))stopped=failure; }
    results.push({adsetId:target.adsetId,adId,error:failure?.message||'',meta:failure?.detail||null,state:'',tracked:null,vertical:!draft.vertical||ways[way][0],untouched:!draft.untouched||ways[way][1]});
  }
  const made=results.filter(result=>result.adId);
  const reread=()=>readAds(user.id,made.map(result=>result.adId),Boolean(startAt)).catch(()=>null);
  let saved=made.length?await reread():null;
  if(startAt&&saved){
    const ready=made.filter(result=>{const ad=saved!.get(result.adId);return ad?.status==='PAUSED'&&sameMoment(ad.startAt,startAt);});
    for(const result of ready)await setAdStatus(user.id,result.adId,'ACTIVE').catch(error=>{metaRefusal(error,'schedule',ROUTE);});
    if(ready.length)saved=await reread();
  }
  for(const result of made){
    const ad=saved?.get(result.adId);
    if(ad){result.state=ad.status==='PAUSED'?'paused':ad.status!=='ACTIVE'?'':ad.campaignPaused?'waiting':Date.parse(ad.startAt)>Date.now()||own.has(result.adsetId)&&later(adsets.get(result.adsetId)?.startTime||'')?'scheduled':'live';result.tracked=winner?winner.tracked:ownTracking||Boolean(ad.urlTags);}
  }
  return {accountId:account.id,results};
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
