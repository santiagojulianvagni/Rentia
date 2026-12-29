import { z } from 'zod';
import { saveOriginSettings } from '../../../../db/customer-origin';
import { MAPPABLE_ORIGINS } from '../../../../lib/customer-origin';
import { route } from '../../../../server/http/route';
import { originWorthPayload } from '../../../../server/sale-origin';

// Por dónde llegaron, "Mejores clientes": GET compara lo que deja cada cliente según por dónde llegó (últimos 12 meses);
// POST guarda de dónde es cada utm_source. Leer pide ver "Ventas y clientes"; guardar, editarla.
export const GET=route({},async({user})=>originWorthPayload(user.id));

const Body=z.object({sourceMap:z.record(z.string().trim().min(1).max(60),z.enum(MAPPABLE_ORIGINS)).refine(value=>Object.keys(value).length<=50,'too_many')}).strict();
export const POST=route({access:'manager',origin:'same',body:Body,invalidBody:'invalid_origin_settings'},async({user,body})=>({ok:true,settings:await saveOriginSettings(user.id,body.sourceMap,user.clerkUserId||user.email||null)}));
