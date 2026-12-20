import {database} from './client';
import type {PlannedPayment,PlannedPaymentInput} from '../lib/planned-payments';
import {MAX_STOCK_LINKS,type StockLink} from '../lib/inventory-plan';

// Pagos anotados para el Cashflow (pedidos de stock desde Inventario) y vínculos de stock entre una
// publicación de Mercado Libre y un producto de la tienda. Todo filtrado por la tienda (user_id).

const PLANNED_COLUMNS='id,name,amount,due_date,variant_id,units,daily_units';
const plannedRow=(row:Record<string,unknown>):PlannedPayment=>({id:Number(row.id),name:String(row.name),amount:Number(row.amount),date:String(row.due_date),variantId:row.variant_id==null?null:Number(row.variant_id),units:row.units==null?null:Number(row.units),dailyUnits:row.daily_units==null?null:Number(row.daily_units)});

export async function listPlannedPayments(userId:string) {
  const rows=await database().prepare(`SELECT ${PLANNED_COLUMNS} FROM planned_payments WHERE user_id=? ORDER BY due_date,id`).bind(userId).all<Record<string,unknown>>();
  return rows.results.map(plannedRow);
}

export async function countPlannedPayments(userId:string) {
  const row=await database().prepare('SELECT COUNT(*) AS total FROM planned_payments WHERE user_id=?').bind(userId).first<{total:number|string}>();
  return Number(row?.total||0);
}

export async function createPlannedPayment(userId:string,input:PlannedPaymentInput) {
  const row=await database().prepare(`INSERT INTO planned_payments (user_id,name,amount,due_date,variant_id,units,daily_units,created_at) VALUES (?,?,?,?,?,?,?,?) RETURNING ${PLANNED_COLUMNS}`)
    .bind(userId,input.name,input.amount,input.date,input.variantId,input.units,input.dailyUnits??null,new Date().toISOString()).first<Record<string,unknown>>();
  return row?plannedRow(row):null;
}

export async function deletePlannedPayment(userId:string,id:number) {
  return Boolean(await database().prepare('DELETE FROM planned_payments WHERE id=? AND user_id=? RETURNING id').bind(id,userId).first<{id:number}>());
}

export async function listStockLinks(userId:string):Promise<StockLink[]> {
  const rows=await database().prepare('SELECT meli_variant_id,store_variant_id,same FROM stock_links WHERE user_id=? ORDER BY created_at').bind(userId).all<Record<string,unknown>>();
  return rows.results.map(row=>({meliVariantId:Number(row.meli_variant_id),storeVariantId:Number(row.store_variant_id),same:Boolean(row.same)}));
}

// Guarda la respuesta ("es el mismo stock" o "son distintos"); si ya había una para el par, la cambia.
// Hasta MAX_STOCK_LINKS respuestas por tienda (cambiar una que ya está siempre se puede): null si no entra.
export async function saveStockLink(userId:string,link:StockLink) {
  const row=await database().prepare('INSERT INTO stock_links (user_id,meli_variant_id,store_variant_id,same,created_at) SELECT ?,?,?,(?::int<>0),? WHERE (SELECT COUNT(*) FROM stock_links WHERE user_id=?)<? OR EXISTS (SELECT 1 FROM stock_links WHERE user_id=? AND meli_variant_id=? AND store_variant_id=?) ON CONFLICT (user_id,meli_variant_id,store_variant_id) DO UPDATE SET same=EXCLUDED.same,created_at=EXCLUDED.created_at RETURNING user_id')
    .bind(userId,link.meliVariantId,link.storeVariantId,link.same,new Date().toISOString(),userId,MAX_STOCK_LINKS,userId,link.meliVariantId,link.storeVariantId).first<{user_id:string}>();
  return row?link:null;
}

export async function deleteStockLink(userId:string,meliVariantId:number,storeVariantId:number) {
  return Boolean(await database().prepare('DELETE FROM stock_links WHERE user_id=? AND meli_variant_id=? AND store_variant_id=? RETURNING user_id').bind(userId,meliVariantId,storeVariantId).first<{user_id:string}>());
}

// La publicación tiene que ser de Mercado Libre y el producto, de la tienda (y los dos, de esta cuenta).
export async function stockPairBelongsToUser(userId:string,meliVariantId:number,storeVariantId:number) {
  const rows=await database().prepare('SELECT id,provider FROM product_variants WHERE user_id=? AND id IN (?,?)').bind(userId,meliVariantId,storeVariantId).all<{id:number|string;provider:string}>();
  const provider=new Map(rows.results.map(row=>[Number(row.id),String(row.provider)]));
  return provider.get(meliVariantId)==='mercadolibre'&&provider.has(storeVariantId)&&provider.get(storeVariantId)!=='mercadolibre';
}
