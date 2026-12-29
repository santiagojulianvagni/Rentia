import { customersView } from '../../../../server/customers-view';
import { planAnalyticsRange } from '../../../../server/analytics-window';
import { route } from '../../../../server/http/route';

// Perfil de clientes del período elegido en el panel.
export const GET=route({},async({user,url})=>{
  const {days,range}=await planAnalyticsRange(user.id,url);
  return customersView(user.id,days,range);
});
