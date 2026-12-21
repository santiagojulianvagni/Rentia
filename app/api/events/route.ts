import { z } from 'zod';
import { deleteSalesEvent } from '../../../db/database';
import { createEvent, listEvents, updateEvent } from '../../../db/sales-events';
import { HttpError, route } from '../../../server/http/route';
import { validEventDates } from '../../../lib/sales-events';

// Meta de ventas y presupuesto de publicidad: opcionales, en la moneda de la tienda (vacío = null).
const amount=z.number().positive().max(1e12).nullable().optional().transform(value=>value??null);
const EventBody=z.object({name:z.string().trim().min(1).max(80),start:z.string(),end:z.string(),goal:amount,budget:amount});
const UpdateBody=EventBody.extend({id:z.number().int().positive()});
const DeleteBody=z.object({id:z.number().int().positive()});

export const GET=route({},async({user})=>({events:await listEvents(user.id)}));

// Los eventos son de toda la tienda: los crean, cambian y borran quienes pueden editar Ventas.
export const POST=route({access:'manager',origin:'same',body:EventBody,invalidBody:'invalid_event'},async({user,body})=>{
  if(!validEventDates(body.start,body.end)) throw new HttpError(400,'invalid_event_dates');
  if((await listEvents(user.id)).length>=100) throw new HttpError(409,'too_many_events');
  return {event:await createEvent(user.id,body)};
});

export const PATCH=route({access:'manager',origin:'same',body:UpdateBody,invalidBody:'invalid_event'},async({user,body})=>{
  if(!validEventDates(body.start,body.end)) throw new HttpError(400,'invalid_event_dates');
  const event=await updateEvent(user.id,body.id,body);
  if(!event) throw new HttpError(404,'event_not_found');
  return {event};
});

export const DELETE=route({access:'manager',origin:'same',body:DeleteBody,invalidBody:'invalid_event'},async({user,body})=>{
  if(!await deleteSalesEvent(user.id,body.id)) throw new HttpError(404,'event_not_found');
  return {ok:true};
});
