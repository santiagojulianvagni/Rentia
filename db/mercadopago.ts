import { database } from './client';
import { mercadoPagoReceivableDays, readSummary, type MpSummary } from '../lib/mercadopago-money';

// Mercado Pago de cada tienda (tabla mercadopago_accounts, migración 0059). Todo filtrado por la
// tienda (user_id). Los tokens llegan ya cifrados: acá nunca se ven en texto.

type Encrypted={encryptedToken:string;iv:string};
export type MercadoPagoRow={user_id:string;mp_user_id:string;encrypted_access_token:string;access_iv:string;encrypted_refresh_token:string;refresh_iv:string;expires_at:string;status:string;use_in_cashflow:number;summary_json:string|null;fetched_at:string|null;attempted_at:string|null;last_error:string|null;connected_at:string;live_mode:number};

// Conectar (o volver a conectar). Si cambia la cuenta de Mercado Pago, se borra la foto anterior.
export async function saveMercadoPagoConnection(input:{userId:string;mpUserId:string;access:Encrypted;refresh:Encrypted;scopes:string;liveMode:boolean;expiresAt:string},now=new Date()) {
  const stamp=now.toISOString();
  await database().prepare(`INSERT INTO mercadopago_accounts (user_id,mp_user_id,encrypted_access_token,access_iv,encrypted_refresh_token,refresh_iv,scopes,live_mode,expires_at,status,connected_at,updated_at,token_refreshed_at)
    VALUES (?,?,?,?,?,?,?,?,?,'connected',?,?,?)
    ON CONFLICT(user_id) DO UPDATE SET
      summary_json=CASE WHEN mercadopago_accounts.mp_user_id=excluded.mp_user_id THEN mercadopago_accounts.summary_json ELSE NULL END,
      fetched_at=CASE WHEN mercadopago_accounts.mp_user_id=excluded.mp_user_id THEN mercadopago_accounts.fetched_at ELSE NULL END,
      mp_user_id=excluded.mp_user_id,encrypted_access_token=excluded.encrypted_access_token,access_iv=excluded.access_iv,
      encrypted_refresh_token=excluded.encrypted_refresh_token,refresh_iv=excluded.refresh_iv,scopes=excluded.scopes,live_mode=excluded.live_mode,
      expires_at=excluded.expires_at,status='connected',attempted_at=NULL,last_error=NULL,connected_at=excluded.connected_at,updated_at=excluded.updated_at,token_refreshed_at=excluded.token_refreshed_at`)
    .bind(input.userId,input.mpUserId,input.access.encryptedToken,input.access.iv,input.refresh.encryptedToken,input.refresh.iv,input.scopes,input.liveMode?1:0,input.expiresAt,stamp,stamp,stamp).run();
}

export async function getMercadoPagoRow(userId:string) {
  return database().prepare('SELECT user_id,mp_user_id,encrypted_access_token,access_iv,encrypted_refresh_token,refresh_iv,expires_at,status,use_in_cashflow,summary_json,fetched_at,attempted_at,last_error,connected_at,live_mode FROM mercadopago_accounts WHERE user_id=?')
    .bind(userId).first<MercadoPagoRow>();
}

// Tokens nuevos después de renovarlos (el refresh token también cambia). Solo si en la tabla sigue el
// refresh token que se usó (previousRefresh): si otra renovación ganó o la tienda volvió a conectar en el
// medio, no pisa los tokens nuevos. Devuelve si guardó.
export async function saveMercadoPagoTokens(userId:string,input:{access:Encrypted;refresh:Encrypted;expiresAt:string},now=new Date(),previousRefresh?:string) {
  const stamp=now.toISOString();
  const row=await database().prepare(`UPDATE mercadopago_accounts SET encrypted_access_token=?,access_iv=?,encrypted_refresh_token=?,refresh_iv=?,expires_at=?,token_refreshed_at=?,updated_at=?,status='connected' WHERE user_id=?${previousRefresh===undefined?'':' AND encrypted_refresh_token=?'} RETURNING user_id`)
    .bind(input.access.encryptedToken,input.access.iv,input.refresh.encryptedToken,input.refresh.iv,input.expiresAt,stamp,stamp,userId,...(previousRefresh===undefined?[]:[previousRefresh])).first();
  return Boolean(row);
}

