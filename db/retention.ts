import { database } from './client';
import { argentinaDay } from '../lib/local-date';
import { pruneOldChats } from './assistant-chats';

// Borrado automático de datos viejos. Corre una vez por día (app/api/cron/retention) y cada regla
// devuelve cuántas filas cambió. Los plazos son los que dicen la Política de privacidad y los Términos.
export const RETENTION={
  cartContactDays:90,     // contacto de carritos abandonados (todas las tiendas, conectadas o no)
  webhookEventDays:30,    // avisos de todas las plataformas
  errorReportDays:90,     // registros de errores (desde la última vez que pasó)
  aiAlertDays:30,         // "Renti te avisa"
  aiUsageMonths:13,       // uso de Renti (cantidad de preguntas y costo, sin el texto)
  aiChatDays:90,          // chats con Renti (desde la última pregunta del chat)
  adDraftDays:90,         // borradores de anuncios sin terminar (desde el último cambio)
  requestDays:3*365,      // pedidos de arrepentimiento y de privacidad
};

const DAY=24*60*60*1000;
const before=(now:number,days:number)=>new Date(now-days*DAY).toISOString();
const changes=(result:{meta:{changes:number}})=>Number(result.meta.changes||0);

// 1. El contacto (nombre, mail, teléfono y link) de un carrito se borra a los 90 días; el resumen queda.
export async function clearOldCartContacts(now=Date.now()) {
  return changes(await database().prepare('UPDATE abandoned_checkouts SET contact_encrypted=NULL,contact_iv=NULL WHERE contact_encrypted IS NOT NULL AND created_at<?')
    .bind(before(now,RETENTION.cartContactDays)).run());
}

// 2. Avisos de cualquier plataforma: los resueltos (procesados, descartados o fallidos) a los 30 días
// de su último cambio, y cualquier aviso a los 30 días de recibido, aunque siga pendiente, trabado,
// reintentándose o sin tienda. Las ventas que traían se recuperan igual con la actualización periódica.
export async function pruneWebhookEvents(now=Date.now()) {
  const cutoff=before(now,RETENTION.webhookEventDays);
  return changes(await database().prepare("DELETE FROM webhook_events WHERE (status IN ('processed','ignored','failed') AND updated_at<?) OR received_at<?")
    .bind(cutoff,cutoff).run());
}

// 3. Errores que no volvieron a pasar en 90 días.
export async function pruneErrorReports(now=Date.now()) {
  return changes(await database().prepare('DELETE FROM error_reports WHERE last_seen_at<?').bind(before(now,RETENTION.errorReportDays)).run());
}

// 4. Renti: los avisos del día solo se muestran el mismo día; el uso se guarda 13 meses (el tope mensual
// solo mira el mes en curso). Los días son de Argentina (AAAA-MM-DD). Los chats se borran a los 90 días
// sin usarse, con sus mensajes, aunque Renti esté apagado en la tienda.
export async function pruneAssistantData(now=Date.now()) {
  const alertsBefore=argentinaDay(before(now,RETENTION.aiAlertDays));
  const usage=new Date(now);usage.setUTCMonth(usage.getUTCMonth()-RETENTION.aiUsageMonths);
  const alerts=changes(await database().prepare('DELETE FROM ai_daily_alerts WHERE day<?').bind(alertsBefore).run());
  const usageRows=changes(await database().prepare('DELETE FROM ai_usage WHERE day<?').bind(argentinaDay(usage.toISOString())).run());
  const chats=await pruneOldChats(before(now,RETENTION.aiChatDays));
  return {alerts,usage:usageRows,chats};
}

// 5. Sesiones, permisos a medio conectar e instalaciones en espera que ya vencieron.
export async function pruneExpiredAccess(now=Date.now()) {
  const stamp=new Date(now).toISOString();
  const sessions=changes(await database().prepare('DELETE FROM app_sessions WHERE expires_at<?').bind(stamp).run());
  const oauthStates=changes(await database().prepare('DELETE FROM oauth_states WHERE expires_at<?').bind(stamp).run());
  const pendingInstalls=changes(await database().prepare('DELETE FROM pending_installs WHERE expires_at<?').bind(stamp).run());
  return {sessions,oauthStates,pendingInstalls};
}

// 6. Pedidos de arrepentimiento y de privacidad: se guardan 3 años como constancia.
export async function pruneOldRequests(now=Date.now()) {
  const cutoff=before(now,RETENTION.requestDays);
  const withdrawals=changes(await database().prepare('DELETE FROM withdrawal_requests WHERE created_at<?').bind(cutoff).run());
  const privacy=changes(await database().prepare('DELETE FROM privacy_requests WHERE received_at<?').bind(cutoff).run());
  return {withdrawals,privacy};
}

// 7. Borradores de anuncios que nadie tocó en 90 días. Las plantillas quedan hasta que las borren.
export async function pruneAdDrafts(now=Date.now()) {
  return changes(await database().prepare("DELETE FROM ad_saved WHERE kind='draft' AND updated_at<?").bind(before(now,RETENTION.adDraftDays)).run());
}

// Todas las reglas; si una falla, las demás corren igual.
export async function runRetention(now=Date.now()) {
  const run=async<T>(name:string,work:()=>Promise<T>)=>{
    try { return await work(); }
    catch { return {error:`${name}_failed`}; }
  };
  return {
    cartContacts:await run('cart_contacts',()=>clearOldCartContacts(now)),
    webhookEvents:await run('webhook_events',()=>pruneWebhookEvents(now)),
    errorReports:await run('error_reports',()=>pruneErrorReports(now)),
    assistant:await run('assistant',()=>pruneAssistantData(now)),
    expired:await run('expired_access',()=>pruneExpiredAccess(now)),
    requests:await run('requests',()=>pruneOldRequests(now)),
    adDrafts:await run('ad_drafts',()=>pruneAdDrafts(now)),
  };
}
