import { database } from './client';
import type { AdFormat, AdLaunch } from '../lib/ad-launch';

type Reserve={userId:string;requestId:string;actor:string;accountId:string;adsetId:string;name:string;format:AdFormat};
// Aparta el pedido antes de hablar con Meta: tocar dos veces el botón no crea dos anuncios. Solo se puede
// repetir si Meta lo había rechazado. Devuelve el anuncio ya creado, 'new' si hay que crearlo o 'unsure'.
export async function reserveLaunch(input:Reserve,now=new Date()):Promise<{state:'new'|'unsure'}|{state:'created';adId:string}> {
  const row=await database().prepare(`INSERT INTO ad_launches (user_id,request_id,at,actor,external_account_id,external_adset_id,ad_name,format,state) VALUES (?,?,?,?,?,?,?,?,'creating')
    ON CONFLICT(user_id,request_id) DO UPDATE SET at=excluded.at,actor=excluded.actor,external_account_id=excluded.external_account_id,external_adset_id=excluded.external_adset_id,ad_name=excluded.ad_name,format=excluded.format,state='creating' WHERE ad_launches.state='failed' RETURNING id`)
    .bind(input.userId,input.requestId,now.toISOString(),input.actor,input.accountId,input.adsetId,input.name,input.format).first<{id:number}>();
  if(row)return {state:'new'};
  const existing=await database().prepare('SELECT state,external_ad_id FROM ad_launches WHERE user_id=? AND request_id=?').bind(input.userId,input.requestId).first<{state:string;external_ad_id:string|null}>();
  return existing?.state==='created'&&existing.external_ad_id?{state:'created',adId:existing.external_ad_id}:{state:'unsure'};
}

export async function closeLaunch(userId:string,requestId:string,adId:string|null) {
  await database().prepare('UPDATE ad_launches SET state=?,external_ad_id=? WHERE user_id=? AND request_id=?').bind(adId?'created':'failed',adId,userId,requestId).run();
}

export async function listLaunches(userId:string,limit=10):Promise<AdLaunch[]> {
  const rows=await database().prepare("SELECT id,at,actor,ad_name,format,external_ad_id,external_account_id FROM ad_launches WHERE user_id=? AND state='created' ORDER BY id DESC LIMIT ?").bind(userId,limit).all<{id:number;at:string;actor:string;ad_name:string;format:AdFormat;external_ad_id:string;external_account_id:string}>();
  return rows.results.map(row=>({id:Number(row.id),at:row.at,actor:row.actor,name:row.ad_name,format:row.format,adId:row.external_ad_id,accountId:row.external_account_id}));
}
