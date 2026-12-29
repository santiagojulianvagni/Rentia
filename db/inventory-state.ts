import {database} from './client';
import type {PlanSettings} from '../lib/inventory-plan';
import type {StockDay} from '../lib/stock-history';
import type {StockPace} from '../lib/stock-pace';

// Inventario: cómo compra la tienda (tiempo de llegada, colchón y cobertura), ritmo de venta e historial del stock.

export async function getInventorySettings(userId:string):Promise<PlanSettings|null> {
  const row=await database().prepare('SELECT lead_days,safety_days,cover_days FROM inventory_settings WHERE user_id=?').bind(userId).first<Record<string,unknown>>();
  return row?{leadDays:Number(row.lead_days),safetyDays:Number(row.safety_days),coverDays:Number(row.cover_days)}:null;
}

export async function saveInventorySettings(userId:string,settings:PlanSettings) {
  await database().prepare('INSERT INTO inventory_settings (user_id,lead_days,safety_days,cover_days,updated_at) VALUES (?,?,?,?,?) ON CONFLICT (user_id) DO UPDATE SET lead_days=EXCLUDED.lead_days,safety_days=EXCLUDED.safety_days,cover_days=EXCLUDED.cover_days,updated_at=EXCLUDED.updated_at')
    .bind(userId,settings.leadDays,settings.safetyDays,settings.coverDays,new Date().toISOString()).run();
}

// Unidades cobradas de cada variante en 30, 90 y 365 días (desde esas fechas) y cuándo fue la última venta.
export async function stockPace(userId:string,since:{month:string;quarter:string;year:string}):Promise<{pace:StockPace;units30:Map<number,number>}> {
  const rows=(await database().prepare(`SELECT COALESCE(pv.id,base.id) AS variant_id,MAX(o.source_created_at) AS last,
      COALESCE(SUM(oi.quantity) FILTER (WHERE o.source_created_at>=?),0) AS units30,COALESCE(SUM(oi.quantity) FILTER (WHERE o.source_created_at>=?),0) AS units90,COALESCE(SUM(oi.quantity) FILTER (WHERE o.source_created_at>=?),0) AS units365
    FROM orders o JOIN order_items oi ON oi.user_id=o.user_id AND oi.provider=o.provider AND oi.external_order_id=o.external_order_id
    LEFT JOIN product_variants pv ON pv.user_id=oi.user_id AND pv.provider=COALESCE(oi.source_provider,oi.provider) AND pv.external_variant_id=oi.external_variant_id AND (oi.external_product_id IS NULL OR pv.external_product_id=oi.external_product_id)
    LEFT JOIN product_variants base ON oi.provider='mercadolibre' AND pv.id IS NULL AND base.user_id=oi.user_id AND base.provider=oi.provider AND base.external_product_id=oi.external_product_id AND base.external_variant_id=oi.external_product_id
    WHERE o.user_id=? AND o.payment_status='paid' AND o.status!='cancelled' AND COALESCE(pv.id,base.id) IS NOT NULL GROUP BY 1`).bind(since.month,since.quarter,since.year,userId).all<Record<string,unknown>>()).results;
  return {pace:Object.fromEntries(rows.map(row=>[String(row.variant_id),{units90:Number(row.units90),units365:Number(row.units365),last:row.last==null?null:String(row.last)}])),units30:new Map(rows.map(row=>[Number(row.variant_id),Number(row.units30)]))};
}

export async function listStockDays(userId:string,from:string):Promise<StockDay[]> {
  const rows=await database().prepare('SELECT day,value,units,dead_value FROM stock_days WHERE user_id=? AND day>=? ORDER BY day').bind(userId,from).all<Record<string,unknown>>();
  return rows.results.map(row=>({day:String(row.day),value:Number(row.value),units:Number(row.units),deadValue:Number(row.dead_value)}));
}

export async function saveStockDay(userId:string,item:StockDay) {
  await database().prepare('INSERT INTO stock_days (user_id,day,value,units,dead_value) VALUES (?,?,?,?,?) ON CONFLICT (user_id,day) DO UPDATE SET value=EXCLUDED.value,units=EXCLUDED.units,dead_value=EXCLUDED.dead_value')
    .bind(userId,item.day,item.value,item.units,item.deadValue).run();
}

// Tiendas con productos que todavía no tienen la foto de ese día.
export async function usersWithoutStockDay(day:string,limit:number) {
  const rows=await database().prepare('SELECT DISTINCT pv.user_id FROM product_variants pv WHERE pv.stock IS NOT NULL AND NOT EXISTS (SELECT 1 FROM stock_days sd WHERE sd.user_id=pv.user_id AND sd.day=?) ORDER BY pv.user_id LIMIT ?').bind(day,limit).all<{user_id:string}>();
  return rows.results.map(row=>row.user_id);
}
