import { route } from '../../../../../server/http/route';
import { disconnectGoogleAds } from '../../../../../lib/google-ads';

// Desconectar Google Ads desde el panel: Rentia deja de leer las campañas, borra el token guardado y
// le avisa a Google que revoque el permiso (si eso falla, el token igual queda borrado en Rentia).
// Lo ya importado queda, igual que con Meta y TikTok.
export const POST=route({access:'manager'},async({user})=>{
  const {disconnected}=await disconnectGoogleAds(user.id);
  return {ok:true,disconnected};
});
