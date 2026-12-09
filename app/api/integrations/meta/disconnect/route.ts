import { disconnectIntegration } from '../../../../../db/database';
import { route } from '../../../../../server/http/route';

// Desconectar Meta Ads desde el panel: Rentia deja de leer las campañas y borra el token guardado.
export const POST=route({access:'manager'},async({user})=>{
  const disconnected=await disconnectIntegration(user.id,'meta');
  return {ok:true,disconnected};
});
