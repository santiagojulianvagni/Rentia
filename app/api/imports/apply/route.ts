import { z } from 'zod';
import { listImports, markImportApplied, saveManualProductCosts } from '../../../../db/database';
import { HttpError, route } from '../../../../server/http/route';

// Usa el costo final por unidad de una importación como costo del producto vinculado.
// El costo en pesos lo calcula el panel con la misma cotización que muestra.
const ApplyBody=z.object({id:z.number().int().positive(),cost:z.number().min(0).max(1e10)});

export const POST=route({access:'manager',origin:'same',body:ApplyBody,invalidBody:'invalid_import'},async({user,body})=>{
  const item=(await listImports(user.id)).find(row=>row.id===body.id);
  if(!item) throw new HttpError(404,'import_not_found');
  if(item.variantId===null) throw new HttpError(400,'import_without_product');
  const cost=Math.round(body.cost*100)/100;
  await saveManualProductCosts(user.id,[{variantId:item.variantId,manualCost:cost}]);
  return {import:await markImportApplied(user.id,item.id,cost)};
});
