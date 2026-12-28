import { database } from './client';
import { MAX_SCENARIOS, ScenarioBody, type SavedScenario, type ScenarioData } from '../lib/simulator-scenarios';

export async function listScenarios(userId:string):Promise<SavedScenario[]> {
  const rows=await database().prepare('SELECT id,data,created_at FROM simulator_scenarios WHERE user_id=? ORDER BY id DESC').bind(userId).all<{id:number;data:unknown;created_at:string}>();
  return rows.results.flatMap(row=>{const parsed=ScenarioBody.safeParse(typeof row.data==='string'?JSON.parse(row.data):row.data);return parsed.success?[{...parsed.data,id:Number(row.id),savedAt:String(row.created_at)}]:[];});
}

// Se guardan en el orden en que llegan. false = no entran (hay un máximo por tienda).
export async function addScenarios(userId:string,list:ScenarioData[],by:string|null,now=new Date()) {
  const db=database(),count=await db.prepare('SELECT COUNT(*) AS total FROM simulator_scenarios WHERE user_id=?').bind(userId).first<{total:number}>();
  if(Number(count?.total||0)+list.length>MAX_SCENARIOS)return false;
  for(const data of list)await db.prepare('INSERT INTO simulator_scenarios (user_id,data,created_by,created_at) VALUES (?,CAST(? AS jsonb),?,?)').bind(userId,JSON.stringify(data),by,now.toISOString()).run();
  return true;
}

export async function deleteScenario(userId:string,id:number) {
  return Boolean(await database().prepare('DELETE FROM simulator_scenarios WHERE user_id=? AND id=? RETURNING id').bind(userId,id).first());
}
