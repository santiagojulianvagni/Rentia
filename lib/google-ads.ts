import { env } from './env';
import { isBillingTester } from './billing-checkout';
import {
  disconnectIntegration,
  getIntegrationCredentials,
  getSelectedGoogleAdsAccount,
  markSyncCompleted,
  markSyncFailed,
  markSyncStarted,
  replaceGoogleAdsInsights,
  type GoogleAdsAccountInput,
  type GoogleAdsInsightInput,
  upsertGoogleAdsAccounts,
} from '../db/database';
import { decryptToken } from './token-crypto';
import { importHistoryStart } from './import-history';
import { dayInZone } from './ad-pacing';

// Google Ads API (REST, v26), solo lectura. El único permiso que ofrece Google es "adwords" y no es
// de solo lectura, así que la regla la pone Rentia: este módulo solo llama a
// customers:listAccessibleCustomers y a googleAds:search (consultas GAQL). Nunca a un "mutate".
//
// Encabezados: desde el 9 de septiembre de 2026 Google ya no usa el developer token (el acceso
// depende del proyecto de Google Cloud dueño del cliente OAuth) y avisa que en una versión futura lo
// va a rechazar, así que no se manda. Cada llamada lleva `Authorization: Bearer <token>` y, si la
// cuenta solo se alcanza a través de una cuenta de administrador, `login-customer-id` con el número
// de esa cuenta de administrador (sin guiones).
export const GOOGLE_ADS_API_VERSION='v26';
export const GOOGLE_ADS_API=`https://googleads.googleapis.com/${GOOGLE_ADS_API_VERSION}`;
export const GOOGLE_AUTHORIZE_URL='https://accounts.google.com/o/oauth2/v2/auth';
export const GOOGLE_TOKEN_URL='https://oauth2.googleapis.com/token';
export const GOOGLE_REVOKE_URL='https://oauth2.googleapis.com/revoke';
export const GOOGLE_ADS_SCOPE='https://www.googleapis.com/auth/adwords';
// Después del historial completo, las sincronizaciones repasan los últimos 30 días (Google sigue
// sumando conversiones atribuidas unos días después) y una vez por día se vuelve a traer todo.
export const GOOGLE_ADS_RECENT_DAYS=30;
const FULL_HISTORY_EVERY_MS=24*60*60*1000;
// Cuentas que se consultan como mucho al listar (cada consulta gasta una operación del cupo diario).
const MAX_ACCESSIBLE_CUSTOMERS=50;

type UnknownRecord=Record<string,unknown>;
function record(value:unknown):UnknownRecord { return value&&typeof value==='object'&&!Array.isArray(value)?value as UnknownRecord:{}; }
function list(value:unknown):unknown[] { return Array.isArray(value)?value:[]; }
function text(value:unknown) { return value===null||value===undefined?'':String(value); }
function number(value:unknown) { const parsed=Number(value); return Number.isFinite(parsed)?parsed:0; }

export function googleAdsRuntime() {
  return env as unknown as {GOOGLE_ADS_CLIENT_ID?:string;GOOGLE_ADS_CLIENT_SECRET?:string;TOKEN_ENCRYPTION_KEY?:string;RENTIA_PUBLIC_ORIGIN?:string};
}

// Mientras no estén cargadas las credenciales del cliente OAuth y la clave de cifrado, la tarjeta sigue en "Próximamente".
export function googleAdsConfigured() {
  const runtime=googleAdsRuntime();
  return Boolean(runtime.GOOGLE_ADS_CLIENT_ID&&runtime.GOOGLE_ADS_CLIENT_SECRET&&runtime.TOKEN_ENCRYPTION_KEY);
}

// Mientras Google no verifique la app (estado "Prueba"), solo pueden conectarla los usuarios de prueba
// cargados en Google Cloud: la tarjeta se muestra solo a los dueños y testers de Rentia. Con
// GOOGLE_ADS_PUBLIC=1 (después de la verificación de Google) se abre para todos.
export function googleAdsOpenFor(email:string|null|undefined) {
  const runtime=env as unknown as {GOOGLE_ADS_PUBLIC?:string;RENTIA_BILLING_TESTERS?:string};
  return googleAdsConfigured()&&(runtime.GOOGLE_ADS_PUBLIC==='1'||isBillingTester(email,runtime));
}

