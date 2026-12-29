import { after } from 'next/server';
import { HttpError, route } from '../../../../server/http/route';
import { invoiceInBackground, verifyArcaSettings } from '../../../../server/arca-invoicing';
import { warnPermissionWaiting } from '../../../../server/invoicing-daily';

// Comprueba con ARCA. Si ARCA no responde se dice, así la pantalla no se queda muda.
export const POST=route({access:'manager',origin:'same'},async({user})=>{
  const settings=await verifyArcaSettings(user.id).catch(error=>{console.error('arca-verify',error instanceof Error?error.message:error);throw new HttpError(502,'arca_unavailable');});
  if(settings?.status==='delegation_missing')after(()=>warnPermissionWaiting(user.id).then(()=>undefined,()=>undefined));
  if(settings?.status==='verified')after(()=>invoiceInBackground(user.id));
  return {settings};
});
