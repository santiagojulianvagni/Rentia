import { z } from 'zod';
import { canManageRentia } from '../../../../lib/session';
import { assistantSwitch, setAssistantEnabled } from '../../../../server/assistant';
import { HttpError, route } from '../../../../server/http/route';

// Renti con IA en esta tienda. GET: si existe para la tienda, si está prendido y si quien entra lo puede cambiar.
// POST: prenderlo o apagarlo. Solo el propietario o un administrador: es el consentimiento de la tienda.
const Body=z.object({enabled:z.boolean()});

export const GET=route({headers:{'cache-control':'no-store'}},async({user})=>assistantSwitch(user));

export const POST=route({access:'manager',origin:'same',body:Body,invalidBody:'invalid_data'},async({user,body})=>{
  if (!canManageRentia(user)) throw new HttpError(403,'forbidden');
  const result=await setAssistantEnabled(user,body.enabled);
  if (!result.ok) throw new HttpError(403,result.error);
  return {ok:true,enabled:result.enabled};
});
