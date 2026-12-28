import { z } from 'zod';
import { setMercadoPagoCashflow } from '../../../db/mercadopago';
import { continueMercadoPagoHistory, refreshMercadoPagoOnDemand } from '../../../server/mercadopago-sync';
import { mercadoPagoPanel } from '../../../server/mercadopago-view';
import { HttpError, route } from '../../../server/http/route';

// Mercado Pago de la tienda en el panel (área Finanzas): lo guardado, para el período elegido (GET);
// «Actualizar ahora» con espera mínima, seguir trayendo los cobros viejos y la opción de sumarlo a la
// plata por cobrar del Cashflow (POST).
export const GET=route({},async({user,url})=>mercadoPagoPanel(user.id,url));

const Body=z.discriminatedUnion('action',[
  z.object({action:z.literal('refresh')}),
  z.object({action:z.literal('history')}),
  z.object({action:z.literal('cashflow'),enabled:z.boolean()}),
]);

export const POST=route({origin:'same',body:Body,invalidBody:'invalid_action'},async({user,body,url})=>{
  if(body.action==='cashflow'){
    if(!await setMercadoPagoCashflow(user.id,body.enabled))throw new HttpError(409,'not_connected');
    return {ok:true,...await mercadoPagoPanel(user.id,url)};
  }
  const result=body.action==='history'?await continueMercadoPagoHistory(user.id):await refreshMercadoPagoOnDemand(user.id);
  if(!result.ok&&result.error==='too_soon')throw new HttpError(429,'too_soon');
  if(!result.ok&&result.error==='not_connected')throw new HttpError(409,'not_connected');
  return {ok:result.ok,error:result.ok?null:result.error,...await mercadoPagoPanel(user.id,url)};
});