// Mercado Pago rechazó el permiso: hay que volver a conectar (los datos guardados quedan). Con
// expectedRefresh, solo si los tokens siguen siendo los que fallaron. Devuelve si marcó.
export async function markMercadoPagoReauthorize(userId:string,now=new Date(),expectedRefresh?:string) {
  const row=await database().prepare(`UPDATE mercadopago_accounts SET status='reauthorize',last_error='reauthorize',updated_at=? WHERE user_id=?${expectedRefresh===undefined?'':' AND encrypted_refresh_token=?'} RETURNING user_id`)
    .bind(now.toISOString(),userId,...(expectedRefresh===undefined?[]:[expectedRefresh])).first();
  return Boolean(row);
}

// Espera mínima entre actualizaciones a pedido, en un solo paso: dos pedidos juntos no consultan dos veces.
export const MP_REFRESH_COOLDOWN_SECONDS=5*60;
export async function claimMercadoPagoRefresh(userId:string,now=new Date(),cooldownSeconds=MP_REFRESH_COOLDOWN_SECONDS) {
  const before=new Date(now.getTime()-cooldownSeconds*1000).toISOString();
  const row=await database().prepare("UPDATE mercadopago_accounts SET attempted_at=? WHERE user_id=? AND status='connected' AND (attempted_at IS NULL OR attempted_at<?) RETURNING user_id")
    .bind(now.toISOString(),userId,before).first<{user_id:string}>();
  return Boolean(row);
}

export async function saveMercadoPagoSummary(userId:string,summary:MpSummary,now=new Date()) {
  await database().prepare('UPDATE mercadopago_accounts SET summary_json=?,fetched_at=?,last_error=NULL,updated_at=? WHERE user_id=?')
    .bind(JSON.stringify(summary),now.toISOString(),now.toISOString(),userId).run();
}

export async function saveMercadoPagoError(userId:string,code:string,now=new Date()) {
  await database().prepare('UPDATE mercadopago_accounts SET last_error=?,updated_at=? WHERE user_id=?').bind(code.slice(0,60),now.toISOString(),userId).run();
}

export async function setMercadoPagoCashflow(userId:string,enabled:boolean,now=new Date()) {
  const row=await database().prepare('UPDATE mercadopago_accounts SET use_in_cashflow=?,updated_at=? WHERE user_id=? RETURNING user_id').bind(enabled?1:0,now.toISOString(),userId).first<{user_id:string}>();
  return Boolean(row);
}

// Desconectar: se borra todo (tokens y foto). Rentia deja de leer la cuenta.
export async function deleteMercadoPagoConnection(userId:string) {
  const row=await database().prepare('DELETE FROM mercadopago_accounts WHERE user_id=? RETURNING user_id').bind(userId).first<{user_id:string}>();
  return Boolean(row);
}

// Tarea diaria: primero las que vencen pronto, después las fotos más viejas.
export async function mercadoPagoTokensToRenew(before:string,limit=50) {
  const rows=await database().prepare("SELECT user_id FROM mercadopago_accounts WHERE status='connected' AND expires_at<=? ORDER BY expires_at LIMIT ?").bind(before,limit).all<{user_id:string}>();
  return rows.results.map(row=>row.user_id);
}
export async function mercadoPagoAccountsToRefresh(staleBefore:string,limit=20) {
  const rows=await database().prepare("SELECT user_id FROM mercadopago_accounts WHERE status='connected' AND (fetched_at IS NULL OR fetched_at<?) ORDER BY fetched_at NULLS FIRST LIMIT ?").bind(staleBefore,limit).all<{user_id:string}>();
  return rows.results.map(row=>row.user_id);
}

// Lo que ve el panel: nunca los tokens.
export async function getMercadoPagoView(userId:string) {
  const row=await getMercadoPagoRow(userId);
  if(!row)return null;
  return {status:row.status as 'connected'|'reauthorize',mpUserId:row.mp_user_id,connectedAt:row.connected_at,useInCashflow:Number(row.use_in_cashflow)===1,
    fetchedAt:row.fetched_at,attemptedAt:row.attempted_at,error:row.last_error,expiresAt:row.expires_at,liveMode:Number(row.live_mode)===1,summary:readSummary(row.summary_json)};
}

// Para la plata por cobrar del Cashflow: solo si está conectada, con foto y con la opción prendida.
export async function getMercadoPagoReceivables(userId:string,today:string) {
  const row=await database().prepare("SELECT summary_json,fetched_at FROM mercadopago_accounts WHERE user_id=? AND status='connected' AND use_in_cashflow=1 AND summary_json IS NOT NULL")
    .bind(userId).first<{summary_json:string;fetched_at:string}>();
  const summary=readSummary(row?.summary_json);
  if(!row||!summary)return null;
  const days=mercadoPagoReceivableDays(summary,today);
  return {days,amount:Math.round(days.reduce((sum,day)=>sum+day.amount,0)*100)/100,updatedAt:row.fetched_at};
}
