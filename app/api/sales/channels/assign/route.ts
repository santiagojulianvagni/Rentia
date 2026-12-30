import { z } from 'zod';
import { assignLooseDays, channelById } from '../../../../../db/own-channels';
import { HttpError, route } from '../../../../../server/http/route';

// Pasa a un canal los días que se cargaron antes de que existieran los canales.
export const POST=route({access:'manager',origin:'same',body:z.object({id:z.number().int().positive()}),invalidBody:'invalid_channel'},async({user,body})=>{
  if(!await channelById(user.id,body.id)) throw new HttpError(404,'channel_not_found');
  return assignLooseDays(user.id,body.id);
});
