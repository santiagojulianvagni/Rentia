import { peopleView } from '../../../../../server/customers-view';
import { canEditArea } from '../../../../../server/team-permissions';
import { route } from '../../../../../server/http/route';

// A quién escribirle, a quién ya se le escribió, quiénes compraron más y qué compran. Sin nombres ni teléfonos.
export const GET=route({},async({user,url})=>peopleView(user.id,{canContact:await canEditArea(user,'ventas'),all:url.searchParams.get('all')==='1'}));
