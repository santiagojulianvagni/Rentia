import { randomUUID } from 'node:crypto';
import { database } from './client';

// Historial de chats de Renti (tablas ai_chats y ai_chat_messages, migración 0048). Cada chat es de una
// persona dentro de una tienda: todas las consultas filtran por la tienda (user_id) Y la persona
// (person_key), así nadie más del equipo lo puede leer ni borrar, ni el propietario.
export const CHAT_TOPICS=['rentabilidad','publicidad','productos','caja'] as const;
export type ChatTopic=typeof CHAT_TOPICS[number];
export const MAX_CHATS_PER_PERSON=100;
export const MAX_CHAT_MESSAGES=200;
export const MAX_CHAT_TITLE=80;

export type ChatOwner={storeUserId:string;personKey:string};
export type ChatSummary={id:string;title:string;topic:ChatTopic|null;updatedAt:string};
export type ChatMessage={role:'you'|'rentia';text:string;createdAt:string};
export type ChatInfo=ChatSummary&{messages:number};

export const chatTopic=(value:unknown):ChatTopic|null=>typeof value==='string'&&(CHAT_TOPICS as readonly string[]).includes(value)?value as ChatTopic:null;
// Los ids son UUID: cualquier otra cosa no existe (y no llega a la base).
export const validChatId=(value:unknown):value is string=>typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

// Título del chat: la primera pregunta en una sola línea, recortada a ~80 caracteres.
export function chatTitle(question:string) {
  const line=question.replace(/\s+/g,' ').trim();
  return line.length<=MAX_CHAT_TITLE?line:`${line.slice(0,MAX_CHAT_TITLE-1).trimEnd()}…`;
}

type ChatRow={id:string;title:string;topic:string|null;updated_at:string};
const summary=(row:ChatRow):ChatSummary=>({id:row.id,title:row.title,topic:chatTopic(row.topic),updatedAt:row.updated_at});

export async function listChats(owner:ChatOwner,limit=MAX_CHATS_PER_PERSON) {
  const {results}=await database().prepare('SELECT id,title,topic,updated_at FROM ai_chats WHERE user_id=? AND person_key=? ORDER BY updated_at DESC, created_at DESC LIMIT ?')
    .bind(owner.storeUserId,owner.personKey,Math.min(limit,MAX_CHATS_PER_PERSON)).all<ChatRow>();
  return results.map(summary);
}

export async function getChat(owner:ChatOwner,id:string):Promise<ChatInfo|null> {
  if (!validChatId(id)) return null;
  const row=await database().prepare('SELECT c.id,c.title,c.topic,c.updated_at,(SELECT COUNT(*) FROM ai_chat_messages m WHERE m.chat_id=c.id) AS messages FROM ai_chats c WHERE c.id=? AND c.user_id=? AND c.person_key=?')
    .bind(id,owner.storeUserId,owner.personKey).first<ChatRow&{messages:number|string}>();
  return row?{...summary(row),messages:Number(row.messages||0)}:null;
}

// Mensajes de un chat propio, en orden. null si no existe o es de otra persona.
export async function chatMessages(owner:ChatOwner,id:string,last?:number):Promise<ChatMessage[]|null> {
  if (!await getChat(owner,id)) return null;
  const sql=last
    ?'SELECT role,text,created_at FROM (SELECT id,role,text,created_at FROM ai_chat_messages WHERE chat_id=? ORDER BY id DESC LIMIT ?) recent ORDER BY id'
    :'SELECT role,text,created_at FROM ai_chat_messages WHERE chat_id=? ORDER BY id';
  const statement=database().prepare(sql);
  const {results}=await (last?statement.bind(id,last):statement.bind(id)).all<{role:'you'|'rentia';text:string;created_at:string}>();
  return results.map(row=>({role:row.role,text:row.text,createdAt:row.created_at}));
}

