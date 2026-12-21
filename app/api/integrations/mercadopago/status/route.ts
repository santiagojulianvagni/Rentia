import { getMercadoPagoRow } from '../../../../../db/mercadopago';
import { mercadoPagoConnectConfigured } from '../../../../../lib/mercadopago-oauth';
import { route } from '../../../../../server/http/route';

// Estado de la conexión para la tarjeta de Integraciones (área Configuración, como el resto de las
// conexiones): si se puede conectar y si está conectada. Sin la plata ni los tokens: así quien maneja
// las conexiones puede conectar Mercado Pago aunque no tenga permiso para ver Finanzas.
export const GET=route({},async({user})=>{
  const row=await getMercadoPagoRow(user.id);
  return {available:mercadoPagoConnectConfigured(),connection:row?{status:row.status as 'connected'|'reauthorize',mpUserId:row.mp_user_id,fetchedAt:row.fetched_at}:null};
});
