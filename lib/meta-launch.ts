import { fetchAll, metaFetch, metaRuntime, metaToken, MetaApiError } from './meta';
import { adsetAccepts, type AdFormat, type LaunchAdset, type LibraryItem } from './ad-launch';

// Pedidos a Meta para crear un anuncio pausado dentro de un conjunto que ya existe.
type UnknownRecord=Record<string,unknown>;
const record=(value:unknown):UnknownRecord=>value&&typeof value==='object'&&!Array.isArray(value)?value as UnknownRecord:{};
const list=(value:unknown):unknown[]=>Array.isArray(value)?value:[];
const text=(value:unknown)=>value===null||value===undefined?'':String(value);
const amount=(value:unknown)=>Number(value)>0?Number(value)/100:null;

const ADSET_FIELDS='id,name,status,account_id,daily_budget,destination_type,is_dynamic_creative,promoted_object,campaign{name,status,daily_budget}';
function adsetInfo(row:UnknownRecord) {
  const campaign=record(row.campaign),promoted=record(row.promoted_object);
  const status=text(row.status).toUpperCase(),campaignStatus=text(campaign.status).toUpperCase();
  return {
    accountId:`act_${text(row.account_id).replace(/^act_/,'')}`,
    accepts:adsetAccepts({status,campaignStatus,dynamic:row.is_dynamic_creative===true,destination:text(row.destination_type),catalog:Boolean(promoted.product_set_id||promoted.product_catalog_id)}),
    adset:{id:text(row.id),name:text(row.name),campaign:text(campaign.name),active:status==='ACTIVE'&&campaignStatus==='ACTIVE',dailyBudget:amount(row.daily_budget)??amount(campaign.daily_budget)} as LaunchAdset,
  };
}

export async function fetchLaunchAdsets(userId:string,accountId:string) {
  const rows=(await fetchAll(`${accountId}/adsets`,await metaToken(userId),{fields:ADSET_FIELDS,effective_status:JSON.stringify(['ACTIVE','PAUSED','CAMPAIGN_PAUSED','IN_PROCESS','WITH_ISSUES']),limit:'100'},5)).map(adsetInfo);
  const adsets=rows.filter(row=>row.accepts).map(row=>row.adset).sort((a,b)=>Number(b.active)-Number(a.active));
  return {adsets,hidden:rows.length-adsets.length};
}

export async function readAdset(userId:string,adsetId:string) {
  return adsetInfo(await metaFetch(adsetId,await metaToken(userId),{fields:ADSET_FIELDS}));
}

// Con qué página e Instagram se publica: los mismos que ya usan los anuncios de ese conjunto (o de la cuenta).
export type Identity={pageId:string;instagramId:string};
export function identityFrom(rows:UnknownRecord[]):Identity|null {
  for(const row of rows){
    const creative=record(row.creative),story=record(creative.object_story_spec);
    const pageId=text(story.page_id)||text(creative.effective_object_story_id).split('_')[0];
    if(!/^\d+$/.test(pageId))continue;
    return {pageId,instagramId:text(story.instagram_user_id)||text(creative.instagram_user_id)};
  }
  return null;
}
export async function fetchIdentity(userId:string,accountId:string,adsetId:string) {
  const token=await metaToken(userId),fields='creative{object_story_spec,effective_object_story_id,instagram_user_id}';
  const read=async(path:string)=>identityFrom(await fetchAll(`${path}/ads`,token,{fields,limit:'25'},1));
  return await read(adsetId)||await read(accountId);
}
export async function fetchPageName(userId:string,pageId:string) {
  return text((await metaFetch(pageId,await metaToken(userId),{fields:'name'})).name);
}

export async function fetchLibrary(userId:string,accountId:string):Promise<LibraryItem[]> {
  const token=await metaToken(userId);
  const [videos,images]=await Promise.all([
    fetchAll(`${accountId}/advideos`,token,{fields:'id,title,picture,status',limit:'30'},1),
    fetchAll(`${accountId}/adimages`,token,{fields:'hash,name,url_128,status',limit:'30'},1),
  ]);
  return [
    ...videos.filter(row=>text(record(row.status).video_status)==='ready').map((row):LibraryItem=>({kind:'video',id:text(row.id),name:text(row.title)||'Video sin nombre',picture:text(row.picture)})),
    ...images.filter(row=>text(row.status)!=='DELETED').map((row):LibraryItem=>({kind:'image',id:text(row.hash),name:text(row.name)||'Foto sin nombre',picture:text(row.url_128)})),
  ].filter(item=>item.id);
}

