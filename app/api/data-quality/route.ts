import { dataQualityExtras } from '../../../server/data-quality';
import { route } from '../../../server/http/route';

export const GET=route({},async({user})=>dataQualityExtras(user.id));
