import { z } from 'zod';
import { channelById, createChannel, listChannels, saveChannel } from '../../../../db/own-channels';
import { deleteChannel } from '../../../../db/direct-sales';
import { changeHistory } from '../../../../lib/channel-costs';
import { CHANNEL_KINDS, todayInArgentina } from '../../../../lib/own-channels';
import { ownChannels } from '../../../../server/own-channels';
import { HttpError, route } from '../../../../server/http/route';

const percent=z.number().min(0).max(100);
const Fields={name:z.string().trim().min(1).max(60),costPercent:percent,feePercent:percent};
const CreateBody=z.object({...Fields,kind:z.enum(CHANNEL_KINDS)});
// from: desde qué día valen los porcentajes nuevos (null: para todas las ventas). ownTax false: usa los impuestos de la tienda.
const UpdateBody=z.object({...Fields,id:z.number().int().positive(),from:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),ownTax:z.boolean().default(true)});
const DeleteBody=z.object({id:z.number().int().positive()});

export const GET=route({},async({user})=>ownChannels(user.id));

export const POST=route({access:'manager',origin:'same',body:CreateBody,invalidBody:'invalid_channel'},async({user,body})=>{
  const channel=await createChannel(user.id,body);
  if(channel==='full') throw new HttpError(409,'too_many_channels');
  if(channel==='taken') throw new HttpError(409,'name_taken');
  return {channel};
});

export const PATCH=route({access:'manager',origin:'same',body:UpdateBody,invalidBody:'invalid_channel'},async({user,body})=>{
  const old=await channelById(user.id,body.id);
  if(!old) throw new HttpError(404,'channel_not_found');
  if(body.from&&body.from>todayInArgentina()) throw new HttpError(400,'invalid_date');
  const next={costPercent:body.costPercent,feePercent:body.feePercent},same=next.costPercent===old.costPercent&&next.feePercent===old.feePercent;
  const channel={...old,...next,name:body.name,taxPercent:body.ownTax?old.taxPercent:null,history:same?old.history:changeHistory({costPercent:old.costPercent,feePercent:old.feePercent},old.history,next,body.from)};
  const saved=await saveChannel(user.id,channel);
  if(saved==='taken') throw new HttpError(409,'name_taken');
  if(!saved) throw new HttpError(404,'channel_not_found');
  return {channel};
});

export const DELETE=route({access:'manager',origin:'same',body:DeleteBody,invalidBody:'invalid_channel'},async({user,body})=>{
  const channel=(await listChannels(user.id)).find(item=>item.id===body.id);
  if(!channel) throw new HttpError(404,'channel_not_found');
  await deleteChannel(user.id,channel);
  return {ok:true};
});
