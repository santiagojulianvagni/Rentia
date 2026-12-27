import { z } from 'zod';
import { countTemplates, deleteDraft, deleteTemplate, readSavedAds, saveAds } from '../db/ad-saved';
import { AGES, COUNTRIES } from '../lib/ad-campaign';
import { LIMITS } from '../lib/ad-launch';
import { MAX_VERSIONS, type SavedDraft, type SavedTemplate } from '../lib/ad-texts';
import type { RentiaUser } from '../lib/session';
import { termsPersonKey } from '../lib/terms-acceptance';
import { AdControlError, adControlAllowed } from './ad-control';

// Borrador y plantillas del lanzador. Lo guardado se vuelve a revisar al leerlo: si no sirve, se ignora.
const MAX_TEMPLATES=30;
const id=z.string().regex(/^\d{1,30}$/),code=z.string().regex(/^[a-zA-Z0-9]{0,64}$/);
const age=z.number().refine(value=>AGES.includes(value));
export const CampaignBody=z.object({name:z.string().max(100),dailyBudget:z.number().min(0).max(100_000_000),country:z.string().refine(value=>COUNTRIES.some(([code])=>code===value)),pixelId:z.string().regex(/^\d{0,30}$/),gender:z.enum(['all','women','men']),ageMin:age,ageMax:age});
const template=z.object({
  versions:z.array(z.object({label:z.string().max(40),message:z.string().max(LIMITS.message)})).max(MAX_VERSIONS),
  title:z.string().max(LIMITS.title),link:z.string().max(LIMITS.link),productKey:z.string().max(120),untouched:z.boolean(),adsets:z.array(id).max(LIMITS.adsets),campaign:CampaignBody.nullable().default(null),
});
const file=z.object({name:z.string().max(300),kind:z.enum(['image','video']),width:z.number().min(0).max(100_000),media:z.object({id:code,cover:code})}),asset=file.nullable();
const card=file.extend({title:z.string().max(LIMITS.title),link:z.string().max(LIMITS.link)});
const draft=template.extend({pieces:z.array(z.object({name:z.string().max(LIMITS.name),feed:asset,vertical:asset,cards:z.array(card).max(LIMITS.cards).default([])})).max(LIMITS.ads*2),winners:z.array(id).max(LIMITS.ads)});
export const SavedBody=z.discriminatedUnion('kind',[
  z.object({kind:z.literal('draft'),data:draft}),
  z.object({kind:z.literal('template'),name:z.string().trim().min(1).max(60),data:template}),
]);

type User=Pick<RentiaUser,'id'|'clerkUserId'|'email'|'role'|'name'>;
const person=(user:User)=>termsPersonKey(user);
function allowed(user:User) { if(!adControlAllowed(user))throw new AdControlError('meta_permission'); }
const parse=<T>(schema:z.ZodType<T>,value:string):T|null=>{try { const result=schema.safeParse(JSON.parse(value));return result.success?result.data:null; } catch { return null; }};

export async function savedAds(user:User):Promise<{draft:SavedDraft|null;templates:SavedTemplate[]}> {
  allowed(user);
  const rows=await readSavedAds(user.id,person(user)),mine=rows.find(row=>row.kind==='draft'),data=mine?parse(draft,mine.data):null;
  return {draft:mine&&data?{at:mine.at,data}:null,templates:rows.flatMap(row=>{const found=row.kind==='template'?parse(template,row.data):null;return found?[{id:row.id,name:row.name,data:found}]:[];})};
}
export async function saveAdWork(user:User,body:z.infer<typeof SavedBody>) {
  allowed(user);
  if(body.kind==='draft'){await saveAds({userId:user.id,kind:'draft',personKey:person(user),name:''},JSON.stringify(body.data));return {id:0};}
  if(await countTemplates(user.id,body.name)>=MAX_TEMPLATES)throw new AdControlError('too_many_templates');
  return {id:await saveAds({userId:user.id,kind:'template',personKey:'',name:body.name},JSON.stringify(body.data))};
}
// Sin número, borra el borrador de esa persona; con número, una plantilla de la tienda.
export async function deleteAdWork(user:User,templateId:number|null) {
  allowed(user);
  await (templateId===null?deleteDraft(user.id,person(user)):deleteTemplate(user.id,templateId));
}
