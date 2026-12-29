import { refreshMercadoPagoOnDemand } from '../../../../../server/mercadopago-sync';
import { HttpError, route } from '../../../../../server/http/route';

// «Actualizar» de Mercado Pago en Integraciones (área Configuración). No devuelve la plata: quien maneja las
// conexiones puede no tener permiso para ver Finanzas.
export const POST=route({access:'manager',origin:'same'},async({user})=>{
  const result=await refreshMercadoPagoOnDemand(user.id);
  if(!result.ok&&result.error==='too_soon')throw new HttpError(429,'too_soon');
  if(!result.ok&&result.error==='not_connected')throw new HttpError(409,'not_connected');
  return {ok:result.ok,error:result.ok?null:result.error};
});
