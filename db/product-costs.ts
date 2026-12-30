import {database} from './client';
import {listStockLinks} from './inventory-cash';
import type {CostPeriod} from '../lib/import-cost';
import {argentinaDay,argentinaDayStart} from '../lib/local-date';
import {dollarEdits,planProductCosts,type CostEdit,type CostPlan,type PlanRow} from '../lib/product-cost-plan';
import {SKU_COST_LOOKUP} from '../lib/commerce-queries';

export async function planRows(userId:string):Promise<PlanRow[]> {
  const rows=await database().prepare(`SELECT pv.id AS variant_id,pv.provider,pv.sku,pv.stock,pv.stock_places,pv.cost AS store_cost,pv.manual_cost,pv.cost_usd,COALESCE(pv.manual_cost,NULLIF(pv.cost,0),sk.manual_cost,NULLIF(sk.cost,0),0) AS effective_cost FROM product_variants pv LEFT JOIN LATERAL (${SKU_COST_LOOKUP('pv.provider',"NULLIF(pv.sku,'')",'pv.user_id')}) sk ON TRUE WHERE pv.user_id=? ORDER BY pv.id`).bind(userId).all<Record<string,unknown>>();
  const number=(value:unknown)=>value===null||value===undefined?null:Number(value);
  return rows.results.map(row=>({variant_id:Number(row.variant_id),provider:String(row.provider),sku:row.sku?String(row.sku):null,stock:number(row.stock),stock_places:row.stock_places,store_cost:Number(row.store_cost)||0,manual_cost:number(row.manual_cost),cost_usd:number(row.cost_usd),effective_cost:Number(row.effective_cost)||0}));
}
async function periods(userId:string):Promise<CostPeriod[]> {
  const rows=await database().prepare('SELECT variant_id,until_at,cost,import_id FROM product_cost_periods WHERE user_id=? ORDER BY until_at').bind(userId).all<Record<string,unknown>>();
  return rows.results.map(row=>({variantId:Number(row.variant_id),until:argentinaDay(String(row.until_at)),cost:Number(row.cost),importId:row.import_id==null?null:Number(row.import_id)}));
}

// Todo junto o nada. reviewed: la persona revisó esos costos (vuelve a contar el plazo de 3 meses).
async function savePlan(userId:string,plan:CostPlan,reviewed:boolean) {
  const now=new Date().toISOString(),db=database(),statements=[];
  for(let index=0;index<plan.remove.length;index+=1000) {
    const rows=plan.remove.slice(index,index+1000);
    statements.push(db.prepare('DELETE FROM product_cost_periods p USING unnest(?::bigint[],?::text[]) AS r(id,until_at) WHERE p.user_id=? AND p.variant_id=r.id AND p.until_at=r.until_at').bind(rows.map(row=>row.variantId),rows.map(row=>argentinaDayStart(row.until)),userId));
  }
  for(let index=0;index<plan.add.length;index+=1000) {
    const rows=plan.add.slice(index,index+1000);
    statements.push(db.prepare('INSERT INTO product_cost_periods (user_id,variant_id,until_at,cost,import_id,created_at) SELECT ?,a.id,a.until_at,a.cost,NULL,? FROM unnest(?::bigint[],?::text[],?::double precision[]) AS a(id,until_at,cost) ON CONFLICT (user_id,variant_id,until_at) DO NOTHING').bind(userId,now,rows.map(row=>row.variantId),rows.map(row=>argentinaDayStart(row.until)),rows.map(row=>row.cost)));
  }
  // Al volver al costo de la tienda la fecha queda igual: así el resumen se entera del cambio.
  for(let index=0;index<plan.set.length;index+=1000) {
    const rows=plan.set.slice(index,index+1000);
    statements.push(db.prepare(`UPDATE product_variants AS pv SET manual_cost=u.cost,cost_usd=u.usd,${reviewed?'manual_cost_updated_at':'synced_at'}=? FROM unnest(?::bigint[],?::double precision[],?::double precision[]) AS u(id,cost,usd) WHERE pv.id=u.id AND pv.user_id=?`).bind(now,rows.map(row=>row.variantId),rows.map(row=>row.cost),rows.map(row=>row.usd),userId));
  }
  if(statements.length)await db.batch(statements);
}

type SaveOptions={from:string|null;forget?:boolean;moved?:Map<number,number>;reviewed?:boolean;rows?:PlanRow[];skip?:Set<number>};
export async function saveProductCosts(userId:string,edits:CostEdit[],options:SaveOptions) {
  const [rows,links,saved]=await Promise.all([options.rows??planRows(userId),listStockLinks(userId),periods(userId)]);
  const plan=planProductCosts({rows,links,edits,periods:saved,from:options.from,forget:options.forget,moved:options.moved,skip:options.skip});
  await savePlan(userId,plan,options.reviewed??true);
  return plan;
}
// Al decir de qué sale un pack: si no tenía costo, toma el de sus productos.
export const fillLinkedCosts=(userId:string)=>saveProductCosts(userId,[],{from:null,reviewed:false});

const today=()=>argentinaDay(new Date().toISOString());
export async function refreshDollarCosts(userId:string,rate:number|null) {
  const rows=await planRows(userId),edits=dollarEdits(rows,rate);
  if(edits.length)await saveProductCosts(userId,edits,{from:today(),reviewed:false,rows});
  return edits.length;
}
export async function hasDollarCosts(userId:string) {
  return Boolean(await database().prepare('SELECT 1 AS found FROM product_variants WHERE user_id=? AND cost_usd IS NOT NULL LIMIT 1').bind(userId).first<{found:number}>());
}
export async function usersWithDollarCosts() {
  const rows=await database().prepare("SELECT DISTINCT user_id FROM product_variants WHERE cost_usd IS NOT NULL").all<{user_id:string}>();
  return rows.results.map(row=>row.user_id);
}

// La tienda cambió un costo en Tiendanube o Shopify: vale desde hoy. Se llama antes de guardar los productos y devuelve
// los que cambian, con el costo de antes.
export async function keepStoreCosts(userId:string,provider:string,costs:Array<{id:string;cost:number}>) {
  const list=costs.filter(row=>row.cost>0),moved=new Map<number,number>();
  for(let index=0;index<list.length;index+=1000) {
    const rows=await database().prepare(`WITH moved AS (SELECT pv.id,pv.cost FROM product_variants pv JOIN jsonb_to_recordset(?::jsonb) AS v(id text,cost double precision) ON v.id=pv.external_variant_id WHERE pv.user_id=? AND pv.provider=? AND pv.manual_cost IS NULL AND pv.cost>0 AND ABS(pv.cost-v.cost)>=0.005),
      kept AS (INSERT INTO product_cost_periods (user_id,variant_id,until_at,cost,import_id,created_at) SELECT ?,id,?,cost,NULL,? FROM moved ON CONFLICT (user_id,variant_id,until_at) DO NOTHING)
      SELECT id,cost FROM moved`).bind(JSON.stringify(list.slice(index,index+1000)),userId,provider,userId,argentinaDayStart(today()),new Date().toISOString()).all<{id:number;cost:number}>();
    for(const row of rows.results)moved.set(Number(row.id),Number(row.cost));
  }
  return moved;
}
export async function followStoreCosts(userId:string,moved:Map<number,number>) {
  if(moved.size)await saveProductCosts(userId,[],{from:today(),moved,reviewed:false});
}
