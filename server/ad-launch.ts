import { getIntegrationCredentials, getSelectedMetaAdAccount } from '../db/database';
import { closeLaunch, listLaunches, reserveLaunch } from '../db/ad-launches';
import { adLaunchState, stopsLaunch, type LaunchDraft, type LaunchIdentity, type LaunchOptions, type LaunchResult, type LaunchTarget } from '../lib/ad-launch';
import type { LinkState } from '../lib/ad-launch-checks';
import { MetaApiError } from '../lib/meta';
import { createCreative, createPausedAd, fetchAccountStatus, fetchIdentity, fetchLaunchAdsets, fetchPageName, readAds, readAdsets, readWinners, type Identity } from '../lib/meta-launch';
import { hitRateLimit } from '../lib/rate-limit';
import { metaUrlTags } from '../lib/utm';
import { AdControlError, adControlAllowed, metaRefusal, type AdControlUser } from './ad-control';
import { HttpError } from './http/route';
import { checkLink } from './link-check';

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
  const account=await launchAccount(user),target=(await readAdsets(user.id,[adsetId])).get(adsetId);
  if(target?.accountId!==account.id)throw new AdControlError('unknown_adset');
  const identity=target.identity||await fetchIdentity(user.id,account.id);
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

// Crea un anuncio, siempre pausado, en cada conjunto elegido (que ya existen). No toca campañas, públicos ni presupuestos.
// Si Meta no acepta la versión vertical o apagar sus retoques, se prueba sin eso y se avisa.
// Un ganador se vuelve a lanzar con su mismo creativo: mismas fotos, mismo texto y mismo link.
export async function launchAd(user:AdControlUser,targets:LaunchTarget[],draft:LaunchDraft):Promise<{accountId:string;results:LaunchResult[]}> {
  const account=await launchAccount(user),main=draft.main;
  if(!main&&!draft.winner)throw new AdControlError('unknown_adset');
  if(!(await hitRateLimit({bucket:`ad-launch:${user.id}`,limit:120,windowSeconds:3600})).allowed)throw new AdControlError('too_many');
  const winner=draft.winner?(await readWinners(user.id,[draft.winner]).catch(error=>{if(rejectsData(error))throw new AdControlError('unknown_winner');throw error;})).get(draft.winner):null;
  if(draft.winner&&(winner?.accountId!==account.id||!winner.creativeId))throw new AdControlError('unknown_winner');
  const adsets=await readAdsets(user.id,targets.map(target=>target.adsetId));
  let fallback:Identity|null|undefined;
  // Si el link ya trae su propio seguimiento, no se le suma otro.
  const ownTracking=/[?&]utm_/i.test(draft.link),urlTags=ownTracking?'':metaUrlTags();
  const ways=winner?[[true,true]]:[[true,true],[true,false],[false,true],[false,false]].filter(([vertical,untouched])=>(!vertical||draft.vertical)&&(!untouched||draft.untouched));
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
    const reserved=await reserveLaunch({userId:user.id,requestId:target.requestId,actor:user.name||'Rentia',accountId:account.id,adsetId:target.adsetId,name:draft.name,format:draft.format});
    if(reserved.state==='unsure')throw new AdControlError('not_confirmed');
    if(reserved.state==='created')return reserved.adId;
    const start=way;let first:unknown;
    for(;;){
      const [vertical,untouched]=ways[way],key=`${identity.pageId}:${identity.instagramId}:${way}`;
      let creating=false;
      try {
        let creativeId=winner?.creativeId||creatives.get(key);
        if(!creativeId){
          creativeId=await createCreative(user.id,account.id,{...draft,main:main!,vertical:vertical?draft.vertical:null,untouched,urlTags,identity});
          creatives.set(key,creativeId);
        }
        creating=true;
        const adId=await createPausedAd(user.id,account.id,{name:draft.name,adsetId:target.adsetId,creativeId});
        if(!adId)throw new AdControlError('not_confirmed');
        await closeLaunch(user.id,target.requestId,adId);
        return adId;
      } catch(error) {
        first??=error;
        // Sin respuesta clara (se cortó, o Meta falló de su lado) no se sabe si lo creó: no se deja repetir a ciegas.
        if(creating&&(!(error instanceof MetaApiError)||[0,1,2].includes(error.code))){if(!(error instanceof AdControlError))metaRefusal(error,'create',ROUTE);throw new AdControlError('not_confirmed');}
        if(rejectsData(error)&&way+1<ways.length){metaRefusal(error,'retry',ROUTE);way++;continue;}
        // Si no era por eso, el motivo que vale es el primero.
        way=start;await closeLaunch(user.id,target.requestId,null);throw first;
      }
    }
  }

  let stopped:AdControlError|null=null;
  for(const target of targets){
    let adId='',failure:AdControlError|null=stopped;
    if(!stopped)try { adId=await create(target); } catch(error) { failure=refused(error,'create');if(stopsLaunch(failure.message))stopped=failure; }
    results.push({adsetId:target.adsetId,adId,error:failure?.message||'',meta:failure?.detail||null,paused:null,tracked:null,vertical:!draft.vertical||ways[way][0],untouched:!draft.untouched||ways[way][1]});
  }
  const made=results.filter(result=>result.adId);
  const saved=made.length?await readAds(user.id,made.map(result=>result.adId)).catch(()=>null):null;
  for(const result of made){
    const ad=saved?.get(result.adId);
    if(ad){result.paused=ad.status==='PAUSED';result.tracked=winner?winner.tracked:ownTracking||Boolean(ad.urlTags);}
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
