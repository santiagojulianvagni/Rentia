import { z } from 'zod';
import { getMercadoPagoView, MP_REFRESH_COOLDOWN_SECONDS, setMercadoPagoCashflow } from '../../../db/mercadopago';
import { mercadoPagoConnectConfigured } from '../../../lib/mercadopago-oauth';
import { refreshMercadoPagoOnDemand } from '../../../server/mercadopago-sync';
import { HttpError, route } from '../../../server/http/route';

// Mercado Pago de la tienda en el panel (área Finanzas): la foto guardada (GET), «Actualizar ahora»
// con espera mínima y la opción de sumarlo a la plata por cobrar del Cashflow (POST).
const view=async(userId:string)=>{
  const connection=await getMercadoPagoView(userId);
  return {available:mercadoPagoConnectConfigured(),cooldownSeconds:MP_REFRESH_COOLDOWN_SECONDS,connection};
};

export const GET=route({},async({user})=>view(user.id));

const Body=z.discriminatedUnion('action',[
  z.object({action:z.literal('refresh')}),
  z.object({action:z.literal('cashflow'),enabled:z.boolean()}),
]);

export const POST=route({origin:'same',body:Body,invalidBody:'invalid_action'},async({user,body})=>{
  if(body.action==='cashflow'){
    if(!await setMercadoPagoCashflow(user.id,body.enabled))throw new HttpError(409,'not_connected');
    return {ok:true,...await view(user.id)};
  }
  const result=await refreshMercadoPagoOnDemand(user.id);
  if(!result.ok&&result.error==='too_soon')throw new HttpError(429,'too_soon');
  if(!result.ok&&result.error==='not_connected')throw new HttpError(409,'not_connected');
  return {ok:result.ok,error:result.ok?null:result.error,...await view(user.id)};
});
