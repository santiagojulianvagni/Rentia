import { route } from '../../../../../server/http/route';
import { tiendanubeAppsAdminUrl } from '../../../../../lib/tiendanube';

// Tiendanube se desconecta desinstalando la app desde el Administrador Nube; esto devuelve el link a esa pantalla.
export const GET=route({access:'manager'},async({user})=>{
  return {url:await tiendanubeAppsAdminUrl(user.id)};
});
