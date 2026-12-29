import {HttpError,route} from '../../../../server/http/route';
import {meliChargesExport,meliChargesView,type ChargesQuery} from '../../../../server/meli-charges-view';
import {billingPeriod,type BillingGroup} from '../../../../lib/meli-billing-data';
import {syncMeliCharges} from '../../../../lib/meli-billing-sync';

export const dynamic='force-dynamic';
const headers={'cache-control':'no-store'};
function parameters(url:URL):ChargesQuery&{detail:boolean} {
  try {
    const group=url.searchParams.get('group')||undefined,period=url.searchParams.get('period')||undefined,order=url.searchParams.get('order')||undefined;
    if(group&&!['ML','MP'].includes(group)||order&&!/^\d{1,25}$/.test(order))throw new Error('invalid');
    return {group:group as BillingGroup|undefined,period:period?billingPeriod(period):undefined,order,detail:url.searchParams.get('detail')==='1'};
  } catch { throw new HttpError(400,'invalid_parameters'); }
}
export const GET=route({headers},async({user,url})=>{
  const {detail,...query}=parameters(url);
  if(!detail)return Response.json(await meliChargesView(user.id,query),{headers});
  if(!query.period)throw new HttpError(400,'invalid_parameters');
  return Response.json(await meliChargesExport(user.id,query.group||'ML',query.period),{headers});
});
// Pide la factura a Mercado Libre. Una tanda corta: la pantalla la repite mientras quede algo por leer.
export const POST=route({access:'manager',origin:'configured',headers},async({user,url})=>Response.json(await syncMeliCharges(user.id,url.searchParams.get('force')==='1'),{headers}));
