import { NextResponse } from 'next/server';
import { rejectUnauthorizedCron } from '../../../../lib/cron-auth';
import { updateStores } from '../../../../server/store-updates';

// La última tienda puede arrancar justo antes del tope de updateStores: quedan 80 segundos para terminarla.
export const maxDuration=300;

// Actualiza las ventas y los productos de todas las tiendas, en varias tandas por noche (vercel.json).
export async function POST(request:Request) {
  const rejected=rejectUnauthorizedCron(request);
  if (rejected) return rejected;
  const result=await updateStores(request.url);
  console.log('store updates',JSON.stringify({updated:result.updated,failed:result.failed,unfinished:result.unfinished,left:result.left,channels:result.channels}));
  return NextResponse.json({ok:true,...result});
}

// Vercel Cron llama a la dirección con GET.
export const GET=POST;
