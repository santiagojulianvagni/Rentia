import { z } from 'zod';
import { getProductCostRows, listImports } from '../../../../db/database';
import { applyImportCosts, listCostPeriods } from '../../../../db/imports';
import { saveProductCosts } from '../../../../db/product-costs';
import { listStockLinks } from '../../../../db/inventory-cash';
import { HttpError, route } from '../../../../server/http/route';
import { importRates, withRates } from '../../../../server/import-rates';
import { averageCost, cents, costTargets, planCostChange } from '../../../../lib/import-cost';
import { lineCosts } from '../../../../lib/imports';
import { argentinaDay } from '../../../../lib/local-date';

// Usa el costo por unidad de una importación como costo del producto (y de las publicaciones que salen del mismo
// stock). desde: el costo nuevo vale desde un día. promedio: se mezcla con lo que quedaba. todas: cambia también las
// ventas anteriores.
const ApplyBody=z.object({
  id:z.number().int().positive(),
  variantId:z.number().int().positive(),
  mode:z.enum(['desde','promedio','todas']),
  from:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  leftUnits:z.number().int().min(0).max(10_000_000).optional(),
  also:z.array(z.number().int().positive()).max(200),
});

export const POST=route({access:'manager',origin:'same',body:ApplyBody,invalidBody:'invalid_import'},async({user,body})=>{
  const saved=(await listImports(user.id)).find(row=>row.id===body.id),today=argentinaDay(new Date().toISOString());
  if(!saved) throw new HttpError(404,'import_not_found');
  const index=saved.lines.findIndex(line=>line.variantId===body.variantId);
  if(index<0) throw new HttpError(400,'import_without_product');
  const from=body.mode==='todas'?null:body.from||saved.receivedOn||today;
  if(from&&from>today) throw new HttpError(400,'cost_from_future');
  const [rates,rows,links]=await Promise.all([importRates(user.id),getProductCostRows(user.id),listStockLinks(user.id)]);
  const line=lineCosts({...saved,payments:withRates(saved.payments,rates,today)},rates.today)[index];
  if(line.unitArs===null||!(line.unitArs>0)) throw new HttpError(409,'cost_unavailable');
  const products=rows.results.map(row=>({variant_id:Number(row.variant_id),provider:String(row.provider),stock:row.stock==null?null:Number(row.stock),cost:Number(row.effective_cost)||0}));
  if(!products.some(row=>row.variant_id===body.variantId)) throw new HttpError(400,'unknown_product');
  const linked=costTargets(products,links,body.variantId),targets=[{variantId:body.variantId,units:1},...linked.filter(target=>body.also.includes(target.variantId))];
  const periods=await listCostPeriods(user.id,targets.map(target=>target.variantId));
  const plans=targets.map(target=>({target,plan:planCostChange({variantId:target.variantId,importId:saved.id,now:products.find(row=>row.variant_id===target.variantId)!.cost,from,periods})}));
  const changes=plans.map(({target,plan})=>{if('error' in plan)throw new HttpError(409,plan.error,{day:plan.day});return {target,plan};});
  const unit=cents(line.unitArs),cost=body.mode==='promedio'?cents(averageCost({units:body.leftUnits||0,cost:changes[0].plan.before},{units:line.good,cost:line.unitArs})):unit;
  await applyImportCosts(user.id,saved.id,{variantId:body.variantId,applied:{cost,unit,mode:body.mode,from},costs:changes.map(({target})=>({variantId:target.variantId,cost:cents(cost*target.units)})),remove:changes.flatMap(({plan})=>plan.remove),add:changes.flatMap(({plan})=>plan.add?[plan.add]:[])});
  // Los combos que lo llevan junto con otros productos también cambian desde ese día.
  await saveProductCosts(user.id,[],{from,moved:new Map(changes.map(({target,plan})=>[target.variantId,plan.before])),skip:new Set(linked.filter(target=>!body.also.includes(target.variantId)).map(target=>target.variantId))});
  return {cost,import:(await listImports(user.id)).find(row=>row.id===saved.id)||saved};
});
