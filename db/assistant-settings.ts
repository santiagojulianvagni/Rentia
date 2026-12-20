import { database } from './client';

// Renti con IA prendido o apagado por tienda (accounts.ai_enabled). Sin cuenta, apagado: no hay nada que mandar.
export async function getAiEnabled(userId:string) {
  const row=await database().prepare('SELECT ai_enabled FROM accounts WHERE user_id=?').bind(userId).first<{ai_enabled:boolean|number|null}>();
  return row?.ai_enabled===true||row?.ai_enabled===1;
}

// Guarda quién y cuándo lo cambió (el booleano viaja como 1/0, ver db/client). Al apagarlo se borran,
// en la misma transacción, los avisos de «Renti te avisa» guardados de la tienda (los de hoy y los anteriores).
export async function setAiEnabled(userId:string,enabled:boolean,by:string) {
  const db=database();
  const update=db.prepare('UPDATE accounts SET ai_enabled=(CAST(? AS INTEGER)=1),ai_updated_at=?,ai_updated_by=? WHERE user_id=?').bind(enabled,new Date().toISOString(),by.slice(0,254),userId);
  await db.batch(enabled?[update]:[update,db.prepare('DELETE FROM ai_daily_alerts WHERE user_id=?').bind(userId)]);
}
