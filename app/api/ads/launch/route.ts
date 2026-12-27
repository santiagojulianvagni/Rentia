import { z } from 'zod';
import { draftProblems, LIMITS } from '../../../../lib/ad-launch';
import { getLaunchIdentity, getLaunchOptions, launchAd, launchStep } from '../../../../server/ad-launch';
import { HttpError, route } from '../../../../server/http/route';

export const maxDuration=60;
const id=z.string().regex(/^\d{1,30}$/);

// Conjuntos donde se puede sumar un anuncio; con ?adset=, con qué página se publica en ese conjunto.
export const GET=route({access:'manager'},async({user,url})=>{
  const adset=url.searchParams.get('adset');
  if(adset===null)return launchStep('options',()=>getLaunchOptions(user));
  if(!id.safeParse(adset).success)throw new HttpError(400,'invalid_ad');
  return launchStep('identity',()=>getLaunchIdentity(user,adset));
});

const body=z.object({
  requestId:z.uuid(),adsetId:id,format:z.enum(['image','video']),imageHash:z.string().regex(/^[a-zA-Z0-9]{0,64}$/),videoId:z.union([id,z.literal('')]),
  name:z.string().trim().max(LIMITS.name),message:z.string().trim().max(LIMITS.message),title:z.string().trim().max(LIMITS.title),link:z.string().trim().max(LIMITS.link),
});
// Crea un anuncio pausado, cuando la persona toca «Crear anuncio pausado».
export const POST=route({access:'manager',origin:'configured',body,invalidBody:'invalid_ad'},async({user,body:{requestId,...draft}})=>{
  const problems=draftProblems(draft);
  if(problems.length)throw new HttpError(400,'invalid_ad',{problems});
  return launchStep('create',async()=>({ok:true,...await launchAd(user,requestId,draft)}));
});
