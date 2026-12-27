import { database } from './client';

// Borradores (uno por persona) y plantillas (de la tienda) del lanzador de anuncios.
type Key={userId:string;kind:'draft'|'template';personKey:string;name:string};
export async function saveAds(key:Key,data:string,now=new Date()) {
  const row=await database().prepare(`INSERT INTO ad_saved (user_id,kind,person_key,name,data,updated_at) VALUES (?,?,?,?,?,?)
    ON CONFLICT(user_id,kind,person_key,name) DO UPDATE SET data=excluded.data,updated_at=excluded.updated_at RETURNING id`)
    .bind(key.userId,key.kind,key.personKey,key.name,data,now.toISOString()).first<{id:number}>();
  return Number(row?.id||0);
}
export async function countTemplates(userId:string,except:string) {
  const row=await database().prepare("SELECT COUNT(*) AS n FROM ad_saved WHERE user_id=? AND kind='template' AND name<>?").bind(userId,except).first<{n:number}>();
  return Number(row?.n||0);
}
export async function readSavedAds(userId:string,personKey:string) {
  const rows=await database().prepare("SELECT id,kind,name,data,updated_at FROM ad_saved WHERE user_id=? AND (kind='template' OR person_key=?) ORDER BY name").bind(userId,personKey).all<{id:number;kind:Key['kind'];name:string;data:string;updated_at:string}>();
  return rows.results.map(row=>({id:Number(row.id),kind:row.kind,name:row.name,data:row.data,at:row.updated_at}));
}
export async function deleteDraft(userId:string,personKey:string) {
  await database().prepare("DELETE FROM ad_saved WHERE user_id=? AND kind='draft' AND person_key=?").bind(userId,personKey).run();
}
export async function deleteTemplate(userId:string,id:number) {
  await database().prepare("DELETE FROM ad_saved WHERE user_id=? AND kind='template' AND id=?").bind(userId,id).run();
}
