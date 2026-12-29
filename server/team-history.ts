import { database } from '../db/client';
import { normalizePermissions, type Permissions } from '../lib/team-permissions';
import type { HistoryAction, HistoryEntry } from '../lib/team-history';

// Historial del equipo: quién invitó, cambió o quitó un acceso, y cuándo. Se guarda un año.
const YEAR=365*86_400_000;
type Input={action:HistoryAction;actor:string|null;name:string;email?:string|null;before?:Permissions|null;after?:Permissions|null};
export async function recordHistory(storeUserId:string,entry:Input,now=new Date()) {
  // Anotarlo nunca frena el cambio.
  try {
    await database().batch([
      database().prepare('INSERT INTO team_history (user_id,at,action,actor_name,target_name,target_email,before,after) VALUES (?,?,?,?,?,?,?::jsonb,?::jsonb)')
        .bind(storeUserId,now.toISOString(),entry.action,entry.actor,entry.name.slice(0,200),entry.email??null,entry.before?JSON.stringify(entry.before):null,entry.after?JSON.stringify(entry.after):null),
      database().prepare('DELETE FROM team_history WHERE user_id=? AND at<?').bind(storeUserId,new Date(now.getTime()-YEAR).toISOString()),
    ]);
  } catch(error) { console.error(JSON.stringify({tag:'rentia-error',path:'team-history',message:error instanceof Error?error.message:String(error)})); }
}
const perms=(value:unknown)=>normalizePermissions(typeof value==='string'?JSON.parse(value):value);
export async function listHistory(storeUserId:string,limit=100):Promise<HistoryEntry[]> {
  const rows=await database().prepare('SELECT id,at,action,actor_name,target_name,target_email,before,after FROM team_history WHERE user_id=? ORDER BY at DESC,id DESC LIMIT ?').bind(storeUserId,limit).all<Record<string,unknown>>();
  return rows.results.map(row=>({id:Number(row.id),at:String(row.at),action:row.action as HistoryAction,actor:row.actor_name?String(row.actor_name):null,name:String(row.target_name),email:row.target_email?String(row.target_email):null,before:perms(row.before),after:perms(row.after)}));
}
