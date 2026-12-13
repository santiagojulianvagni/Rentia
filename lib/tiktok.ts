import { env } from './env';
import {
  getIntegrationCredentials,
  getSelectedTiktokAdAccount,
  markSyncCompleted,
  markSyncFailed,
  markSyncStarted,
  replaceTiktokInsights,
  setTiktokAccountCurrency,
  type TiktokAdAccountInput,
  type TiktokInsightInput,
  upsertTiktokAdAccounts,
} from '../db/database';
import { decryptToken } from './token-crypto';
import { importHistoryStart } from './import-history';
import { dayInZone } from './ad-pacing';

// TikTok Ads (Marketing API v1.3), solo lectura: la app tiene únicamente los permisos de
// "información de la cuenta publicitaria" y "reportes". Rentia nunca llama a un endpoint que cambie algo.
export const TIKTOK_API='https://business-api.tiktok.com/open_api/v1.3';
export const TIKTOK_AUTHORIZE_URL='https://business-api.tiktok.com/portal/auth';
// Con el desglose por día, TikTok acepta como máximo 30 días por consulta.
export const TIKTOK_REPORT_MAX_DAYS=30;
export const TIKTOK_REPORT_PAGE_SIZE=1000;
// Después del historial completo, las sincronizaciones repasan los últimos 30 días (TikTok
// sigue sumando compras atribuidas unos días después) y una vez por día se vuelve a traer todo.
const FULL_HISTORY_EVERY_MS=24*60*60*1000;
const REPORT_METRICS=['campaign_name','currency','spend','impressions','clicks','complete_payment','total_complete_payment_rate'];

type UnknownRecord=Record<string,unknown>;
function record(value:unknown):UnknownRecord { return value&&typeof value==='object'&&!Array.isArray(value)?value as UnknownRecord:{}; }
function list(value:unknown):unknown[] { return Array.isArray(value)?value:[]; }
function text(value:unknown) { return value===null||value===undefined?'':String(value); }
function number(value:unknown) { const parsed=Number(value); return Number.isFinite(parsed)?parsed:0; }

export function tiktokRuntime() {
  return env as unknown as {TIKTOK_APP_ID?:string;TIKTOK_APP_SECRET?:string;TOKEN_ENCRYPTION_KEY?:string;RENTIA_PUBLIC_ORIGIN?:string};
}

// Mientras TikTok no apruebe la app y no estén cargadas sus credenciales, la tarjeta sigue en "Próximamente".
export function tiktokConfigured() {
  const runtime=tiktokRuntime();
  return Boolean(runtime.TIKTOK_APP_ID&&runtime.TIKTOK_APP_SECRET&&runtime.TOKEN_ENCRYPTION_KEY);
}

export function tiktokRedirectUri(requestUrl:string) {
  const origin=(tiktokRuntime().RENTIA_PUBLIC_ORIGIN||new URL(requestUrl).origin).replace(/\/$/,'');
  return `${origin}/api/integrations/tiktok/callback`;
}

export function tiktokAuthorizeUrl(state:string,requestUrl:string) {
  const url=new URL(TIKTOK_AUTHORIZE_URL);
  url.searchParams.set('app_id',tiktokRuntime().TIKTOK_APP_ID||'');
  url.searchParams.set('state',state);
  url.searchParams.set('redirect_uri',tiktokRedirectUri(requestUrl));
  return url;
}

// TikTok responde HTTP 200 también con errores: lo que manda es `code` (0 = bien).
export class TiktokError extends Error {
  readonly code:number;
  constructor(code:number,message:string) { super(message); this.name='TiktokError'; this.code=code; }
}

// Lo que ve la persona en el panel: nunca el mensaje en inglés de TikTok.
export function tiktokErrorMessage(error:unknown) {
  if (error instanceof TiktokError) {
    if ([40001,40102,40104,40105,40106,40107].includes(error.code)) return 'TikTok rechazó el permiso guardado. Volvé a conectar TikTok Ads desde Integraciones.';
    if ([40100,40016,40133].includes(error.code)) return 'TikTok pidió una pausa. Probá de nuevo en unos minutos.';
  }
  return 'No pudimos leer los datos de TikTok Ads. Probá de nuevo en unos minutos.';
}

