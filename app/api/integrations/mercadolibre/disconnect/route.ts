import { disconnectIntegration } from '../../../../../db/database';
import { route } from '../../../../../server/http/route';

// Desconectar Mercado Libre desde el panel: Rentia deja de leer ventas y publicaciones y borra el
// permiso guardado. Lo que ya se importó queda en la cuenta.
export const POST=route({access:'manager'},async({user})=>{
  const disconnected=await disconnectIntegration(user.id,'mercadolibre');
  return {ok:true,disconnected};
});
