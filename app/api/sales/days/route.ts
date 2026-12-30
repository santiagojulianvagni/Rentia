import { z } from 'zod';
import { channelForSale, channelByProvider, getChannelDays, getSingleDays, saveChannelDays } from '../../../../db/own-channels';
import { DIRECT_PROVIDER } from '../../../../lib/direct-sales';
import { todayInArgentina } from '../../../../lib/own-channels';
import { HttpError, route } from '../../../../server/http/route';
import { field } from '../../../../server/http/fields';

const amount=z.number().finite().min(0).max(1e13);
// Día real del calendario (AAAA-MM-DD).
const day=field(value=>String(value||'')).refine(value=>/^\d{4}-\d{2}-\d{2}$/.test(value)&&!Number.isNaN(Date.parse(`${value}T00:00:00.000Z`))&&new Date(`${value}T00:00:00.000Z`).toISOString().slice(0,10)===value);
// Sin productCost, el día conserva el costo que tenía (quien no ve los costos no los pisa).
const DaysBody=z.object({channel:z.string().regex(DIRECT_PROVIDER),days:z.array(z.object({date:day,orders:z.number().int().min(0).max(1e7),revenue:amount,productCost:amount.nullable().optional()})).min(1).max(31)});

export const GET=route({},async({user,url})=>{
  const month=url.searchParams.get('month')||'';
  if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new HttpError(400,'invalid_month');
  const provider=url.searchParams.get('channel')||'',channel=await channelByProvider(user.id,provider),from=`${month}-01`,to=`${month}-31`;
  const [days,singles]=await Promise.all([channel?getChannelDays(user.id,channel.id,from,to):[],getSingleDays(user.id,provider,from,to)]);
  return {month,days,singles};
});

export const PUT=route({access:'manager',origin:'same',body:DaysBody,invalidBody:'invalid_days'},async({user,body})=>{
  if(new Set(body.days.map(item=>item.date)).size!==body.days.length) throw new HttpError(400,'duplicate_days');
  if(body.days.some(item=>item.date>todayInArgentina()||item.date<'2000-01-01')) throw new HttpError(400,'invalid_date');
  const channel=await channelForSale(user.id,body.channel);
  if(!channel) throw new HttpError(404,'channel_not_found');
  await saveChannelDays(user.id,channel.id,body.days);
  return {ok:true,channel:channel.provider};
});
