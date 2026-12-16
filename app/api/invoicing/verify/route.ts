import { route } from '../../../../server/http/route';
import { verifyArcaSettings } from '../../../../server/arca-invoicing';

export const POST=route({access:'manager',origin:'same'},async({user})=>({settings:await verifyArcaSettings(user.id)}));
