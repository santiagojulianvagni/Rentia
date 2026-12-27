import { z } from 'zod';
import { campaignProblems, startProblem } from '../../../../../lib/ad-campaign';
import { createNewCampaign, getCampaignOptions, scheduleNewCampaign } from '../../../../../server/ad-campaign';
import { launchStep } from '../../../../../server/ad-launch';
import { CampaignBody } from '../../../../../server/ad-saved';
import { HttpError, route } from '../../../../../server/http/route';

export const maxDuration=60;
// Píxeles y gasto mínimo, para armar una campaña nueva.
export const GET=route({access:'manager'},async({user})=>launchStep('campaign-options',()=>getCampaignOptions(user)));

// Crea la campaña pausada. startAt vacío: la activa la persona cuando quiera.
const body=z.object({requestId:z.uuid(),campaign:CampaignBody,startAt:z.union([z.literal(''),z.iso.datetime()])});
export const POST=route({access:'manager',origin:'configured',body,invalidBody:'invalid_ad'},async({user,body:{requestId,campaign,startAt}})=>{
  if(campaignProblems(campaign).length)throw new HttpError(400,'invalid_ad');
  if(startAt&&startProblem(startAt,Date.now(),5*60_000))throw new HttpError(400,'bad_start');
  return launchStep('campaign',()=>createNewCampaign(user,requestId,campaign,startAt));
});

// Deja prendida una campaña con día elegido, cuando ya están creados sus anuncios.
export const PUT=route({access:'manager',origin:'configured',body:z.object({requestId:z.uuid()}),invalidBody:'invalid_ad'},async({user,body:{requestId}})=>{
  await launchStep('campaign-start',()=>scheduleNewCampaign(user,requestId));
  return {ok:true};
});
