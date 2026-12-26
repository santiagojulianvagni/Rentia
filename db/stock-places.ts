import {database} from './client';
import type {StockLocation} from '../lib/stock-places';

// En cuántos depósitos de la tienda hay stock, y cuántos de esos todavía no tienen nombre.
export async function placedLocations(userId:string,provider:string) {
  const row=await database().prepare("SELECT COUNT(DISTINCT place->>'id') AS used,COUNT(DISTINCT CASE WHEN l.location_id IS NULL THEN place->>'id' END) AS unnamed FROM product_variants pv CROSS JOIN LATERAL jsonb_array_elements(pv.stock_places) AS place LEFT JOIN stock_locations l ON l.user_id=pv.user_id AND l.provider=pv.provider AND l.location_id=place->>'id' WHERE pv.user_id=? AND pv.provider=? AND pv.stock_places IS NOT NULL")
    .bind(userId,provider).first<{used:number;unnamed:number}>();
  return {used:Number(row?.used||0),unnamed:Number(row?.unnamed||0)};
}

// Nombres de los depósitos. complete: es la lista entera de la tienda (reemplaza a la anterior); si no, se suman.
export async function saveStockLocations(userId:string,provider:string,locations:StockLocation[],complete:boolean) {
  const now=new Date().toISOString();
  await database().batch([
    ...(complete?[database().prepare('DELETE FROM stock_locations WHERE user_id=? AND provider=?').bind(userId,provider)]:[]),
    ...locations.map(item=>database().prepare('INSERT INTO stock_locations (user_id,provider,location_id,name,is_default,updated_at) VALUES (?,?,?,?,?,?) ON CONFLICT (user_id,provider,location_id) DO NOTHING').bind(userId,provider,item.id,item.name,item.isDefault,now)),
  ]);
}

export async function listStockLocations(userId:string):Promise<StockLocation[]> {
  const rows=await database().prepare('SELECT provider,location_id,name,is_default FROM stock_locations WHERE user_id=? ORDER BY is_default DESC,name').bind(userId).all<{provider:string;location_id:string;name:string;is_default:number}>();
  return rows.results.map(row=>({provider:row.provider,id:row.location_id,name:row.name,isDefault:Boolean(row.is_default)}));
}
