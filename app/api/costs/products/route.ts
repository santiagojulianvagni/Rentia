import { z } from 'zod';
import { getProductCostRows } from '../../../../db/database';
import { listStockLinks } from '../../../../db/inventory-cash';
import { planRows, saveProductCosts } from '../../../../db/product-costs';
import { HttpError, route, validate } from '../../../../server/http/route';
import { importRates } from '../../../../server/import-rates';
import { cents } from '../../../../lib/import-cost';
import { argentinaDay } from '../../../../lib/local-date';

const CostUpdate=z.object({
  variantId:z.coerce.number().int().positive(),
  manualCost:z.union([z.null(),z.coerce.number().min(0)]),
  // El costo en dólares: los pesos los calcula el servidor con el dólar de la tienda.
  usd:z.number().positive().max(10_000_000).optional(),
});
// from: el día desde el que valen. Sin from, valen para todas las ventas. forget: usarlos también en las viejas aunque no cambien.
const Body=z.object({updates:z.array(z.unknown()).max(20000),from:z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),forget:z.boolean().optional()});

export const GET=route({},async({user})=>{
  const [rows,links]=await Promise.all([getProductCostRows(user.id),listStockLinks(user.id)]);
  return {products:rows.results,links};
});

export const PUT=route({access:'manager',body:Body,invalidBody:'invalid_updates'},async({user,body})=>{
  const updates=validate(z.array(CostUpdate),body.updates,'invalid_cost'),from=body.from??null;
  if(from&&(Number.isNaN(Date.parse(`${from}T12:00:00Z`))||from>argentinaDay(new Date().toISOString()))) throw new HttpError(400,'cost_from_future');
  const rate=updates.some(update=>update.usd)?(await importRates(user.id)).today:null;
  if(updates.some(update=>update.usd)&&!rate) throw new HttpError(503,'rate_unavailable');
  const rows=await planRows(user.id),current=new Map(rows.map(row=>[row.variant_id,row]));
  const edits=updates.map(update=>{
    if(update.usd)return {variantId:update.variantId,cost:cents(update.usd*rate!),usd:update.usd};
    // «Siguen igual» manda el mismo costo: el que estaba en dólares sigue en dólares.
    const row=current.get(update.variantId),same=update.manualCost!==null&&row?.manual_cost!=null&&Math.abs(row.manual_cost-update.manualCost)<0.005;
    return {variantId:update.variantId,cost:update.manualCost,usd:same?row!.cost_usd??null:null};
  });
  await saveProductCosts(user.id,edits,{from,forget:body.forget,rows});
  return {ok:true,updated:updates.length};
});
