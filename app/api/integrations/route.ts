import { NextResponse } from 'next/server';
import { getIntegrations } from '../../../db/database';
import { getMercadoPagoRow } from '../../../db/mercadopago';
import { route } from '../../../server/http/route';

export const GET=route({},async({user})=>{
  const [integrations,mp]=await Promise.all([getIntegrations(user.id),getMercadoPagoRow(user.id)]);
  // mercadopago: solo si sigue conectada, para el punto de color de arriba. Nunca la plata ni los permisos.
  return NextResponse.json({integrations:integrations.results,mercadopago:mp?{status:mp.status,fetchedAt:mp.fetched_at,error:mp.last_error}:null});
});
