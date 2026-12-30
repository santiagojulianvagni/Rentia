import { z } from 'zod';
import { getAccount, getSettings, saveChannels } from '../../../db/database';
import { isMonotributista } from '../../../db/monotributo';
import { HttpError, route, validate } from '../../../server/http/route';

const ChannelsBody=z.object({channels:z.array(z.enum(['tiendanube','shopify','mercadolibre']))});

// monotributo: false = no es monotributista (el menú no muestra esa sección); null = todavía no lo dijo.
export const GET=route({},async({user})=>{
  const [settings,monotributo]=await Promise.all([getSettings(user.id),isMonotributista(user.id).catch(()=>null)]);
  return {settings,monotributo};
});

export const POST=route({access:'manager',body:z.object({type:z.string()}).loose(),invalidBody:'invalid_type'},async({user,body})=>{
  if (!await getAccount(user.id)) throw new HttpError(409,'account_required');
  if (body.type==='channels') await saveChannels(user.id,validate(ChannelsBody,body,'invalid_channels').channels);
  else throw new HttpError(400,'invalid_type');
  return {ok:true};
});
