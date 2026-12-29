import { database } from './client';

// Lo que Rentia sabe de cada conexión, para Integraciones y para los mails de conexiones cortadas.
export type ConnectionRecord={
  user_id:string;provider:string;status:string;external_store_id:string;scopes:string|null;connected_at:string;permission_until:string|null;
  sync_status:string|null;last_completed_at:string|null;last_error:string|null;webhook_status:string|null;last_webhook_at:string|null;
};
const ROWS=`SELECT DISTINCT ON (user_id,provider) * FROM (
  SELECT i.user_id,i.provider,i.status,i.external_store_id,i.scopes,i.connected_at,i.permission_until,s.status AS sync_status,s.last_completed_at,s.last_error,s.webhook_status,s.last_webhook_at,i.updated_at
    FROM integrations i LEFT JOIN sync_status s ON s.user_id=i.user_id AND s.provider=i.provider WHERE i.status<>'disconnected'
  UNION ALL
  SELECT m.user_id,'mercadopago',m.status,m.mp_user_id,NULL,m.connected_at,NULL,CASE WHEN m.last_error IS NOT NULL THEN 'error' ELSE 'success' END,m.fetched_at,m.last_error,NULL,NULL,m.updated_at
    FROM mercadopago_accounts m
) c`;
export async function listConnectionRecords(userId:string) {
  return (await database().prepare(`${ROWS} WHERE user_id=? ORDER BY user_id,provider,updated_at DESC`).bind(userId).all<ConnectionRecord>()).results;
}
export async function listAllConnectionRecords() {
  return (await database().prepare(`${ROWS} ORDER BY user_id,provider,updated_at DESC`).bind().all<ConnectionRecord>()).results;
}

export type StoreCount={orders:number;products:number;since:string|null};
// Ventas (con la fecha de la primera) y productos guardados de cada tienda.
export async function storeCounts(userId:string) {
  const [orders,products]=await Promise.all([
    database().prepare("SELECT provider,COUNT(*) AS total,MIN(source_created_at) AS since FROM orders WHERE user_id=? AND provider IN ('tiendanube','shopify','mercadolibre') GROUP BY provider").bind(userId).all<{provider:string;total:number;since:string|null}>(),
    database().prepare("SELECT provider,COUNT(*) AS total FROM products WHERE user_id=? AND provider IN ('tiendanube','shopify','mercadolibre') GROUP BY provider").bind(userId).all<{provider:string;total:number}>(),
  ]);
  const out=new Map<string,StoreCount>();
  const of=(provider:string)=>{const row=out.get(provider)||{orders:0,products:0,since:null};out.set(provider,row);return row;};
  for(const row of orders.results)Object.assign(of(row.provider),{orders:Number(row.total),since:row.since});
  for(const row of products.results)of(row.provider).products=Number(row.total);
  return out;
}

export async function mercadoPagoCount(userId:string) {
  const row=await database().prepare("SELECT COUNT(*) AS total,MIN(approved_at) AS since FROM mercadopago_payments WHERE user_id=? AND approved_at IS NOT NULL").bind(userId).first<{total:number;since:string|null}>();
  return {count:Number(row?.total||0),since:row?.since||null};
}

// Cuentas publicitarias de cada plataforma: cuál se mide, cuántas hay y desde qué día hay gasto.
const ADS={meta:['meta_ad_accounts','meta_insights_daily','(selected=1 OR included=1)'],tiktok:['tiktok_ad_accounts','tiktok_insights_daily','selected=1'],google_ads:['google_ads_accounts','google_ads_insights_daily','selected=1']} as const;
export async function adAccountsSummary(userId:string,provider:keyof typeof ADS) {
  const [accounts,insights,counted]=ADS[provider];
  const [list,spend]=await Promise.all([
    database().prepare(`SELECT name,selected FROM ${accounts} WHERE user_id=? ORDER BY selected DESC,name`).bind(userId).all<{name:string;selected:number}>(),
    database().prepare(`SELECT MIN(insight_date) AS since FROM ${insights} WHERE user_id=? AND spend>0 AND external_account_id IN (SELECT external_account_id FROM ${accounts} WHERE user_id=? AND ${counted})`).bind(userId,userId).first<{since:string|null}>(),
  ]);
  const selected=list.results.find(row=>Number(row.selected)===1);
  return {total:list.results.length,selected:selected?String(selected.name):null,since:spend?.since||null};
}

// Fechas de las ventas de Mercado Libre posteriores al último aviso (o a la conexión, si nunca llegó uno).
export async function meliSalesAfter(userId:string,after:string) {
  const rows=await database().prepare("SELECT source_created_at AS at FROM orders WHERE user_id=? AND provider='mercadolibre' AND source_created_at::timestamptz>?::timestamptz ORDER BY source_created_at DESC LIMIT 200").bind(userId,after).all<{at:string}>();
  return rows.results.map(row=>String(row.at));
}

// Cuándo se preguntó por última vez hasta cuándo dura el permiso, y la respuesta.
export async function permissionCheckedAt(userId:string,provider:string) {
  const row=await database().prepare("SELECT permission_checked_at FROM integrations WHERE user_id=? AND provider=? AND status='connected' ORDER BY updated_at DESC LIMIT 1").bind(userId,provider).first<{permission_checked_at:string|null}>();
  return row?.permission_checked_at||null;
}
export async function savePermissionUntil(userId:string,provider:string,until:string|null,now=new Date()) {
  await database().prepare("UPDATE integrations SET permission_until=?,permission_checked_at=? WHERE user_id=? AND provider=? AND status='connected'").bind(until,now.toISOString(),userId,provider).run();
}

// Tiendas con una plataforma de anuncios conectada, con una cuenta elegida y sin actualizar desde hace un rato.
// Primero las que hace más que no se intentan. Una que perdió el permiso no se intenta: hay que volver a conectarla.
export async function adsUsersForReconciliation(provider:keyof typeof ADS,staleBefore:string,limit:number) {
  const [accounts]=ADS[provider];
  const rows=await database().prepare(`SELECT i.user_id FROM integrations i LEFT JOIN sync_status s ON s.user_id=i.user_id AND s.provider=i.provider
    WHERE i.provider=? AND i.status='connected' AND EXISTS (SELECT 1 FROM ${accounts} a WHERE a.user_id=i.user_id AND a.selected=1)
    AND (s.last_completed_at IS NULL OR s.last_completed_at<?) AND COALESCE(s.last_error,'') NOT ILIKE '%volvé a conectar%'
    GROUP BY i.user_id ORDER BY MIN(COALESCE(s.last_started_at,s.last_completed_at,'')) LIMIT ?`).bind(provider,staleBefore,limit).all<{user_id:string}>();
  return rows.results.map(row=>row.user_id);
}
