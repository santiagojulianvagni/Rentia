import { HttpError, route } from '../../../../server/http/route';
import { eventLiveData } from '../../../../server/sales-event-live';

// Modo evento en vivo: lo pide el panel cada minuto mientras el evento está en curso (pide ver Ventas).
export const GET=route({},async({user,url})=>{
  const id=Number(url.searchParams.get('id'));
  if(!Number.isSafeInteger(id)||id<=0) throw new HttpError(400,'invalid_event');
  const data=await eventLiveData(user.id,id);
  if(!data) throw new HttpError(404,'event_not_found');
  return data;
});
