import {database} from './client';
import type {PlannedPayment,PlannedPaymentInput} from '../lib/planned-payments';
import type {StockLink} from '../lib/inventory-plan';

// Pagos anotados para el Cashflow (pedidos de stock desde Inventario) y vínculos de stock (publicaciones
// repetidas, packs y combos que salen del stock de otro producto). Todo filtrado por la tienda (user_id).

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
  const rows=await database().prepare('SELECT meli_variant_id,store_variant_id,same,units FROM stock_links WHERE user_id=? ORDER BY created_at,store_variant_id').bind(userId).all<Record<string,unknown>>();
  return rows.results.map(row=>({meliVariantId:Number(row.meli_variant_id),storeVariantId:Number(row.store_variant_id),same:Boolean(row.same),units:Number(row.units||1)}));
}

// Guarda las respuestas ("salen del mismo stock", con cuántas unidades usa, o "son distintos"); si ya había
// una para el par, la cambia. Todas juntas o ninguna.
const upsertLink=(userId:string,link:StockLink,stamp:string)=>database().prepare('INSERT INTO stock_links (user_id,meli_variant_id,store_variant_id,same,units,created_at) VALUES (?,?,?,(?::int<>0),?,?) ON CONFLICT (user_id,meli_variant_id,store_variant_id) DO UPDATE SET same=EXCLUDED.same,units=EXCLUDED.units,created_at=EXCLUDED.created_at')
  .bind(userId,link.meliVariantId,link.storeVariantId,link.same,link.units??1,stamp);
export async function saveStockLinks(userId:string,links:StockLink[]) {
  if(!links.length)return;
  const stamp=new Date().toISOString();
  await database().batch(links.map(link=>upsertLink(userId,link,stamp)));
}

// Qué lleva un combo: reemplaza lo que había. Sin productos, deja de ser un combo (se cuenta aparte).
export async function saveComboParts(userId:string,variantId:number,parts:Array<{variantId:number;units:number}>) {
  const stamp=new Date().toISOString();
  await database().batch([
    database().prepare('DELETE FROM stock_links WHERE user_id=? AND meli_variant_id=? AND same').bind(userId,variantId),
    ...parts.map(part=>upsertLink(userId,{meliVariantId:variantId,storeVariantId:part.variantId,same:true,units:part.units},stamp)),
  ]);
}

export async function deleteStockLink(userId:string,meliVariantId:number,storeVariantId:number) {
  return Boolean(await database().prepare('DELETE FROM stock_links WHERE user_id=? AND meli_variant_id=? AND store_variant_id=? RETURNING user_id').bind(userId,meliVariantId,storeVariantId).first<{user_id:string}>());
}

// ¿Todos estos productos son de esta cuenta?
export async function variantsBelongToUser(userId:string,variantIds:number[]) {
  const ids=[...new Set(variantIds)];
  if(!ids.length)return false;
  const row=await database().prepare(`SELECT COUNT(*) AS total FROM product_variants WHERE user_id=? AND id IN (${ids.map(()=>'?').join(',')})`).bind(userId,...ids).first<{total:number|string}>();
  return Number(row?.total||0)===ids.length;
}