async function readTiktok(response:Response) {
  const body=record(await response.json().catch(()=>({})));
  const code=body.code===undefined?-1:number(body.code);
  if (!response.ok||code!==0) throw new TiktokError(code||response.status,text(body.message)||`TikTok respondió ${response.status}`);
  return record(body.data);
}

async function tiktokGet(path:string,token:string,params:Record<string,string>) {
  const url=new URL(`${TIKTOK_API}/${path.replace(/^\//,'')}`);
  for (const [key,value] of Object.entries(params)) url.searchParams.set(key,value);
  return readTiktok(await fetch(url,{headers:{accept:'application/json','Access-Token':token}}));
}

// Canje del auth_code por el token del anunciante. El token de Marketing API no vence ni se renueva.
export async function exchangeTiktokCode(authCode:string) {
  const runtime=tiktokRuntime();
  if (!runtime.TIKTOK_APP_ID||!runtime.TIKTOK_APP_SECRET) throw new Error('tiktok_not_configured');
  const data=await readTiktok(await fetch(`${TIKTOK_API}/oauth2/access_token/`,{
    method:'POST',
    headers:{accept:'application/json','content-type':'application/json'},
    body:JSON.stringify({app_id:runtime.TIKTOK_APP_ID,secret:runtime.TIKTOK_APP_SECRET,auth_code:authCode}),
  }));
  const accessToken=text(data.access_token);
  if (!accessToken) throw new TiktokError(-1,'TikTok no entregó un token de acceso');
  return {accessToken,advertiserIds:list(data.advertiser_ids).map(text).filter(Boolean),scope:list(data.scope).map(text).filter(Boolean)};
}

// Cuentas publicitarias que autorizó la persona, con moneda y zona horaria (advertiser/info usa el
// mismo permiso de lectura de la cuenta). Si ese detalle falla, la moneda sale después del reporte.
export async function fetchTiktokAdAccounts(token:string):Promise<TiktokAdAccountInput[]> {
  const runtime=tiktokRuntime();
  if (!runtime.TIKTOK_APP_ID||!runtime.TIKTOK_APP_SECRET) throw new Error('tiktok_not_configured');
  const data=await tiktokGet('oauth2/advertiser/get/',token,{app_id:runtime.TIKTOK_APP_ID,secret:runtime.TIKTOK_APP_SECRET});
  const advertisers=list(data.list).map(record).map(row=>({id:text(row.advertiser_id),name:text(row.advertiser_name)})).filter(row=>row.id);
  const details=new Map<string,UnknownRecord>();
  for (let index=0;index<advertisers.length;index+=100) {
    const ids=advertisers.slice(index,index+100).map(row=>row.id);
    const info=await tiktokGet('advertiser/info/',token,{advertiser_ids:JSON.stringify(ids),fields:JSON.stringify(['advertiser_id','name','currency','timezone','display_timezone','status'])}).catch(()=>null);
    for (const row of list(info?.list).map(record)) details.set(text(row.advertiser_id),row);
  }
  return advertisers.map(advertiser=>{
    const detail=details.get(advertiser.id)||{};
    return {externalId:advertiser.id,name:text(detail.name)||advertiser.name||advertiser.id,currency:text(detail.currency).toUpperCase(),timezoneName:text(detail.display_timezone)||text(detail.timezone)||null,accountStatus:text(detail.status)||null};
  });
}

function addDays(date:string,days:number) {
  const value=new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate()+days);
  return value.toISOString().slice(0,10);
}

// Tramos de hasta 30 días (inclusive) entre dos fechas AAAA-MM-DD.
export function tiktokDateWindows(from:string,to:string,maxDays=TIKTOK_REPORT_MAX_DAYS) {
  const windows:Array<{start:string;end:string}>=[];
  for (let start=from;start<=to;start=addDays(start,maxDays)) {
    const end=addDays(start,maxDays-1);
    windows.push({start,end:end<to?end:to});
  }
  return windows;
}

