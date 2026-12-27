import { database } from './client';

export type LaunchCampaign={request_id:string;state:string;name:string;external_account_id:string;external_campaign_id:string|null;external_adset_id:string|null;start_at:string|null};
const COLUMNS='request_id,state,name,external_account_id,external_campaign_id,external_adset_id,start_at';
type Reserve={userId:string;requestId:string;actor:string;accountId:string;name:string;dailyBudget:number;startAt:string};
// Aparta la campaña antes de pedírsela a Meta. fresh: es de este pedido (nueva, o una que Meta había rechazado).
export async function reserveCampaign(input:Reserve,now=new Date()):Promise<{fresh:boolean;campaign:LaunchCampaign}> {
  const row=await database().prepare(`INSERT INTO ad_launch_campaigns (user_id,request_id,at,actor,external_account_id,name,daily_budget,start_at,state) VALUES (?,?,?,?,?,?,?,?,'creating')
    ON CONFLICT(user_id,request_id) DO UPDATE SET at=excluded.at,actor=excluded.actor,state='creating' WHERE ad_launch_campaigns.state='failed' RETURNING ${COLUMNS}`)
    .bind(input.userId,input.requestId,now.toISOString(),input.actor,input.accountId,input.name,input.dailyBudget,input.startAt||null).first<LaunchCampaign>();
  return row?{fresh:true,campaign:row}:{fresh:false,campaign:(await findCampaign(input.userId,input.requestId))!};
}
export async function findCampaign(userId:string,requestId:string) {
  return database().prepare(`SELECT ${COLUMNS} FROM ad_launch_campaigns WHERE user_id=? AND request_id=?`).bind(userId,requestId).first<LaunchCampaign>();
}
export async function saveCampaignStep(userId:string,requestId:string,values:{state:'creating'|'created'|'failed';campaignId:string|null;adsetId:string|null}) {
  await database().prepare('UPDATE ad_launch_campaigns SET state=?,external_campaign_id=?,external_adset_id=? WHERE user_id=? AND request_id=?').bind(values.state,values.campaignId,values.adsetId,userId,requestId).run();
}
// Cuáles de estos conjuntos son de campañas creadas desde Rentia.
export async function ownAdsets(userId:string,adsetIds:string[]) {
  const rows=await database().prepare(`SELECT external_adset_id FROM ad_launch_campaigns WHERE user_id=? AND external_adset_id IN (${adsetIds.map(()=>'?').join(',')})`).bind(userId,...adsetIds).all<{external_adset_id:string}>();
  return new Set(rows.results.map(row=>row.external_adset_id));
}
// La campaña recién creada se ve y se puede activar enseguida, sin esperar a la próxima sincronización.
export async function showNewCampaign(input:{userId:string;accountId:string;campaignId:string;name:string;dailyBudget:number;startAt:string},now=new Date()) {
  await database().prepare("INSERT INTO meta_campaigns (user_id,external_account_id,external_campaign_id,name,status,effective_status,daily_budget,objective,start_time,active_adsets,synced_at) VALUES (?,?,?,?,'PAUSED','PAUSED',?,'OUTCOME_SALES',?,1,?) ON CONFLICT(user_id,external_campaign_id) DO NOTHING")
    .bind(input.userId,input.accountId,input.campaignId,input.name,input.dailyBudget,input.startAt||null,now.toISOString()).run();
}
