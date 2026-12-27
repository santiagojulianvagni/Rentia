import { z } from 'zod';
import { AdControlError, changeCampaign, getAdControl } from '../../../../server/ad-control';
import { HttpError, route } from '../../../../server/http/route';

// Pausar o volver a activar una campaña de Meta, a pedido de una persona que ya lo confirmó en pantalla.
export const POST=route({access:'manager',origin:'configured',body:z.object({campaignId:z.string().regex(/^\d{1,30}$/),action:z.enum(['pause','resume'])}),invalidBody:'invalid_campaign'},async({user,body})=>{
  try {
    const result=await changeCampaign(user,body.campaignId,body.action);
    return {ok:true,...result,control:await getAdControl(user)};
  } catch(error) {
    if(error instanceof AdControlError)throw new HttpError(error.message==='unknown_campaign'?404:409,error.message,error.detail?{meta:error.detail}:undefined);
    throw error;
  }
});
