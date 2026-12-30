import { z } from 'zod';
import { channelById, importChannelDays, undoImport } from '../../../../db/own-channels';
import { todayInArgentina } from '../../../../lib/own-channels';
import { HttpError, route } from '../../../../server/http/route';

const amount=z.number().finite().min(0).max(1e13);
const Day=z.object({date:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),orders:z.number().int().min(0).max(1e7),revenue:amount,productCost:amount.nullable()});
// Hasta unos diez años de días: el archivo ya llega agrupado por día desde el navegador.
const ImportBody=z.object({id:z.number().int().positive(),file:z.string().trim().max(120).default(''),days:z.array(Day).min(1).max(3700)});

export const POST=route({access:'manager',origin:'same',body:ImportBody,invalidBody:'invalid_import'},async({user,body})=>{
  if(!await channelById(user.id,body.id)) throw new HttpError(404,'channel_not_found');
  if(new Set(body.days.map(day=>day.date)).size!==body.days.length) throw new HttpError(400,'duplicate_days');
  if(body.days.some(day=>Number.isNaN(Date.parse(`${day.date}T00:00:00Z`)))) throw new HttpError(400,'invalid_import');
  if(body.days.some(day=>day.date>todayInArgentina())) throw new HttpError(400,'invalid_date');
  await importChannelDays(user.id,body.id,body.file,body.days);
  return {ok:true,days:body.days.length};
});

// Deshace la última planilla de ese canal.
export const DELETE=route({access:'manager',origin:'same',body:z.object({id:z.number().int().positive()}),invalidBody:'invalid_import'},async({user,body})=>{
  const result=await undoImport(user.id,body.id);
  if(!result) throw new HttpError(404,'nothing_to_undo');
  return result;
});
