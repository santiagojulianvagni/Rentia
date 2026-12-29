import { connectionsView } from '../../../../server/connections-view';
import { route } from '../../../../server/http/route';

// Integraciones: qué se puede conectar y cómo está cada conexión.
export const GET=route({},async({user})=>connectionsView(user.id));
