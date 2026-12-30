import { getCostRules } from '../../../../db/database';
import { route } from '../../../../server/http/route';

// Los costos cargados por la tienda, listos para calcular (Cashflow). Se cargan y se cambian en /api/settings/costs.
export const GET=route({},async({user})=>({rules:(await getCostRules(user.id)).results}));
