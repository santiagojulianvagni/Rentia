import { permissionsFor } from '../../../server/team-permissions';
import { currentUser } from '@clerk/nextjs/server';
import { z } from 'zod';
import { getAccount, saveAccount } from '../../../db/database';
import { HttpError, route } from '../../../server/http/route';
import { termsStatusFor } from '../../../db/terms';

// Mismos topes que al crear la tienda.
const AccountBody=z.object({
  name:z.string().trim().min(1).max(200),
  store:z.string().trim().min(1).max(200),
  email:z.string().trim().toLowerCase().max(254).includes('@'),
});

// Con los permisos por área de quien entra: el panel muestra solo lo que puede ver.
// viewAs: a quién se está mirando en «Ver como».
export const GET=route({},async({user})=>({user,viewAs:user.viewAs?{name:user.viewAsName||''}:null,permissions:await permissionsFor(user),account:await getAccount(user.id),terms:await termsStatusFor(user)}));

// El email de la cuenta es el del propietario: a esa dirección van los avisos y con ella se
// reconecta la tienda. Solo el propietario lo puede cambiar, y solo por un email que tenga
// verificado en su usuario.
export const POST=route({access:'manager',body:AccountBody,invalidBody:'invalid_data'},async({user,body})=>{
  const current=await getAccount(user.id);
  if (current?.email?.toLowerCase()!==body.email) {
    if (user.role!=='owner') throw new HttpError(403,'owner_only');
    if (user.authProvider!=='clerk') throw new HttpError(409,'email_change_unavailable');
    const clerkUser=await currentUser();
    const verified=clerkUser?.id===user.clerkUserId&&clerkUser?.emailAddresses.some(item=>item.emailAddress.toLowerCase()===body.email&&item.verification?.status==='verified');
    if (!verified) throw new HttpError(400,'email_not_verified');
  }
  await saveAccount({userId:user.id,email:body.email,name:body.name,store:body.store});
  return {ok:true};
});
