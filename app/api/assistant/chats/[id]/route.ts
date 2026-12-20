import { deleteAssistantChat, readAssistantChat } from '../../../../../server/assistant';
import { HttpError, route } from '../../../../../server/http/route';

// Un chat con Renti. GET: sus mensajes. DELETE: lo borra para siempre. Solo los propios de esta tienda:
// el de otra persona (aunque sea del mismo equipo) o de otra tienda da 404. Con Renti apagado o sin
// permiso, leer da 404; borrar los propios se puede siempre.
const chatId=(url:URL)=>url.pathname.split('/').filter(Boolean).pop()||'';

export const GET=route({headers:{'cache-control':'no-store'}},async({user,url})=>{
  const chat=await readAssistantChat(user,chatId(url));
  if (!chat) throw new HttpError(404,'chat_not_found');
  return chat;
});

export const DELETE=route({origin:'same',headers:{'cache-control':'no-store'}},async({user,url})=>{
  if (!await deleteAssistantChat(user,chatId(url))) throw new HttpError(404,'chat_not_found');
  return {ok:true};
});
