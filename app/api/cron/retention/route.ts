import { NextResponse } from 'next/server';
import { rejectUnauthorizedCron } from '../../../../lib/cron-auth';
import { runRetention } from '../../../../db/retention';

// Limpieza diaria: borra los datos viejos según los plazos de la Política de privacidad (db/retention.ts).
export async function POST(request:Request) {
  const rejected=rejectUnauthorizedCron(request);
  if (rejected) return rejected;
  return NextResponse.json({ok:true,...await runRetention()});
}

// Vercel Cron llama a la dirección con GET.
export const GET=POST;
