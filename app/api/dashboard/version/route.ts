import { getDashboardVersion } from '../../../../db/database';
import { route } from '../../../../server/http/route';

// Consulta liviana: el panel solo recalcula el resumen cuando esta versión cambia. "build" es la versión
// de Rentia publicada: si la pestaña tiene otra, se actualiza.
export const GET=route({},async({user})=>({version:await getDashboardVersion(user.id),build:process.env.RENTIA_BUILD||null}));
