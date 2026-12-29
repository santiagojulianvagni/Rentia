import { HttpError, route } from '../../../../server/http/route';
import { arcaPoints } from '../../../../server/arca-invoicing';

// Los puntos de venta que la tienda ya tiene en ARCA para facturar por sistema.
export const GET=route({},async({user})=>({points:await arcaPoints(user.id).catch(()=>{throw new HttpError(502,'arca_unavailable');})}));
