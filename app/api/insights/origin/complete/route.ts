import { completeTiendanubeOrigins } from '../../../../../lib/tiendanube';
import { HttpError, route } from '../../../../../server/http/route';

export const maxDuration=60;

// Busca en Tiendanube por dónde llegaron las compras viejas (Valor por origen). Trabaja de a tandas: el
// panel la llama hasta que no queda ninguna. Solo completa ese dato; la venta y sus costos no cambian.
export const POST=route({access:'manager',origin:'same'},async({user})=>{
  try { return {ok:true,...await completeTiendanubeOrigins(user.id)}; }
  catch(error) {
    if(error instanceof Error&&error.message==='tiendanube_not_connected')throw new HttpError(409,'tiendanube_not_connected');
    throw error;
  }
});
