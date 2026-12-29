import { lifetimeView } from '../../../../server/lifetime-view';
import { route } from '../../../../server/http/route';

// Cuánto vale un cliente: no depende del período elegido arriba, usa los últimos 12 meses.
export const GET=route({},async({user})=>lifetimeView(user.id));
