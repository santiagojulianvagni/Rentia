import { database } from './client';
import type { AdAction, AdChange } from '../lib/ad-control';

// Campaña de una cuenta que la tienda usa (la elegida o una sumada). Las demás no se tocan desde Rentia.
export async function getControllableCampaign(userId:string,campaignId:string) {
  return database().prepare("SELECT c.external_account_id,c.name,c.status FROM meta_campaigns c JOIN meta_ad_accounts a ON a.user_id=c.user_id AND a.external_account_id=c.external_account_id AND (a.selected=1 OR a.included=1) WHERE c.user_id=? AND c.external_campaign_id=? LIMIT 1")
    .bind(userId,campaignId).first<{external_account_id:string;name:string;status:string|null}>();
}

// El estado que confirmó Meta, para verlo enseguida sin esperar a la próxima sincronización.
export async function saveCampaignStatus(userId:string,accountId:string,campaignId:string,status:string,effectiveStatus:string) {
  await database().prepare('UPDATE meta_campaigns SET status=?,effective_status=? WHERE user_id=? AND external_account_id=? AND external_campaign_id=?').bind(status,effectiveStatus,userId,accountId,campaignId).run();
}

export async function logAdChange(input:{userId:string;actor:string;accountId:string;campaignId:string;adId?:string;name:string;action:AdAction;before:string|null;after:string},now=new Date()) {
  await database().prepare('INSERT INTO ad_changes (user_id,at,actor,external_account_id,external_campaign_id,external_ad_id,campaign_name,action,status_before,status_after) VALUES (?,?,?,?,?,?,?,?,?,?)')
    .bind(input.userId,now.toISOString(),input.actor,input.accountId,input.campaignId,input.adId??null,input.name,input.action,input.before,input.after).run();
}

export async function listAdChanges(userId:string,limit=10):Promise<AdChange[]> {
  const rows=await database().prepare('SELECT id,at,actor,external_campaign_id,campaign_name,action FROM ad_changes WHERE user_id=? ORDER BY id DESC LIMIT ?').bind(userId,limit).all<{id:number;at:string;actor:string;external_campaign_id:string;campaign_name:string;action:AdAction}>();
  return rows.results.map(row=>({id:Number(row.id),at:row.at,actor:row.actor,campaignId:row.external_campaign_id,name:row.campaign_name,action:row.action}));
}