export function googleAdsRedirectUri(requestUrl:string) {
  const origin=(googleAdsRuntime().RENTIA_PUBLIC_ORIGIN||new URL(requestUrl).origin).replace(/\/$/,'');
  return `${origin}/api/integrations/google/callback`;
}

// access_type=offline + prompt=consent: Google entrega un refresh token en cada conexión.
export function googleAdsAuthorizeUrl(state:string,requestUrl:string) {
  const url=new URL(GOOGLE_AUTHORIZE_URL);
  url.searchParams.set('client_id',googleAdsRuntime().GOOGLE_ADS_CLIENT_ID||'');
  url.searchParams.set('redirect_uri',googleAdsRedirectUri(requestUrl));
  url.searchParams.set('response_type','code');
  url.searchParams.set('scope',GOOGLE_ADS_SCOPE);
  url.searchParams.set('access_type','offline');
  url.searchParams.set('prompt','consent');
  url.searchParams.set('state',state);
  return url;
}

// `code` es el código de error de Google (por ejemplo USER_PERMISSION_DENIED o invalid_grant).
export class GoogleAdsError extends Error {
  readonly status:number;
  readonly code:string;
  constructor(status:number,code:string,message:string) { super(message); this.name='GoogleAdsError'; this.status=status; this.code=code; }
}

const REAUTHORIZE=['invalid_grant','unauthorized_client','UNAUTHENTICATED','PERMISSION_DENIED','USER_PERMISSION_DENIED','OAUTH_TOKEN_INVALID','OAUTH_TOKEN_EXPIRED','OAUTH_TOKEN_REVOKED','OAUTH_TOKEN_DISABLED','NOT_ADS_USER'];
const THROTTLED=['RESOURCE_EXHAUSTED','RESOURCE_TEMPORARILY_EXHAUSTED','RATE_EXCEEDED'];

// Lo que ve la persona en el panel: nunca el mensaje en inglés de Google.
export function googleAdsErrorMessage(error:unknown) {
  if (error instanceof GoogleAdsError) {
    // Cuenta cancelada o con el alta sin terminar en Google Ads: el permiso está bien, la cuenta no se puede leer.
    if (error.code==='CUSTOMER_NOT_ENABLED') return 'Tus cuentas de Google Ads están canceladas o sin terminar de configurar. Terminá de configurar una en Google Ads y tocá "Actualizar ahora".';
    if (REAUTHORIZE.includes(error.code)||error.status===401) return 'Google rechazó el permiso guardado. Volvé a conectar Google Ads desde Integraciones.';
    if (THROTTLED.includes(error.code)||error.status===429) return 'Google Ads pidió una pausa. Probá de nuevo en unos minutos.';
  }
  return 'No pudimos leer los datos de Google Ads. Probá de nuevo en unos minutos.';
}

// Errores de la API: {error:{code,status,message,details:[{errors:[{errorCode:{authorizationError:'USER_PERMISSION_DENIED'}}]}]}}.
// Errores del servidor OAuth: {error:'invalid_grant',error_description:'…'}.
function googleError(status:number,body:unknown) {
  const value=record(body);
  if (typeof value.error==='string') return new GoogleAdsError(status,value.error,text(value.error_description)||value.error);
  const error=record(value.error);
  let code=text(error.status);
  for (const detail of list(error.details)) {
    const first=record(list(record(detail).errors)[0]);
    const errorCode=Object.values(record(first.errorCode)).map(text).find(Boolean);
    if (errorCode) { code=errorCode; break; }
  }
  return new GoogleAdsError(status,code||String(status),text(error.message)||`Google respondió ${status}`);
}

async function readJson(response:Response) {
  const body=await response.json().catch(()=>({}));
  if (!response.ok) throw googleError(response.status,body);
  return body;
}

