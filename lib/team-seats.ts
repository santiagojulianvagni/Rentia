import { RENTIA_PLANS } from './plans';
import { argentinaDay } from './local-date';

// Lugares del equipo como casilleros: primero los que ya entran, después las invitaciones que esperan
// respuesta y al final los libres. Con más de MAX_SEAT_BOXES lugares no se dibujan casilleros.
export const MAX_SEAT_BOXES=40;
export type SeatKind='used'|'pending'|'free';

export function seatBoxes(capacity:{limit:number|null;active:number;pending:number}):SeatKind[] {
  const limit=capacity.limit;
  if(limit===null||limit<1||limit>MAX_SEAT_BOXES)return [];
  const active=Math.min(limit,Math.max(0,capacity.active));
  const pending=Math.min(limit-active,Math.max(0,capacity.pending));
  return Array.from({length:limit},(_,index)=>index<active?'used':index<active+pending?'pending':'free');
}

// Plan que sigue con más personas que el cupo actual (null si no hay ninguno: se arma a medida).
export function nextSeatPlan(limit:number|null) {
  if(limit===null)return null;
  return RENTIA_PLANS.find(plan=>plan.users!==null&&plan.users>limit)??null;
}

// Días de calendario (hora argentina) hasta que vence una invitación: 0 = vence hoy, 1 = vence mañana.
// Se cuentan fechas y no tramos de 24 h, así una que vence esta noche no dice "vence mañana".
export function invitationDaysLeft(expiresAt:number,now=Date.now()) {
  if(expiresAt<=now)return 0;
  const day=(time:number)=>Date.parse(`${argentinaDay(new Date(time).toISOString())}T00:00:00Z`);
  return Math.max(0,Math.round((day(expiresAt)-day(now))/86400000));
}

// Cuándo entró por última vez una persona del equipo, en días de calendario argentinos:
// "hoy", "ayer", "hace N días" y, desde la semana, la fecha corta ("el 3 nov", con año si es otro).
const SHORT_MONTHS=['ene','feb','mar','abr','may','jun','jul','ago','sept','oct','nov','dic'];
export function lastSignInText(lastSignInAt:number,now=Date.now()) {
  const today=argentinaDay(new Date(now).toISOString()),then=argentinaDay(new Date(Math.min(lastSignInAt,now)).toISOString());
  const days=Math.round((Date.parse(`${today}T00:00:00Z`)-Date.parse(`${then}T00:00:00Z`))/86400000);
  if(days<=0)return 'Entró por última vez hoy';
  if(days===1)return 'Entró por última vez ayer';
  if(days<7)return `Entró por última vez hace ${days} días`;
  const date=`${Number(then.slice(8,10))} ${SHORT_MONTHS[Number(then.slice(5,7))-1]}`;
  return `Entró por última vez el ${date}${then.slice(0,4)===today.slice(0,4)?'':` ${then.slice(0,4)}`}`;
}