// Una fila del reporte (dimensiones + métricas, todo como texto) a un registro diario por campaña.
export function tiktokInsightFromRow(value:unknown):(TiktokInsightInput&{currency:string})|null {
  const row=record(value),dimensions=record(row.dimensions),metrics=record(row.metrics);
  const campaignId=text(dimensions.campaign_id),date=text(dimensions.stat_time_day).slice(0,10);
  if (!campaignId||!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  return {
    campaignId,date,campaignName:text(metrics.campaign_name)||'Campaña sin nombre',currency:text(metrics.currency).toUpperCase(),
    spend:number(metrics.spend),impressions:Math.round(number(metrics.impressions)),clicks:Math.round(number(metrics.clicks)),
    // Compras y valor de compra en el sitio (píxel de TikTok): lo equivalente a las compras de Meta.
    purchases:number(metrics.complete_payment),purchaseValue:number(metrics.total_complete_payment_rate),
  };
}

// Reporte básico por campaña y día de un tramo, recorriendo todas las páginas.
export async function fetchTiktokReport(token:string,advertiserId:string,start:string,end:string,maxPages=50) {
  const rows:Array<TiktokInsightInput&{currency:string}>=[];
  for (let page=1;page<=maxPages;page++) {
    const data=await tiktokGet('report/integrated/get/',token,{
      advertiser_id:advertiserId,report_type:'BASIC',data_level:'AUCTION_CAMPAIGN',
      dimensions:JSON.stringify(['campaign_id','stat_time_day']),metrics:JSON.stringify(REPORT_METRICS),
      start_date:start,end_date:end,page:String(page),page_size:String(TIKTOK_REPORT_PAGE_SIZE),
    });
    for (const item of list(data.list)) { const insight=tiktokInsightFromRow(item); if (insight) rows.push(insight); }
    const totalPages=number(record(data.page_info).total_page);
    if (page>=totalPages) break;
  }
  return rows;
}

export async function syncTiktokAds(userId:string,options:{full?:boolean}={}) {
  const runtime=tiktokRuntime();
  const integration=await getIntegrationCredentials(userId,'tiktok');
  if (!integration) throw new Error('TikTok Ads no está conectado.');
  if (!runtime.TOKEN_ENCRYPTION_KEY) throw new Error('Falta la clave de cifrado del servidor');
  await markSyncStarted(userId,'tiktok');
  try {
    const token=await decryptToken(integration.encrypted_access_token,integration.token_iv,runtime.TOKEN_ENCRYPTION_KEY);
    const accounts=await fetchTiktokAdAccounts(token);
    await upsertTiktokAdAccounts(userId,accounts);
    const selected=await getSelectedTiktokAdAccount(userId);
    if (!selected) {
      await markSyncCompleted(userId,'tiktok',0,0,1);
      return {accounts:accounts.length,campaigns:0,insights:0,account:null,full:false};
    }
    const accountId=selected.external_account_id;
    const now=new Date();
    const today=dayInZone(selected.timezone_name,now);
    const lastFull=Date.parse(selected.history_synced_at||'');
    const full=Boolean(options.full)||!Number.isFinite(lastFull)||now.getTime()-lastFull>=FULL_HISTORY_EVERY_MS;
    const fromDate=full?importHistoryStart(now).slice(0,10):addDays(today,-(TIKTOK_REPORT_MAX_DAYS-1));
    const rows:Array<TiktokInsightInput&{currency:string}>=[];
    for (const window of tiktokDateWindows(fromDate,today)) rows.push(...await fetchTiktokReport(token,accountId,window.start,window.end));
    const currency=rows.find(row=>row.currency)?.currency;
    if (currency) await setTiktokAccountCurrency(userId,accountId,currency);
    const insights:TiktokInsightInput[]=rows.map(row=>({campaignId:row.campaignId,campaignName:row.campaignName,date:row.date,spend:row.spend,impressions:row.impressions,clicks:row.clicks,purchases:row.purchases,purchaseValue:row.purchaseValue}));
    await replaceTiktokInsights(userId,accountId,insights,fromDate,full);
    const campaigns=new Set(insights.map(row=>row.campaignId)).size;
    await markSyncCompleted(userId,'tiktok',campaigns,insights.length,1);
    return {accounts:accounts.length,campaigns,insights:insights.length,account:accountId,full};
  } catch (error) {
    // Queda registrado el código de TikTok (nunca el token) y la persona ve un mensaje en castellano.
    console.error(JSON.stringify({level:'error',scope:'tiktok-sync',code:error instanceof TiktokError?error.code:null,message:error instanceof Error?error.message:String(error)}));
    await markSyncFailed(userId,'tiktok',tiktokErrorMessage(error));
    throw new Error(tiktokErrorMessage(error));
  }
}
