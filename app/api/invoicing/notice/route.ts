import { route } from '../../../../server/http/route';
import { invoicingNotice } from '../../../../server/arca-view';

// Lo que la campanita necesita saber de la facturación. No consulta a ARCA.
export const GET=route({},async({user})=>({notice:await invoicingNotice(user.id)}));
