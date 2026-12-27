import { database } from './client';
import type { LaunchFormat } from '../lib/ad-launch';
import type { AdWatch } from '../lib/launched-ads';

type Reserve={userId:string;requestId:string;actor:string;accountId:string;adsetId:string;name:string;format:LaunchFormat;watch:AdWatch|null};
// Aparta el pedido antes de hablar con Meta: tocar dos veces el botón no crea dos anuncios. Solo se puede
// repetir si Meta lo había rechazado. Devuelve el anuncio ya creado, 'new' si hay que crearlo o 'unsure'.
export async function reserveLaunch(input:Reserve,now=new Date()):Promise<{state:'new'|'unsure'}|{state:'created';adId:string}> {
  const row=await database().prepare(`INSERT INTO ad_launches (user_id,request_id,at,actor,external_account_id,external_adset_id,ad_name,format,watch,margin,per_sale,state) VALUES (?,?,?,?,?,?,?,?,?,?,?,'creating')
    ON CONFLICT(user_id,request_id) DO UPDATE SET at=excluded.at,actor=excluded.actor,external_account_id=excluded.external_account_id,external_adset_id=excluded.external_adset_id,ad_name=excluded.ad_name,format=excluded.format,watch=excluded.watch,margin=excluded.margin,per_sale=excluded.per_sale,state='creating' WHERE ad_launches.state='failed' RETURNING id`)
    .bind(input.userId,input.requestId,now.toISOString(),input.actor,input.accountId,input.adsetId,input.name,input.format,Boolean(input.watch),input.watch?.margin??null,input.watch?.perSale??null).first<{id:number}>();
  if(row)return {state:'new'};
  const existing=await database().prepare('SELECT state,external_ad_id FROM ad_launches WHERE user_id=? AND request_id=?').bind(input.userId,input.requestId).first<{state:string;external_ad_id:string|null}>();
  return existing?.state==='created'&&existing.external_ad_id?{state:'created',adId:existing.external_ad_id}:{state:'unsure'};
}

export async function closeLaunch(userId:string,requestId:string,adId:string|null) {
  await database().prepare('UPDATE ad_launches SET state=?,external_ad_id=? WHERE user_id=? AND request_id=?').bind(adId?'created':'failed',adId,userId,requestId).run();
}

export type LaunchRow={id:number;at:string;actor:string;ad_name:string;format:LaunchFormat;external_ad_id:string;external_account_id:string;watch:number;margin:number|null;per_sale:number|null;spend:number|null;purchases:number|null;purchase_value:number|null;ad_status:string|null;checked_at:string|null};
// Los anuncios creados desde Rentia en una cuenta, del más nuevo al más viejo.
export async function launchRows(userId:string,accountId:string,since:string,limit=100) {
  return (await database().prepare("SELECT id,at,actor,ad_name,format,external_ad_id,external_account_id,watch,margin,per_sale,spend,purchases,purchase_value,ad_status,checked_at FROM ad_launches WHERE user_id=? AND external_account_id=? AND state='created' AND at>=? ORDER BY id DESC LIMIT ?").bind(userId,accountId,since,limit).all<LaunchRow>()).results;
}
export async function saveAdNumbers(userId:string,rows:{adId:string;status:string;spend:number|null;purchases:number|null;value:number|null}[],now=new Date()) {
  if(!rows.length)return;
  // Si el anuncio ya no está en Meta, queda lo último que se supo de él.
  await database().batch(rows.map(row=>database().prepare('UPDATE ad_launches SET ad_status=?,spend=COALESCE(?,spend),purchases=COALESCE(?,purchases),purchase_value=COALESCE(?,purchase_value),checked_at=? WHERE user_id=? AND external_ad_id=?').bind(row.status,row.spend,row.purchases,row.value,now.toISOString(),userId,row.adId)));
}
export async function findLaunch(userId:string,adId:string) {
  return database().prepare("SELECT external_account_id,ad_name FROM ad_launches WHERE user_id=? AND external_ad_id=? AND state='created' LIMIT 1").bind(userId,adId).first<{external_account_id:string;ad_name:string}>();
}
export async function saveAdStatus(userId:string,adId:string,status:string) {
  await database().prepare('UPDATE ad_launches SET ad_status=? WHERE user_id=? AND external_ad_id=?').bind(status,userId,adId).run();
}
export async function watchedUsers(since:string) {
  return (await database().prepare("SELECT DISTINCT user_id FROM ad_launches WHERE watch=1 AND state='created' AND at>=? ORDER BY user_id").bind(since).all<{user_id:string}>()).results.map(row=>row.user_id);
}
