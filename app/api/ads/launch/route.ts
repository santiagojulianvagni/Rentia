import { z } from 'zod';
import { draftProblems, LIMITS } from '../../../../lib/ad-launch';
import { getLaunchIdentity, getLaunchOptions, launchAd, launchStep } from '../../../../server/ad-launch';
import { HttpError, route } from '../../../../server/http/route';

export const maxDuration=60;
const id=z.string().regex(/^\d{1,30}$/);

// Conjuntos donde se puede sumar un anuncio; con ?adset=, con qué página se publica en ese conjunto (vacío: en una campaña nueva).
export const GET=route({access:'manager'},async({user,url})=>{
  const adset=url.searchParams.get('adset');
  if(adset===null)return launchStep('options',()=>getLaunchOptions(user));
  if(adset&&!id.safeParse(adset).success)throw new HttpError(400,'invalid_ad');
  return launchStep('identity',()=>getLaunchIdentity(user,adset));
});

const media=z.object({id:z.string().regex(/^[a-zA-Z0-9]{1,64}$/),cover:z.string().regex(/^[a-zA-Z0-9]{0,64}$/)});
const body=z.object({
  targets:z.array(z.object({requestId:z.uuid(),adsetId:id})).min(1).max(LIMITS.adsets).refine(rows=>new Set(rows.map(row=>row.adsetId)).size===rows.length),
  start:z.discriminatedUnion('mode',[z.object({mode:z.literal('paused')}),z.object({mode:z.literal('campaign')}),z.object({mode:z.literal('date'),at:z.iso.datetime()})]).default({mode:'paused'}),
  watch:z.object({margin:z.number().positive().max(1),perSale:z.number().positive()}).nullable().default(null),
  winner:z.union([z.literal(''),id]),format:z.enum(['image','video','carousel']),
  cards:z.array(z.object({image:z.string().regex(/^[a-zA-Z0-9]{1,64}$/),title:z.string().trim().max(LIMITS.title),link:z.string().trim().max(LIMITS.link)})).max(LIMITS.cards).default([]),
 main:media.nullable(),vertical:media.nullable(),untouched:z.boolean(),
  name:z.string().trim().max(LIMITS.name),message:z.string().trim().max(LIMITS.message),title:z.string().trim().max(LIMITS.title),link:z.string().trim().max(LIMITS.link),
});
// Crea un anuncio en cada conjunto elegido (pausado, o con el día que eligió la persona), cuando la persona toca «Crear anuncios».
export const POST=route({access:'manager',origin:'configured',body,invalidBody:'invalid_ad'},async({user,body:{targets,start,watch,...draft}})=>{
  const problems=draftProblems(draft);
  if(problems.length)throw new HttpError(400,'invalid_ad',{problems});
  return launchStep('create',()=>launchAd(user,targets,draft,start,watch));
});
