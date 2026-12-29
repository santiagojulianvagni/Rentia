import { analyticsWindow } from '../../../../db/database';
import { planAnalyticsRange } from '../../../../server/analytics-window';
import { cartsView, newCartsFor } from '../../../../server/carts-view';
import { windowPeriod } from '../../../../lib/chart-series';
import { canEditArea } from '../../../../server/team-permissions';
import { route } from '../../../../server/http/route';

// Carritos abandonados del período. El contacto del comprador se muestra solo a quien puede editar Ventas y clientes, y
// solo de los carritos que se listan. Con ?view=new, solo cuáles son nuevos (para la campanita).
export const GET=route({},async({user,url})=>{
  if(url.searchParams.get('view')==='new') {
    const carts=await newCartsFor(user.id);
    return {ids:carts.map(cart=>cart.id),value:carts.reduce((sum,cart)=>sum+cart.total,0)};
  }
  const {days,range}=await planAnalyticsRange(user.id,url);
  const span=analyticsWindow(days,0,range);
  return {...await cartsView(user.id,span.since,span.until,await canEditArea(user,'ventas')),period:windowPeriod(span)};
});
