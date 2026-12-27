import { findCampaign, reserveCampaign, saveCampaignStep, showNewCampaign } from '../db/ad-campaigns';
import { sameMoment, startProblem, type CampaignOptions, type NewCampaign } from '../lib/ad-campaign';
import { MetaApiError } from '../lib/meta';
import { adsetBody, campaignBody, createAdset, createCampaign, fetchMinimumBudget, fetchPixels, readAdsets } from '../lib/meta-launch';
import { hitRateLimit } from '../lib/rate-limit';
import { AdControlError, changeCampaign, metaRefusal, type AdControlUser } from './ad-control';
import { launchAccount } from './ad-launch';

const ROUTE='ads/launch';
export async function getCampaignOptions(user:AdControlUser):Promise<CampaignOptions> {
  const account=await launchAccount(user);
  const [pixels,minimum]=await Promise.all([fetchPixels(user.id,account.id),fetchMinimumBudget(user.id,account.id,account.currency).catch(()=>null)]);
  return {pixels,minimum};
}

// Sin respuesta clara (se cortó, o Meta falló de su lado) no se sabe si lo creó.
const unclear=(error:unknown)=>!(error instanceof MetaApiError)||[0,1,2].includes(error.code);

// Crea la campaña pausada con su conjunto. Mientras esté pausada, nada de adentro gasta. Si se cortó después de
// crear la campaña, al repetir el pedido sigue con esa misma.
export async function createNewCampaign(user:AdControlUser,requestId:string,campaign:NewCampaign,startAt:string):Promise<{campaignId:string;adsetId:string}> {
  const account=await launchAccount(user);
  if(!(await hitRateLimit({bucket:`ad-campaign:${user.id}`,limit:20,windowSeconds:3600})).allowed)throw new AdControlError('too_many');
  const {fresh,campaign:known}=await reserveCampaign({userId:user.id,requestId,actor:user.name||'Rentia',accountId:account.id,name:campaign.name.trim(),dailyBudget:campaign.dailyBudget,startAt});
  if(known.external_account_id!==account.id)throw new AdControlError('unknown_campaign');
  if(known.state==='created'&&known.external_campaign_id&&known.external_adset_id)return {campaignId:known.external_campaign_id,adsetId:known.external_adset_id};
  if(!fresh)throw new AdControlError('campaign_unsure');
  if(startAt&&startProblem(startAt,Date.now(),5*60_000)){await saveCampaignStep(user.id,requestId,{state:'failed',campaignId:known.external_campaign_id,adsetId:null});throw new AdControlError('bad_start');}
  let campaignId=known.external_campaign_id||'';
  const step=async(run:()=>Promise<string>)=>{
    try { const id=await run();if(!id)throw new MetaApiError('Meta no devolvió el número');return id; }
    catch(error) {
      const refused=metaRefusal(error,'campaign',ROUTE);
      if(unclear(error))throw new AdControlError('campaign_unsure');
      await saveCampaignStep(user.id,requestId,{state:'failed',campaignId:campaignId||null,adsetId:null});throw refused;
    }
  };
  if(!campaignId){
    campaignId=await step(()=>createCampaign(user.id,account.id,campaignBody(campaign,account.currency)));
    await saveCampaignStep(user.id,requestId,{state:'creating',campaignId,adsetId:null});
  }
  const adsetId=await step(()=>createAdset(user.id,account.id,adsetBody(campaign,campaignId,startAt)));
  await saveCampaignStep(user.id,requestId,{state:'created',campaignId,adsetId});
  await showNewCampaign({userId:user.id,accountId:account.id,campaignId,name:campaign.name.trim(),dailyBudget:campaign.dailyBudget,startAt});
  return {campaignId,adsetId};
}

// Deja prendida una campaña programada, cuando ya están sus anuncios. Antes se vuelve a leer en Meta que el
// conjunto tenga guardado el día elegido: si no, empezaría a gastar en el momento.
export async function scheduleNewCampaign(user:AdControlUser,requestId:string) {
  const account=await launchAccount(user),own=await findCampaign(user.id,requestId);
  if(own?.state!=='created'||!own.external_campaign_id||!own.external_adset_id||own.external_account_id!==account.id)throw new AdControlError('unknown_campaign');
  const adset=(await readAdsets(user.id,[own.external_adset_id])).get(own.external_adset_id);
  if(!own.start_at||!adset?.startTime||!sameMoment(adset.startTime,own.start_at)||Date.parse(own.start_at)<Date.now())throw new AdControlError('not_scheduled');
  await changeCampaign(user,own.external_campaign_id,'resume');
}
