import { z } from 'zod';
import { recordError } from '../../../db/database';
import { getRentiaUser } from '../../../lib/session';
import { clientIp, hitRateLimits, rateLimitKey } from '../../../lib/rate-limit';

const Report=z.object({message:z.string().min(1).max(500),detail:z.string().max(4000).nullable().optional(),path:z.string().max(200).optional()});

// Topes de reportes del navegador: por conexión y en total por hora.
const PER_IP={limit:20,windowSeconds:600},ALL_CLIENTS={limit:600,windowSeconds:3600};

// Errores del navegador. Acepta visitantes sin sesión (registro, sitio público), pero solo
// desde el propio sitio; nunca responde con detalles.
export async function POST(request:Request) {
  if(request.headers.get('origin')!==new URL(request.url).origin)return new Response(null,{status:403});
  const parsed=Report.safeParse(await request.json().catch(()=>null));
  if(!parsed.success)return new Response(null,{status:400});
  const limited=await hitRateLimits([{bucket:`client-errors:${rateLimitKey('client-errors',clientIp(request))}`,...PER_IP},{bucket:'client-errors:all',...ALL_CLIENTS}]).catch(()=>null);
  if(limited)return new Response(null,{status:429,headers:{'retry-after':String(limited.retryAfterSeconds)}});
  const user=await getRentiaUser().catch(()=>null);
  await recordError({source:'client',message:parsed.data.message,detail:parsed.data.detail??null,path:parsed.data.path??'',userId:user?.id??null}).catch(()=>undefined);
  console.error(JSON.stringify({tag:'rentia-error',source:'client',path:parsed.data.path,message:parsed.data.message}));
  return new Response(null,{status:204});
}
