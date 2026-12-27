import { planAnalyticsRange } from '../../../../server/analytics-window';
import { route } from '../../../../server/http/route';
import { saleOriginPayload } from '../../../../server/sale-origin';

// Por dónde llegaron las ventas del período (sección Valor por origen). Solo lectura.
export const GET=route({},async({user,url})=>saleOriginPayload(user.id,await planAnalyticsRange(user.id,url)));
