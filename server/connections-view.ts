import { adAccountsSummary, listConnectionRecords, meliSalesAfter, mercadoPagoCount, storeCounts, type ConnectionRecord } from '../db/connections';
import { CONNECTION_KEYS, isConnectionKey, missedSales, syncTrouble, type ConnectionFact, type ConnectionKey } from '../lib/connections';
import { META_CONTROL_SCOPE } from '../lib/ad-control';
import { googleAdsConfigured } from '../lib/google-ads';
import { mercadoLibreConfigured } from '../lib/mercadolibre';
import { mercadoPagoConnectConfigured } from '../lib/mercadopago-oauth';
import { metaRuntime } from '../lib/meta';
import { shopifyConfigured, shopifyInstallUrl } from '../lib/shopify';
import { tiktokConfigured } from '../lib/tiktok';

// Todo lo que muestra Integraciones: qué se puede conectar y cómo está cada conexión. Nunca devuelve permisos
// guardados ni el texto del error (syncTrouble lo resume).
export type ConnectionsView={available:Record<ConnectionKey,boolean>;shopifyUrl:string|null;facts:ConnectionFact[]};

export function baseFact(row:ConnectionRecord&{provider:ConnectionKey}):ConnectionFact {
  const last=[row.last_completed_at,row.last_webhook_at].filter(Boolean).sort().at(-1)||null;
  return {key:row.provider,connected:['connected','authorized'].includes(row.status),reconnect:!['connected','authorized'].includes(row.status),connectedAt:row.connected_at,lastAt:last,trouble:syncTrouble(row.last_error)||(row.sync_status==='error'?'retry':null),permissionUntil:row.permission_until};
}

async function details(userId:string,row:ConnectionRecord,key:ConnectionKey,counts:Awaited<ReturnType<typeof storeCounts>>,now:number):Promise<Partial<ConnectionFact>> {
  if(key==='mercadopago')return {account:`Cuenta ${row.external_store_id}`,...await mercadoPagoCount(userId)};
  if(key==='meta'||key==='tiktok'||key==='google_ads'){
    const summary=await adAccountsSummary(userId,key);
    return {account:summary.selected,since:summary.since,canEdit:key==='meta'&&(row.scopes||'').split(',').includes(META_CONTROL_SCOPE),needsAccount:!row.last_completed_at||summary.selected?null:summary.total?'pick':'none'};
  }
  const count=counts.get(key),noticeAt=row.last_webhook_at;
  return {
    count:count?.orders||0,products:count?.products||0,since:count?.since||null,noticeAt,instant:row.webhook_status==='active',account:key==='shopify'?row.external_store_id:null,
    ...(key==='mercadolibre'?{missed:missedSales(await meliSalesAfter(userId,noticeAt&&noticeAt>row.connected_at?noticeAt:row.connected_at),noticeAt,row.connected_at,now)}:{}),
  };
}

export async function connectionsView(userId:string,now=Date.now()):Promise<ConnectionsView> {
  const [rows,counts]=await Promise.all([listConnectionRecords(userId),storeCounts(userId)]),meta=metaRuntime();
  const facts=await Promise.all(rows.flatMap(row=>isConnectionKey(row.provider)?[{row:{...row,provider:row.provider},key:row.provider}]:[]).map(async({row,key})=>({...baseFact(row),...await details(userId,row,key,counts,now)})));
  return {
    available:{tiendanube:true,shopify:shopifyConfigured(),mercadolibre:mercadoLibreConfigured(),mercadopago:mercadoPagoConnectConfigured(),meta:Boolean(meta.META_APP_ID&&meta.META_APP_SECRET),tiktok:tiktokConfigured(),google_ads:googleAdsConfigured()},
    shopifyUrl:shopifyConfigured()?shopifyInstallUrl()||null:null,
    facts:facts.sort((a,b)=>CONNECTION_KEYS.indexOf(a.key)-CONNECTION_KEYS.indexOf(b.key)),
  };
}