export async function uploadAdImage(userId:string,accountId:string,bytes:Uint8Array) {
  const result=await metaFetch(`${accountId}/adimages`,await metaToken(userId),{}, {bytes:Buffer.from(bytes).toString('base64')});
  const hash=text(record(Object.values(record(result.images))[0]).hash);
  if(!hash)throw new MetaApiError('Meta no devolvió la imagen');
  return hash;
}

// Video por partes. Meta contesta desde qué byte sigue: así, si toma menos de lo que se le mandó, no se pierde nada.
const videoUrl=(accountId:string)=>`https://graph-video.facebook.com/${metaRuntime().version}/${accountId}/advideos`;
const offsets=(row:UnknownRecord)=>({start:Number(row.start_offset),end:Number(row.end_offset)});
export async function startVideo(userId:string,accountId:string,size:number) {
  const row=await metaFetch(videoUrl(accountId),await metaToken(userId),{}, {upload_phase:'start',file_size:String(size)});
  return {session:text(row.upload_session_id),videoId:text(row.video_id),...offsets(row)};
}
export async function sendVideoChunk(userId:string,accountId:string,session:string,start:number,bytes:Uint8Array<ArrayBuffer>) {
  const form=new FormData();
  form.set('upload_phase','transfer');form.set('upload_session_id',session);form.set('start_offset',String(start));
  form.set('video_file_chunk',new Blob([bytes]),'parte.mp4');
  return offsets(await metaFetch(videoUrl(accountId),await metaToken(userId),{},form));
}
export async function finishVideo(userId:string,accountId:string,session:string,title:string) {
  await metaFetch(videoUrl(accountId),await metaToken(userId),{}, {upload_phase:'finish',upload_session_id:session,title});
}
export async function videoStatus(userId:string,videoId:string):Promise<'ready'|'processing'|'error'> {
  const status=text(record((await metaFetch(videoId,await metaToken(userId),{fields:'status'})).status).video_status);
  return status==='ready'?'ready':status==='error'||status==='expired'?'error':'processing';
}

// La portada del video: la que eligió Meta, guardada como imagen de la cuenta (Meta no acepta el link directo).
export async function videoCover(userId:string,accountId:string,videoId:string) {
  const row=await metaFetch(videoId,await metaToken(userId),{fields:'thumbnails{uri,is_preferred}'});
  const covers=list(record(row.thumbnails).data).map(record),cover=text((covers.find(item=>item.is_preferred)||covers[0])?.uri);
  if(!/^https:\/\/[a-z0-9.-]+\.(fbcdn\.net|facebook\.com)\//i.test(cover))throw new MetaApiError('Meta no devolvió la portada del video');
  const response=await fetch(cover,{redirect:'error'});
  if(!response.ok)throw new MetaApiError('No se pudo leer la portada del video');
  return uploadAdImage(userId,accountId,new Uint8Array(await response.arrayBuffer()));
}

export type CreativeInput={name:string;format:AdFormat;imageHash:string;videoId:string;message:string;title:string;link:string;urlTags:string;identity:Identity};
export function creativeBody(input:CreativeInput):Record<string,string> {
  const action={type:'SHOP_NOW',value:{link:input.link}};
  const story=input.format==='video'
    ?{video_data:{video_id:input.videoId,image_hash:input.imageHash,message:input.message,title:input.title,call_to_action:action}}
    :{link_data:{link:input.link,message:input.message,name:input.title,image_hash:input.imageHash,call_to_action:action}};
  return {
    name:input.name,
    object_story_spec:JSON.stringify({page_id:input.identity.pageId,...(input.identity.instagramId?{instagram_user_id:input.identity.instagramId}:{}),...story}),
    ...(input.urlTags?{url_tags:input.urlTags}:{}),
  };
}
export async function createCreative(userId:string,accountId:string,input:CreativeInput) {
  const id=text((await metaFetch(`${accountId}/adcreatives`,await metaToken(userId),{},creativeBody(input))).id);
  if(!id)throw new MetaApiError('Meta no devolvió el creativo');
  return id;
}
export async function createPausedAd(userId:string,accountId:string,input:{name:string;adsetId:string;creativeId:string}) {
  return text((await metaFetch(`${accountId}/ads`,await metaToken(userId),{}, {name:input.name,adset_id:input.adsetId,creative:JSON.stringify({creative_id:input.creativeId}),status:'PAUSED'})).id);
}
// No alcanza con que Meta diga "ok": se vuelve a leer cómo quedó, y si guardó el seguimiento del link.
export async function readAd(userId:string,adId:string) {
  const row=await metaFetch(adId,await metaToken(userId),{fields:'id,status,creative{url_tags}'});
  return {status:text(row.status).toUpperCase(),urlTags:text(record(row.creative).url_tags)};
}
