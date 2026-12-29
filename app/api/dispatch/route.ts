import { z } from 'zod';
import { markDispatchDone, saveDispatchSettings } from '../../../db/dispatch';
import { DISPATCH_DAYS } from '../../../lib/store-dispatch';
import { dispatchView } from '../../../server/dispatch-view';
import { HttpError, route } from '../../../server/http/route';

export const dynamic='force-dynamic';
const headers={'cache-control':'no-store'};

export const GET=route({headers},async({user})=>Response.json(await dispatchView(user.id),{headers}));

const Body=z.union([
  z.object({days:z.number().refine(value=>(DISPATCH_DAYS as readonly number[]).includes(value))}).strict(),
  z.object({mail:z.boolean()}).strict(),
  z.object({tips:z.array(z.string().min(1).max(200)).max(40)}).strict(),
  z.object({channel:z.enum(['tiendanube','shopify','mercadolibre']),orderId:z.string().min(1).max(120),done:z.boolean()}).strict(),
]);
export const POST=route({access:'manager',origin:'same',body:Body,invalidBody:'invalid_dispatch'},async({user,body})=>{
  if('orderId' in body) {
    if(!await markDispatchDone(user.id,body.channel,body.orderId,body.done)) throw new HttpError(404,'order_not_found');
    return {ok:true};
  }
  return {settings:await saveDispatchSettings(user.id,body)};
});
