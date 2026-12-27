import { z } from 'zod';
import { NOTE_CHARS } from '../../../../../lib/ad-texts';
import { writeAdCopy } from '../../../../../server/ad-copy';
import { launchStep } from '../../../../../server/ad-launch';
import { route } from '../../../../../server/http/route';

export const maxDuration=60;
const body=z.object({
  product:z.object({provider:z.enum(['tiendanube','shopify']),id:z.string().regex(/^[\w:/.-]{1,120}$/),name:z.string().trim().min(1).max(200)}),
  note:z.string().trim().max(NOTE_CHARS),winners:z.array(z.string().regex(/^\d{1,30}$/)).max(3),
});
// Textos escritos por Renti para el producto elegido. Gasta una pregunta del día.
export const POST=route({access:'manager',origin:'configured',body,invalidBody:'invalid_product'},async({user,body})=>launchStep('copy',()=>writeAdCopy(user,body)));
