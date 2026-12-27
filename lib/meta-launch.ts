import { actionValue, fetchAll, metaFetch, metaRuntime, metaToken, MetaApiError } from './meta';
import { minorUnits, openAudience, type AdPixel, type NewCampaign } from './ad-campaign';
import { adsetAccepts, type LaunchAdset, type LaunchCard, type LaunchFormat, type LaunchMedia, type LibraryItem } from './ad-launch';

// Pedidos a Meta para crear un anuncio pausado dentro de un conjunto que ya existe.
type UnknownRecord=Record<string,unknown>;
const record=(value:unknown):UnknownRecord=>value&&typeof value==='object'&&!Array.isArray(value)?value as UnknownRecord:{};
const list=(value:unknown):unknown[]=>Array.isArray(value)?value:[];
const text=(value:unknown)=>value===null||value===undefined?'':String(value);
const amount=(value:unknown)=>Number(value)>0?Number(value)/100:null;

const ADSET_FIELDS='id,name,status,account_id,daily_budget,start_time,destination_type,is_dynamic_creative,promoted_object,campaign{id,name,status,daily_budget}';
function adsetInfo(row:UnknownRecord) {
  const campaign=record(row.campaign),promoted=record(row.promoted_object);
  const status=text(row.status).toUpperCase(),campaignStatus=text(campaign.status).toUpperCase();
  return {
    accountId:`act_${text(row.account_id).replace(/^act_/,'')}`,campaignPaused:campaignStatus==='PAUSED',startTime:text(row.start_time),
    accepts:adsetAccepts({status,campaignStatus,dynamic:row.is_dynamic_creative===true,destination:text(row.destination_type),catalog:Boolean(promoted.product_set_id||promoted.product_catalog_id)}),
    adset:{id:text(row.id),name:text(row.name),campaign:text(campaign.name),campaignId:text(campaign.id),active:status==='ACTIVE'&&campaignStatus==='ACTIVE',dailyBudget:amount(row.daily_budget)??amount(campaign.daily_budget)} as LaunchAdset,
  };
}

export async function fetchLaunchAdsets(userId:string,accountId:string) {
  const rows=(await fetchAll(`${accountId}/adsets`,await metaToken(userId),{fields:ADSET_FIELDS,effective_status:JSON.stringify(['ACTIVE','PAUSED','CAMPAIGN_PAUSED','IN_PROCESS','WITH_ISSUES']),limit:'100'},5)).map(adsetInfo);
  const adsets=rows.filter(row=>row.accepts).map(row=>row.adset).sort((a,b)=>Number(b.active)-Number(a.active));
  return {adsets,hidden:rows.length-adsets.length};
}

