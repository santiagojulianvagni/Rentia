import { NextResponse } from 'next/server';
import { env } from './env';

function secureEqual(left:string,right:string) {
  if (left.length!==right.length) return false;
  let difference=0;
  for (let index=0;index<left.length;index++) difference|=left.charCodeAt(index)^right.charCodeAt(index);
  return difference===0;
}

// Tareas programadas: Vercel Cron manda CRON_SECRET como token Bearer; RENTIA_CRON_SECRET es el nombre viejo.
// Devuelve la respuesta de error, o null si el pedido viene del cron.
export function rejectUnauthorizedCron(request:Request) {
  const secret=env.CRON_SECRET||env.RENTIA_CRON_SECRET;
  const authorization=request.headers.get('authorization')||'';
  const supplied=authorization.startsWith('Bearer ')?authorization.slice(7):'';
  if (!secret) return NextResponse.json({error:'cron_not_configured'},{status:503});
  if (!supplied||!secureEqual(supplied,secret)) return NextResponse.json({error:'unauthorized'},{status:401});
  return null;
}
