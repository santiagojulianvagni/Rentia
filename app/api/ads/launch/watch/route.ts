import { z } from 'zod';
import { adControlAllowed } from '../../../../../server/ad-control';
import { launchStep } from '../../../../../server/ad-launch';
import { changeLaunchedAd, losingAds } from '../../../../../server/launched-ads';
import { route } from '../../../../../server/http/route';

export const maxDuration=60;
// Anuncios creados desde Rentia que están perdiendo plata, para la campanita. Si Meta no contesta, no hay aviso.
export const GET=route({access:'manager'},async({user})=>({ads:adControlAllowed(user)?await losingAds(user.id).catch(()=>[]):[]}));

// Pausar o activar uno, a pedido de una persona que ya lo confirmó en pantalla.
export const POST=route({access:'manager',origin:'configured',body:z.object({adId:z.string().regex(/^\d{1,30}$/),action:z.enum(['pause','resume'])}),invalidBody:'invalid_ad'},async({user,body})=>launchStep('ad-status',()=>changeLaunchedAd(user,body.adId,body.action)));