async function tokenRequest(params:Record<string,string>) {
  return record(await readJson(await fetch(GOOGLE_TOKEN_URL,{method:'POST',headers:{accept:'application/json','content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams(params).toString()})));
}

function credentials() {
  const runtime=googleAdsRuntime();
  if (!runtime.GOOGLE_ADS_CLIENT_ID||!runtime.GOOGLE_ADS_CLIENT_SECRET) throw new Error('google_ads_not_configured');
  return {client_id:runtime.GOOGLE_ADS_CLIENT_ID,client_secret:runtime.GOOGLE_ADS_CLIENT_SECRET};
}

// Canje del código por los tokens. El refresh token es lo único que se guarda (cifrado).
export async function exchangeGoogleAdsCode(code:string,requestUrl:string) {
  const data=await tokenRequest({...credentials(),code,grant_type:'authorization_code',redirect_uri:googleAdsRedirectUri(requestUrl)});
  const accessToken=text(data.access_token),refreshToken=text(data.refresh_token);
  const scopes=text(data.scope).split(/\s+/).filter(Boolean);
  if (!accessToken) throw new GoogleAdsError(400,'no_access_token','Google no entregó un token de acceso');
  if (!refreshToken) throw new GoogleAdsError(400,'no_refresh_token','Google no entregó un refresh token');
  return {accessToken,refreshToken,scopes};
}

// El token de acceso dura una hora: se pide uno nuevo con el refresh token cada vez que hace falta.
export async function refreshGoogleAdsAccessToken(refreshToken:string) {
  const data=await tokenRequest({...credentials(),refresh_token:refreshToken,grant_type:'refresh_token'});
  const accessToken=text(data.access_token);
  if (!accessToken) throw new GoogleAdsError(400,'no_access_token','Google no entregó un token de acceso');
  return accessToken;
}

// Al desconectar se avisa a Google que el permiso ya no se usa. Si falla, el token igual queda borrado en Rentia.
export async function revokeGoogleAdsToken(token:string) {
  try {
    const response=await fetch(GOOGLE_REVOKE_URL,{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({token}).toString()});
    return response.ok;
  } catch { return false; }
}

// Única puerta a la API de Google Ads: solo deja pasar las dos llamadas de lectura.
const READ_ONLY_PATHS=[/^customers:listAccessibleCustomers$/,/^customers\/\d+\/googleAds:search$/];
export function isGoogleAdsReadPath(path:string) { return READ_ONLY_PATHS.some(pattern=>pattern.test(path)); }
async function googleAdsCall(path:string,accessToken:string,options:{query?:string;pageToken?:string;loginCustomerId?:string|null}={}) {
  if (!isGoogleAdsReadPath(path)) throw new Error(`google_ads_read_only:${path}`);
  const headers:Record<string,string>={accept:'application/json',authorization:`Bearer ${accessToken}`};
  if (options.loginCustomerId) headers['login-customer-id']=options.loginCustomerId.replace(/\D/g,'');
  if (options.query===undefined) return record(await readJson(await fetch(`${GOOGLE_ADS_API}/${path}`,{method:'GET',headers})));
  headers['content-type']='application/json';
  const body:Record<string,string>={query:options.query};
  if (options.pageToken) body.pageToken=options.pageToken;
  return record(await readJson(await fetch(`${GOOGLE_ADS_API}/${path}`,{method:'POST',headers,body:JSON.stringify(body)})));
}

// GAQL con googleAds:search: Google devuelve páginas fijas de 10.000 filas y un nextPageToken si hay más.
export async function googleAdsSearch(accessToken:string,customerId:string,query:string,loginCustomerId?:string|null,maxPages=50) {
  const rows:UnknownRecord[]=[];
  let pageToken='';
  for (let page=0;page<maxPages;page++) {
    const data=await googleAdsCall(`customers/${customerId}/googleAds:search`,accessToken,{query,pageToken,loginCustomerId});
    rows.push(...list(data.results).map(record));
    pageToken=text(data.nextPageToken);
    if (!pageToken) break;
  }
  return rows;
}

export function formatCustomerId(id:string) {
  const digits=id.replace(/\D/g,'');
  return digits.length===10?`${digits.slice(0,3)}-${digits.slice(3,6)}-${digits.slice(6)}`:digits;
}

type CustomerInfo={id:string;name:string;currency:string;timeZone:string|null;manager:boolean;status:string|null};
function customerInfo(value:unknown):CustomerInfo|null {
  const row=record(value),id=text(row.id).replace(/\D/g,'');
  if (!id) return null;
  return {id,name:text(row.descriptiveName),currency:text(row.currencyCode).toUpperCase(),timeZone:text(row.timeZone)||null,manager:row.manager===true||row.manager==='true',status:text(row.status)||null};
}

function accountInput(customer:CustomerInfo,loginCustomerId:string|null):GoogleAdsAccountInput {
  return {externalId:customer.id,name:customer.name||`Cuenta ${formatCustomerId(customer.id)}`,currency:customer.currency,timezoneName:customer.timeZone,accountStatus:customer.status,loginCustomerId};
}

// Cuentas que puede medir la persona: las que tiene directamente y las que alcanza a través de una
// cuenta de administrador (esas se consultan con login-customer-id). Las de administrador no gastan:
// no se pueden elegir y no se guardan.
export async function fetchGoogleAdsAccounts(accessToken:string):Promise<GoogleAdsAccountInput[]> {
  const accessible=await googleAdsCall('customers:listAccessibleCustomers',accessToken);
  const ids=list(accessible.resourceNames).map(text).map(name=>name.replace(/^customers\//,'')).filter(id=>/^\d+$/.test(id)).slice(0,MAX_ACCESSIBLE_CUSTOMERS);
  const direct=new Map<string,GoogleAdsAccountInput>(),viaManager=new Map<string,GoogleAdsAccountInput>();
  let firstError:unknown=null;
  const skip=(error:unknown)=>{firstError=firstError||error;console.error(JSON.stringify({level:'error',scope:'google-ads-accounts',message:error instanceof Error?error.message:String(error)}));return [] as UnknownRecord[];};
  for (const id of ids) {
    // Una cuenta cancelada o sin acceso responde con error: se saltea y se sigue con las demás.
    const rows=await googleAdsSearch(accessToken,id,'SELECT customer.id, customer.descriptive_name, customer.currency_code, customer.time_zone, customer.manager, customer.status FROM customer LIMIT 1').catch(skip);
    const customer=customerInfo(rows[0]?.customer);
    if (!customer) continue;
    if (!customer.manager) { direct.set(customer.id,accountInput(customer,null)); continue; }
    const clients=await googleAdsSearch(accessToken,customer.id,"SELECT customer_client.id, customer_client.descriptive_name, customer_client.currency_code, customer_client.time_zone, customer_client.manager, customer_client.status, customer_client.test_account, customer_client.level FROM customer_client WHERE customer_client.manager = FALSE",customer.id).catch(skip);
    for (const row of clients) {
      const client=customerInfo(row.customerClient),testAccount=record(row.customerClient).testAccount===true;
      // Solo cuentas habilitadas. Las cuentas de prueba de Google Ads figuran canceladas pero se pueden
      // leer (sirven para probar la conexión sin gastar).
      if (client&&client.status!=='ENABLED'&&!testAccount) continue;
      if (client&&!client.manager&&!viaManager.has(client.id)) viaManager.set(client.id,accountInput(client,customer.id));
    }
  }
  // Si la persona tiene acceso directo a la cuenta, se consulta sin pasar por la de administrador.
  for (const [id,account] of viaManager) if (!direct.has(id)) direct.set(id,account);
  // Google mostró cuentas pero ninguna se pudo leer: se informa el error en vez de decir que no hay cuentas.
  if (!direct.size&&firstError) throw firstError;
  return [...direct.values()];
}

function addDays(date:string,days:number) {
  const value=new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate()+days);
  return value.toISOString().slice(0,10);
}

export function googleAdsSpendQuery(from:string,to:string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from)||!/^\d{4}-\d{2}-\d{2}$/.test(to)) throw new Error('invalid_date');
  return `SELECT campaign.id, campaign.name, campaign.status, segments.date, metrics.cost_micros, metrics.impressions, metrics.clicks, metrics.conversions, metrics.conversions_value FROM campaign WHERE segments.date BETWEEN '${from}' AND '${to}'`;
}

// Una fila de la consulta a un registro diario por campaña. Google manda los enteros de 64 bits como
// texto y omite los valores en cero; el costo viene en micros (millonésimas de la moneda de la cuenta).
export function googleAdsInsightFromRow(value:unknown):GoogleAdsInsightInput|null {
  const row=record(value),campaign=record(row.campaign),metrics=record(row.metrics),segments=record(row.segments);
  const campaignId=text(campaign.id),date=text(segments.date).slice(0,10);
  if (!campaignId||!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  return {
    campaignId,date,campaignName:text(campaign.name)||'Campaña sin nombre',campaignStatus:text(campaign.status)||null,
    spend:number(metrics.costMicros)/1_000_000,impressions:Math.round(number(metrics.impressions)),clicks:Math.round(number(metrics.clicks)),
    conversions:number(metrics.conversions),conversionsValue:number(metrics.conversionsValue),
  };
}

export async function fetchGoogleAdsSpend(accessToken:string,customerId:string,from:string,to:string,loginCustomerId?:string|null) {
  const rows=await googleAdsSearch(accessToken,customerId,googleAdsSpendQuery(from,to),loginCustomerId);
  return rows.map(googleAdsInsightFromRow).filter((row):row is GoogleAdsInsightInput=>Boolean(row));
}

async function storedRefreshToken(userId:string) {
  const runtime=googleAdsRuntime();
  const integration=await getIntegrationCredentials(userId,'google_ads');
  if (!integration) throw new Error('Google Ads no está conectado.');
  if (!runtime.TOKEN_ENCRYPTION_KEY) throw new Error('Falta la clave de cifrado del servidor');
  return decryptToken(integration.encrypted_access_token,integration.token_iv,runtime.TOKEN_ENCRYPTION_KEY);
}

// Sincronización: el historial completo (importHistoryStart) al conectar, al cambiar de cuenta y una
// vez por día; entre medio, solo los últimos 30 días. La lista de cuentas se renueva con el historial
// completo, así cada actualización periódica gasta una sola operación del cupo de Google.
export async function syncGoogleAds(userId:string,options:{full?:boolean;accessToken?:string}={}) {
  const refreshToken=await storedRefreshToken(userId);
  await markSyncStarted(userId,'google_ads');
  try {
    const accessToken=options.accessToken||await refreshGoogleAdsAccessToken(refreshToken);
    const now=new Date();
    let selected=await getSelectedGoogleAdsAccount(userId);
    const lastFull=Date.parse(selected?.history_synced_at||'');
    const full=Boolean(options.full)||!selected||!Number.isFinite(lastFull)||now.getTime()-lastFull>=FULL_HISTORY_EVERY_MS;
    let accounts:number|null=null;
    if (full) {
      const found=await fetchGoogleAdsAccounts(accessToken);
      await upsertGoogleAdsAccounts(userId,found);
      accounts=found.length;
      selected=await getSelectedGoogleAdsAccount(userId);
    }
    if (!selected) {
      await markSyncCompleted(userId,'google_ads',0,0,1);
      return {accounts:accounts??0,campaigns:0,insights:0,account:null,full};
    }
    const accountId=selected.external_account_id;
    const today=dayInZone(selected.timezone_name,now);
    const fromDate=full?importHistoryStart(now).slice(0,10):addDays(today,-(GOOGLE_ADS_RECENT_DAYS-1));
    const insights=await fetchGoogleAdsSpend(accessToken,accountId,fromDate,today,selected.login_customer_id);
    await replaceGoogleAdsInsights(userId,accountId,insights,fromDate,full);
    const campaigns=new Set(insights.map(row=>row.campaignId)).size;
    await markSyncCompleted(userId,'google_ads',campaigns,insights.length,1);
    return {accounts:accounts??null,campaigns,insights:insights.length,account:accountId,full};
  } catch (error) {
    // Queda registrado el código de Google (nunca el token) y la persona ve un mensaje en castellano.
    console.error(JSON.stringify({level:'error',scope:'google-ads-sync',status:error instanceof GoogleAdsError?error.status:null,code:error instanceof GoogleAdsError?error.code:null,message:error instanceof Error?error.message:String(error)}));
    await markSyncFailed(userId,'google_ads',googleAdsErrorMessage(error));
    throw new Error(googleAdsErrorMessage(error));
  }
}

// Desconectar: se borra el refresh token en Rentia (lo importado queda) y, si se puede, se revoca en Google.
export async function disconnectGoogleAds(userId:string) {
  const refreshToken=await storedRefreshToken(userId).catch(()=>null);
  const disconnected=await disconnectIntegration(userId,'google_ads');
  const revoked=refreshToken?await revokeGoogleAdsToken(refreshToken):false;
  return {disconnected,revoked};
}
