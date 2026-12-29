import { planAnalyticsRange } from '../../../../server/analytics-window';
import { route } from '../../../../server/http/route';
import { saleOriginPayload } from '../../../../server/sale-origin';

// Por dónde llegaron las ventas del período, comparadas con el anterior. Con ?all=1, todas las ventas (para el Excel). Solo lectura.
export const GET=route({},async({user,url})=>saleOriginPayload(user.id,await planAnalyticsRange(user.id,url),{all:url.searchParams.get('all')==='1'}));
