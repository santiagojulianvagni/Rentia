import { listGoals } from '../../../../db/achievements';
import { getSalesHistory } from '../../../../db/database';
import { route } from '../../../../server/http/route';

// Historial de ventas por día (solo de la propia tienda) para calcular récords y rachas, y las metas de cada mes.
export const GET=route({},async({user})=>{
  const [history,goals]=await Promise.all([getSalesHistory(user.id),listGoals(user.id)]);
  return {...history,goals};
});
