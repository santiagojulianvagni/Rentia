import { auth } from '@clerk/nextjs/server';
import { NextResponse } from 'next/server';
import { hitRateLimit } from '../../../../lib/rate-limit';
import { onboardingCuitLookup } from '../../../../server/arca-invoicing';

// Consulta del CUIT en la configuración inicial (la tienda todavía no existe, por eso alcanza con haber
// ingresado). Devuelve solo el nombre y la condición fiscal, y tiene un tope por persona.
const LIMIT={limit:15,windowSeconds:600};

export async function POST(request:Request) {
  const {userId}=await auth({treatPendingAsSignedOut:false});
  if (!userId) return NextResponse.json({error:'unauthorized'},{status:401});
  const body=await request.json().catch(()=>null) as {cuit?:unknown}|null;
  if (!body||typeof body.cuit!=='string'||body.cuit.length>20) return NextResponse.json({error:'invalid_data'},{status:400});
  const limited=await hitRateLimit({bucket:`cuit:${userId}`,...LIMIT});
  if (!limited.allowed) return NextResponse.json({error:'too_many_requests'},{status:429,headers:{'retry-after':String(limited.retryAfterSeconds)}});
  return NextResponse.json(await onboardingCuitLookup(body.cuit),{headers:{'cache-control':'no-store'}});
}
