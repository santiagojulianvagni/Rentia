import { z } from 'zod';
import { recordTermsFromRequest, termsStatusFor } from '../../../../db/terms';
import { TERMS_VERSION } from '../../../../lib/terms';
import { route } from '../../../../server/http/route';

// Aceptar los Términos y la Política de privacidad desde el panel. Cada persona acepta por sí
// misma (propietario, administrador o miembro), así que alcanza con tener sesión. Solo vale la
// versión vigente: si cambió mientras tenía el panel abierto, se le vuelve a mostrar.
const Body=z.object({version:z.literal(TERMS_VERSION),accept:z.literal(true)});

export const POST=route({origin:'same',body:Body,invalidBody:'invalid_terms'},async({user,request})=>{
  await recordTermsFromRequest(request,user,'panel');
  return {ok:true,terms:await termsStatusFor(user)};
});
