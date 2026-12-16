import { dailyAlerts } from '../../../../server/assistant-alerts';
import { route } from '../../../../server/http/route';

// "Renti te avisa": los avisos del día de la tienda (se arman la primera vez que se piden).
export const maxDuration=60;

export const GET=route({headers:{'cache-control':'no-store'}},async({user,url})=>dailyAlerts(user,{lang:url.searchParams.get('lang')}));
