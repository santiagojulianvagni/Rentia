import { z } from 'zod';
import { saveOriginSettings } from '../../../../db/customer-origin';
import { MAPPABLE_ORIGINS, WINDOW_MONTHS } from '../../../../lib/customer-origin';
import { customerOriginPayload } from '../../../../server/customer-origin';
import { HttpError, route } from '../../../../server/http/route';

// Valor por origen (sección Clientes): GET calcula con lo guardado (o con ?months=3|6|12 sin guardarlo);
// POST guarda el plazo y de dónde es cada utm_source. Leer pide ver "Ventas y clientes"; guardar, editarla.
export const GET=route({},async({user,url})=>{
  const requested=url.searchParams.get('months');
  const months=requested===null?undefined:Number(requested);
  if(months!==undefined&&!(WINDOW_MONTHS as readonly number[]).includes(months))throw new HttpError(400,'invalid_months');
  return customerOriginPayload(user.id,months);
});

const Body=z.object({
  windowMonths:z.union(WINDOW_MONTHS.map(value=>z.literal(value)) as unknown as [z.ZodLiteral<3>,z.ZodLiteral<6>,z.ZodLiteral<12>]).optional(),
  sourceMap:z.record(z.string().trim().min(1).max(60),z.enum(MAPPABLE_ORIGINS)).refine(value=>Object.keys(value).length<=50,'too_many').optional(),
}).strict().refine(value=>value.windowMonths!==undefined||value.sourceMap!==undefined,'empty');

export const POST=route({access:'manager',origin:'same',body:Body,invalidBody:'invalid_origin_settings'},async({user,body})=>{
  const saved=await saveOriginSettings(user.id,body,user.clerkUserId||user.email||null);
  return {ok:true,settings:saved};
});
