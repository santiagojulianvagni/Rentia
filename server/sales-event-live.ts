import { getOrCreateSubscription } from '../db/database';
import { eventFreshness, eventStock, getEvent, hourlySales, topProducts } from '../db/sales-events';
import { billingEnforced } from '../lib/billing';
import { argentinaDay, argentinaDayStart } from '../lib/local-date';
import { historyEntitlement, historyStartDate } from '../lib/plans';
import { daysBetween, eventClock, shiftDay } from '../lib/sales-event-live';
import { eventWindows } from '../lib/sales-events';

// Primer día que deja ver el plan de la tienda (como /api/dashboard). null = todo.
async function firstVisibleDay(userId:string,now:Date) {
  if(!billingEnforced())return null;
  const {months}=historyEntitlement(await getOrCreateSubscription(userId));
  return months===null?null:historyStartDate(months,now);
}

// Datos del modo en vivo de un evento: ventas por hora del evento y de sus días normales, lo más vendido,
// el stock de lo que se vende y hasta cuándo están actualizados los datos. Las cuentas van en
// lib/sales-event-live.ts; la ganancia y la publicidad salen de /api/dashboard con las fechas del evento.
export async function eventLiveData(userId:string,eventId:number,now=new Date()) {
  const event=await getEvent(userId,eventId);
  if(!event)return null;
  const today=argentinaDay(now.toISOString());
  const windows=eventWindows(event.start,event.end,today);
  const clock=eventClock(event.start,event.end,now.getTime());
  const visible=await firstVisibleDay(userId,now);
  const normalDays=daysBetween(windows.baseline.start,windows.baseline.end).filter(day=>!visible||day>=visible);
  const eventSince=argentinaDayStart(visible&&visible>event.start?visible:event.start);
  const eventUntil=new Date(Math.min(now.getTime(),Date.parse(argentinaDayStart(shiftDay(event.end,1))))).toISOString();
  const started=clock.status!=='upcoming';
  const [eventSlots,normalSlots,products,stock,freshness]=await Promise.all([
    started?hourlySales(userId,eventSince,eventUntil):Promise.resolve([]),
    normalDays.length?hourlySales(userId,argentinaDayStart(normalDays[0]),argentinaDayStart(shiftDay(normalDays[normalDays.length-1],1))):Promise.resolve([]),
    started?topProducts(userId,eventSince,eventUntil):Promise.resolve([]),
    clock.status==='live'?eventStock(userId,eventSince,eventUntil):Promise.resolve([]),
    eventFreshness(userId),
  ]);
  return {event,now:now.toISOString(),normalDays,eventSlots,normalSlots,products,stock,freshness,historyFrom:visible&&visible>windows.baseline.start?visible:null};
}
export type EventLiveData=NonNullable<Awaited<ReturnType<typeof eventLiveData>>>;
