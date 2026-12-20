import { listAssistantChats } from '../../../../server/assistant';
import { route } from '../../../../server/http/route';

// Los chats con Renti de quien entra, en esta tienda: los 100 más recientes primero. Son privados:
// nadie más del equipo los ve. Con Renti apagado en la tienda, la lista viene vacía.
export const GET=route({headers:{'cache-control':'no-store'}},async({user})=>listAssistantChats(user));
