import { getOrdersWithLandingUtm } from '../../../../db/database';
import { confirmSales } from '../../../../lib/creative-analysis';
import { creativeRange } from '../../../../lib/creative-actions';
import { fetchMetaCreatives } from '../../../../lib/meta';
import { HttpError, route } from '../../../../server/http/route';

// Creativos de Meta del período, consultados en el momento. Solo lectura.
// Acepta los últimos N días (days) o el mismo rango del panel (start y end), hasta un año.
export const GET=route({},async({user,request})=>{
  const params=new URL(request.url).searchParams;
  const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Argentina/Buenos_Aires',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  const {since,until}=creativeRange({days:params.get('days'),start:params.get('start'),end:params.get('end')},today);
  try {
    const [result,orders]=await Promise.all([fetchMetaCreatives(user.id,since,until),getOrdersWithLandingUtm(user.id,since,until)]);
    const confirmed=confirmSales(result.ads,orders);
    return {connected:true,since,until,...result,ads:confirmed.ads,store:{ordersWithUtm:confirmed.ordersWithUtm,ordersFromMeta:confirmed.ordersFromMeta}};
  } catch(error) {
    if(error instanceof Error&&error.message==='meta_not_connected') return {connected:false,since,until,account:null,currency:null,ads:[]};
    throw new HttpError(502,'meta_unavailable');
  }
});