export async function deleteChat(owner:ChatOwner,id:string) {
  if (!validChatId(id)) return false;
  return Boolean(await database().prepare('DELETE FROM ai_chats WHERE id=? AND user_id=? AND person_key=? RETURNING id').bind(id,owner.storeUserId,owner.personKey).first());
}

// Guarda la pregunta y la respuesta juntas (solo cuando Renti respondió). Sin chatId crea el chat y
// borra los más viejos de la persona pasados los 100. Si el chat ya no existe, o si mientras tanto se
// apagó Renti en la tienda, no guarda nada y devuelve null.
export async function saveExchange(owner:ChatOwner,input:{chatId:string|null;title:string;topic:ChatTopic|null;question:string;answer:string;now?:Date}):Promise<{id:string}|null> {
  const db=database(),stamp=(input.now??new Date()).toISOString();
  const id=input.chatId??randomUUID();
  const enabled='EXISTS (SELECT 1 FROM accounts WHERE accounts.user_id=? AND accounts.ai_enabled)';
  // Un solo pedido: los dos mensajes entran solo si se tocó el chat (es de esta persona, no está
  // lleno y Renti sigue prendido en la tienda).
  const messages='INSERT INTO ai_chat_messages (chat_id,role,text,created_at) SELECT chat.id,turn.role,turn.text,? FROM chat,(VALUES (1,\'you\',CAST(? AS TEXT)),(2,\'rentia\',CAST(? AS TEXT))) AS turn(n,role,text) ORDER BY turn.n RETURNING chat_id';
  const save=input.chatId
    ?db.prepare(`WITH chat AS (UPDATE ai_chats SET updated_at=? WHERE id=? AND user_id=? AND person_key=? AND ${enabled} AND (SELECT COUNT(*) FROM ai_chat_messages WHERE chat_id=?)<=? RETURNING id) ${messages}`)
      .bind(stamp,id,owner.storeUserId,owner.personKey,owner.storeUserId,id,MAX_CHAT_MESSAGES-2,stamp,input.question,input.answer)
    :db.prepare(`WITH chat AS (INSERT INTO ai_chats (id,user_id,person_key,title,topic,created_at,updated_at) SELECT CAST(? AS TEXT),CAST(? AS TEXT),CAST(? AS TEXT),CAST(? AS TEXT),CAST(? AS TEXT),CAST(? AS TEXT),CAST(? AS TEXT) WHERE ${enabled} RETURNING id) ${messages}`)
      .bind(id,owner.storeUserId,owner.personKey,input.title,input.topic,stamp,stamp,owner.storeUserId,stamp,input.question,input.answer);
  // En un chat existente, primero se traba su fila: dos respuestas que se guardan a la vez van una
  // detrás de la otra, y la segunda ya cuenta los mensajes de la primera (no pasa de 200).
  const statements=input.chatId?[db.prepare('SELECT id FROM ai_chats WHERE id=? AND user_id=? AND person_key=? FOR UPDATE').bind(id,owner.storeUserId,owner.personKey),save]:[save];
  // Hasta 100 chats por persona en la tienda: se borran los que llevan más tiempo sin usarse.
  if (!input.chatId) statements.push(db.prepare('DELETE FROM ai_chats WHERE user_id=? AND person_key=? AND id NOT IN (SELECT id FROM ai_chats WHERE user_id=? AND person_key=? ORDER BY updated_at DESC, created_at DESC LIMIT ?)')
    .bind(owner.storeUserId,owner.personKey,owner.storeUserId,owner.personKey,MAX_CHATS_PER_PERSON));
  const results=await db.batch(statements);
  return results[input.chatId?1:0].results.length?{id}:null;
}

// Limpieza diaria: chats sin usar desde la fecha (los mensajes se borran con el chat).
export async function pruneOldChats(before:string) {
  return (await database().prepare('DELETE FROM ai_chats WHERE updated_at<?').bind(before).run()).meta.changes;
}
