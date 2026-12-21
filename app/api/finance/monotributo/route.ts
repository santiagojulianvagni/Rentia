import { z } from 'zod';
import { getMonotributoData, saveMonotributoSettings } from '../../../../db/monotributo';
import { MONOTRIBUTO_CATEGORIES, MONOTRIBUTO_TABLE } from '../../../../lib/monotributo';
import { HttpError, route } from '../../../../server/http/route';

// Termómetro del monotributo (área Finanzas). GET: ventas por mes, lo que la tienda dijo de su
// monotributo y la tabla de categorías vigente. POST: guardar si es monotributista, su categoría y actividad.
const Body=z.object({
  enabled:z.boolean(),
  category:z.enum(MONOTRIBUTO_CATEGORIES).nullable(),
  activity:z.enum(['bienes','servicios']).default('bienes'),
}).refine(body=>!body.enabled||body.category!==null,{message:'category_required',path:['category']});

// ?alert=1 (aviso del Dashboard): sin leer ventas si la tienda no es monotributista con categoría.
export const GET=route({},async({user,url})=>({...await getMonotributoData(user.id,new Date(),{onlyIfMonotributo:url.searchParams.get('alert')==='1'}),table:MONOTRIBUTO_TABLE}));

export const POST=route({access:'manager',origin:'same',body:Body,invalidBody:'invalid_monotributo'},async({user,body})=>{
  if(!await saveMonotributoSettings(user.id,body,user.clerkUserId||user.id))throw new HttpError(409,'account_required');
  return {ok:true,...await getMonotributoData(user.id),table:MONOTRIBUTO_TABLE};
});
