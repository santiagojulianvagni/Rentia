import { cookies } from 'next/headers';
import { z } from 'zod';
import { normalizePermissions } from '../../../../lib/team-permissions';
import { VIEW_AS_COOKIE, VIEW_AS_SECONDS, writeViewAs } from '../../../../lib/view-as';
import { HttpError, route } from '../../../../server/http/route';
import { ownPermissions } from '../../../../server/team-permissions';

// «Ver como»: quien maneja el equipo mira Rentia con los permisos de otra persona, durante una hora o hasta salir. Es solo
// para mirar: el servidor rechaza cualquier cambio, y los permisos nunca pasan de los propios.
const Body=z.object({permissions:z.record(z.string(),z.enum(['none','view','edit'])),name:z.string().trim().min(1).max(60)});

export const POST=route({origin:'same',body:Body,invalidBody:'invalid_data'},async({user,body,url})=>{
  const mine=await ownPermissions({...user,role:user.realRole??user.role}),permissions=normalizePermissions(body.permissions);
  if(mine.equipo!=='edit') throw new HttpError(403,'forbidden');
  if(!permissions) throw new HttpError(400,'invalid_data');
  (await cookies()).set(VIEW_AS_COOKIE,writeViewAs({permissions,name:body.name}),{httpOnly:true,secure:url.protocol==='https:',sameSite:'lax',path:'/',maxAge:VIEW_AS_SECONDS});
  return {ok:true};
});

export const DELETE=route({origin:'same'},async()=>{
  (await cookies()).delete(VIEW_AS_COOKIE);
  return {ok:true};
});
