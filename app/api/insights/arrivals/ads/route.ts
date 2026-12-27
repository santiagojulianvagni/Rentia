import { analyticsWindow } from '../../../../../db/database';
import { argentinaDay } from '../../../../../lib/local-date';
import { fetchMetaAdSpend } from '../../../../../lib/meta';
import { planAnalyticsRange } from '../../../../../server/analytics-window';
import { HttpError, route } from '../../../../../server/http/route';

// Lo que gastó cada anuncio de Meta en el período, consultado en el momento al abrir una campaña. Solo lectura.
export const GET=route({},async({user,url})=>{
  const {days,range}=await planAnalyticsRange(user.id,url),window=analyticsWindow(days,0,range);
  try {return {ads:await fetchMetaAdSpend(user.id,window.sinceDate,range?.end||argentinaDay(new Date().toISOString()))};}
  catch(error) {
    if(error instanceof Error&&error.message==='meta_not_connected')return {ads:[]};
    throw new HttpError(502,'meta_unavailable');
  }
});
