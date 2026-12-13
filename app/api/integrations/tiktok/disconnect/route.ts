import { disconnectIntegration } from '../../../../../db/database';
import { route } from '../../../../../server/http/route';

// Desconectar TikTok Ads desde el panel: Rentia deja de leer las campañas y borra el token guardado.
// Lo ya importado queda, igual que con Meta.
export const POST=route({access:'manager'},async({user})=>{
  const disconnected=await disconnectIntegration(user.id,'tiktok');
  return {ok:true,disconnected};
});