// Varios conjuntos en un solo pedido, con la página que ya usan sus anuncios (Meta limita cuántos pedidos se le hacen).
const IDENTITY_FIELDS='creative{object_story_spec,effective_object_story_id,instagram_user_id}';
export async function readAdsets(userId:string,ids:string[]) {
  const rows=await metaFetch('',await metaToken(userId),{ids:ids.join(','),fields:`${ADSET_FIELDS},ads.limit(10){${IDENTITY_FIELDS}}`});
  return new Map(ids.filter(id=>rows[id]).map(id=>{const row=record(rows[id]);return [id,{...adsetInfo(row),identity:identityFrom(list(record(row.ads).data).map(record))}] as const;}));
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
export async function fetchIdentity(userId:string,accountId:string) {
  const token=await metaToken(userId),used=identityFrom(await fetchAll(`${accountId}/ads`,token,{fields:IDENTITY_FIELDS,limit:'25'},1));
  if(used)return used;
  // Una cuenta sin anuncios: si la persona tiene una sola página, es esa. Con varias no se adivina.
  const pages=await fetchAll('me/accounts',token,{fields:'id',limit:'5'},1).catch(()=>[]);
  return pages.length===1&&/^\d+$/.test(text(pages[0].id))?{pageId:text(pages[0].id),instagramId:''}:null;
}
// Anuncios que ya existen, para volver a usar su creativo tal cual o aprender de su texto.
export type Winner={accountId:string;creativeId:string;tracked:boolean;text:string};
export async function readWinners(userId:string,ids:string[]) {
  const rows=await metaFetch('',await metaToken(userId),{ids:ids.join(','),fields:'id,account_id,creative{id,body,url_tags,object_story_spec,asset_feed_spec}'});
  return new Map(ids.filter(id=>rows[id]).map((id):[string,Winner]=>{
    const row=record(rows[id]),creative=record(row.creative),story=record(creative.object_story_spec),feed=record(creative.asset_feed_spec);
    const body=text(creative.body)||text(record(story.link_data).message)||text(record(story.video_data).message)||text(record(list(feed.bodies)[0]).text);
    return [id,{accountId:`act_${text(row.account_id).replace(/^act_/,'')}`,creativeId:text(creative.id),tracked:Boolean(text(creative.url_tags))||/utm_source=/.test(JSON.stringify([story,feed])),text:body}];
  }));
}
export async function fetchAccountStatus(userId:string,accountId:string) {
  return Number((await metaFetch(accountId,await metaToken(userId),{fields:'account_status'})).account_status)||null;
}
export async function fetchPageName(userId:string,pageId:string) {
  return text((await metaFetch(pageId,await metaToken(userId),{fields:'name'})).name);
}

const size=(row:UnknownRecord|undefined)=>({width:Number(row?.width)||0,height:Number(row?.height)||0});
export async function fetchLibrary(userId:string,accountId:string):Promise<LibraryItem[]> {
  const token=await metaToken(userId);
  const [videos,images]=await Promise.all([
    fetchAll(`${accountId}/advideos`,token,{fields:'id,title,picture,status,format',limit:'60'},1),
    fetchAll(`${accountId}/adimages`,token,{fields:'hash,name,url_128,status,width,height',limit:'60'},1),
  ]);
  return [
    ...videos.filter(row=>text(record(row.status).video_status)==='ready').map((row):LibraryItem=>({kind:'video',id:text(row.id),name:text(row.title)||'Video sin nombre',picture:text(row.picture),...size(list(row.format).map(record).at(-1))})),
    ...images.filter(row=>text(row.status)!=='DELETED').map((row):LibraryItem=>({kind:'image',id:text(row.hash),name:text(row.name)||'Foto sin nombre',picture:text(row.url_128),...size(row)})),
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

// Si Meta ya terminó de preparar el video y, en ese caso, su portada: la que eligió Meta, guardada como imagen
// de la cuenta (Meta no acepta el link directo).
export async function videoCover(userId:string,accountId:string,videoId:string):Promise<{status:'ready'|'processing'|'error';cover:string}> {
  const row=await metaFetch(videoId,await metaToken(userId),{fields:'status,thumbnails{uri,is_preferred}'});
  const status=text(record(row.status).video_status);
  if(status!=='ready')return {status:status==='error'||status==='expired'?'error':'processing',cover:''};
  const covers=list(record(row.thumbnails).data).map(record),cover=text((covers.find(item=>item.is_preferred)||covers[0])?.uri);
  if(!/^https:\/\/[a-z0-9.-]+\.(fbcdn\.net|facebook\.com)\//i.test(cover))throw new MetaApiError('Meta no devolvió la portada del video');
  const response=await fetch(cover,{redirect:'error'});
  if(!response.ok)throw new MetaApiError('No se pudo leer la portada del video');
  return {status:'ready',cover:await uploadAdImage(userId,accountId,new Uint8Array(await response.arrayBuffer()))};
}

export type CreativeInput={name:string;format:LaunchFormat;cards:LaunchCard[];main:LaunchMedia|null;vertical:LaunchMedia|null;untouched:boolean;message:string;title:string;link:string;urlTags:string;identity:Identity};
// Retoques automáticos de Meta que se pueden apagar uno por uno (música, textos encima, fondos, traducciones…).
const RETOUCHES=['add_text_overlay','description_automation','generate_cta','image_animation','image_background_gen','image_templates','image_touchups','inline_comment','media_type_automation','multi_photo_to_video','music_generation','product_extensions','replace_media_text','reveal_details_over_time','show_summary','site_extensions','text_optimizations','text_translation','translate_voiceover','video_to_image'];
// Dónde va la versión vertical. En todo lo demás sale la del inicio (la regla sin lugares).
const VERTICAL_PLACES={publisher_platforms:['facebook','instagram'],facebook_positions:['story','facebook_reels'],instagram_positions:['story','reels']};
export function creativeBody(input:CreativeInput):Record<string,string> {
  const video=input.format==='video',action={type:'SHOP_NOW',value:{link:input.link}};
  const story:UnknownRecord={page_id:input.identity.pageId,...(input.identity.instagramId?{instagram_user_id:input.identity.instagramId}:{})};
  let feed:UnknownRecord|null=null;
  const main=input.main||{id:'',cover:''};
  if(input.format==='carousel'){
    // Meta muestra primero las que mejor funcionan. Sin la tarjeta final con la página, que no lleva a la tienda.
    story.link_data={link:input.link,message:input.message,multi_share_end_card:false,child_attachments:input.cards.map(card=>{const link=card.link||input.link;return {link,name:card.title||input.title,image_hash:card.image,call_to_action:{type:'SHOP_NOW',value:{link}}};})};
  } else if(input.vertical){
    const asset=(media:LaunchMedia,label:string)=>({...(video?{video_id:media.id,thumbnail_hash:media.cover}:{hash:media.id}),adlabels:[{name:label}]});
    const label=video?'video_label':'image_label';
    feed={
      ad_formats:[video?'SINGLE_VIDEO':'SINGLE_IMAGE'],optimization_type:'PLACEMENT',
      [video?'videos':'images']:[asset(main,'inicio'),asset(input.vertical,'vertical')],
      bodies:[{text:input.message}],titles:[{text:input.title}],link_urls:[{website_url:input.link}],call_to_action_types:['SHOP_NOW'],
      asset_customization_rules:[{customization_spec:VERTICAL_PLACES,[label]:{name:'vertical'}},{customization_spec:{},[label]:{name:'inicio'}}],
    };
  } else if(video)story.video_data={video_id:main.id,image_hash:main.cover,message:input.message,title:input.title,call_to_action:action};
  else story.link_data={link:input.link,message:input.message,name:input.title,image_hash:main.id,call_to_action:action};
  return {
    name:input.name,object_story_spec:JSON.stringify(story),
    ...(feed?{asset_feed_spec:JSON.stringify(feed)}:{}),
    ...(input.untouched?{degrees_of_freedom_spec:JSON.stringify({creative_features_spec:Object.fromEntries(RETOUCHES.map(key=>[key,{enroll_status:'OPT_OUT'}]))})}:{}),
    ...(input.urlTags?{url_tags:input.urlTags}:{}),
  };
}
export async function createCreative(userId:string,accountId:string,input:CreativeInput) {
  const id=text((await metaFetch(`${accountId}/adcreatives`,await metaToken(userId),{},creativeBody(input))).id);
  if(!id)throw new MetaApiError('Meta no devolvió el creativo');
  return id;
}
// El anuncio nace pausado, salvo adentro de una campaña recién creada y pausada (active). startAt: cuándo empieza.
export async function createAd(userId:string,accountId:string,input:{name:string;adsetId:string;creativeId:string;active:boolean;startAt:string}) {
  return text((await metaFetch(`${accountId}/ads`,await metaToken(userId),{}, {name:input.name,adset_id:input.adsetId,creative:JSON.stringify({creative_id:input.creativeId}),status:input.active?'ACTIVE':'PAUSED',...(input.startAt?{ad_schedule_start_time:input.startAt}:{})})).id);
}
export async function setAdStatus(userId:string,adId:string,status:'ACTIVE'|'PAUSED') {
  await metaFetch(adId,await metaToken(userId),{}, {status});
}
// No alcanza con que Meta diga "ok": se vuelve a leer cómo quedó cada uno, y si guardó el seguimiento del link.
export async function readAds(userId:string,ids:string[],schedule=false) {
  const rows=await metaFetch('',await metaToken(userId),{ids:ids.join(','),fields:`id,status,campaign{status},creative{url_tags}${schedule?',ad_schedule_start_time':''}`});
  return new Map(ids.filter(id=>rows[id]).map(id=>{const row=record(rows[id]);return [id,{status:text(row.status).toUpperCase(),campaignPaused:text(record(row.campaign).status).toUpperCase()==='PAUSED',startAt:text(row.ad_schedule_start_time),urlTags:text(record(row.creative).url_tags)}] as const;}));
}
export async function readAd(userId:string,adId:string) {
  const row=await metaFetch(adId,await metaToken(userId),{fields:'id,name,status,effective_status,account_id,campaign_id'});
  return {name:text(row.name),status:text(row.status).toUpperCase(),effectiveStatus:text(row.effective_status).toUpperCase(),campaignId:text(row.campaign_id),accountId:`act_${text(row.account_id).replace(/^act_/,'')}`};
}

// Qué píxeles tiene la cuenta (el que registró algo hace menos, primero) y cuánto es lo mínimo que se puede gastar por día.
export async function fetchPixels(userId:string,accountId:string):Promise<AdPixel[]> {
  const rows=await fetchAll(`${accountId}/adspixels`,await metaToken(userId),{fields:'id,name,last_fired_time,is_unavailable',limit:'50'},1);
  return rows.filter(row=>row.is_unavailable!==true&&text(row.id)).map((row):AdPixel=>({id:text(row.id),name:text(row.name)||'Píxel sin nombre',lastFired:text(row.last_fired_time)||null}))
    .sort((a,b)=>(Date.parse(b.lastFired||'')||0)-(Date.parse(a.lastFired||'')||0));
}
export async function fetchMinimumBudget(userId:string,accountId:string,currency:string) {
  return Number((await metaFetch(accountId,await metaToken(userId),{fields:'min_daily_budget'})).min_daily_budget)/minorUnits(currency)||null;
}

// Campaña de ventas, siempre pausada: mientras esté así, nada de lo que tiene adentro gasta.
export function campaignBody(campaign:NewCampaign,currency:string):Record<string,string> {
  return {name:campaign.name.trim(),objective:'OUTCOME_SALES',status:'PAUSED',special_ad_categories:'[]',bid_strategy:'LOWEST_COST_WITHOUT_CAP',daily_budget:String(Math.round(campaign.dailyBudget*minorUnits(currency)))};
}
// Un solo conjunto, en todos los lugares de Meta. Si la persona eligió edad o sexo, se respetan; si no, busca Meta.
export function adsetBody(campaign:NewCampaign,campaignId:string,startAt:string):Record<string,string> {
  const open=openAudience(campaign);
  const targeting={geo_locations:{countries:[campaign.country]},...(open?{}:{age_min:campaign.ageMin,age_max:campaign.ageMax,...(campaign.gender==='all'?{}:{genders:[campaign.gender==='men'?1:2]})}),targeting_automation:{advantage_audience:open?1:0}};
  return {name:open?'Público abierto':'Público elegido',campaign_id:campaignId,status:'ACTIVE',billing_event:'IMPRESSIONS',optimization_goal:'OFFSITE_CONVERSIONS',promoted_object:JSON.stringify({pixel_id:campaign.pixelId,custom_event_type:'PURCHASE'}),targeting:JSON.stringify(targeting),...(startAt?{start_time:startAt}:{})};
}
export async function createCampaign(userId:string,accountId:string,body:Record<string,string>) {
  return text((await metaFetch(`${accountId}/campaigns`,await metaToken(userId),{},body)).id);
}
export async function createAdset(userId:string,accountId:string,body:Record<string,string>) {
  return text((await metaFetch(`${accountId}/adsets`,await metaToken(userId),{},body)).id);
}

// Cuánto gastó y vendió cada anuncio desde que se creó, y cómo está hoy. Los borrados no vuelven.
export type AdNumbers={status:string;spend:number;purchases:number;value:number};
export async function readAdNumbers(userId:string,accountId:string,ids:string[]) {
  const token=await metaToken(userId),numbers=new Map<string,AdNumbers>();
  for(let index=0;index<ids.length;index+=50){
    const rows=await fetchAll(`${accountId}/ads`,token,{fields:'id,effective_status,insights.date_preset(maximum){spend,actions,action_values}',filtering:JSON.stringify([{field:'ad.id',operator:'IN',value:ids.slice(index,index+50)}]),limit:'50'},2);
    for(const row of rows){
      const insight=record(list(record(row.insights).data)[0]);
      numbers.set(text(row.id),{status:text(row.effective_status).toUpperCase(),spend:Number(insight.spend)||0,purchases:actionValue(insight.actions),value:actionValue(insight.action_values)});
    }
  }
  return numbers;
}
