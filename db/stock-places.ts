import {database} from './client';
import type {StockLocation} from '../lib/stock-places';

// Nombres de los depósitos que la tienda tiene cargados. Se reemplazan todos juntos en cada sincronización.
export async function saveStockLocations(userId:string,provider:string,locations:StockLocation[]) {
  const now=new Date().toISOString();
  await database().batch([
    database().prepare('DELETE FROM stock_locations WHERE user_id=? AND provider=?').bind(userId,provider),
    ...locations.map(item=>database().prepare('INSERT INTO stock_locations (user_id,provider,location_id,name,is_default,updated_at) VALUES (?,?,?,?,?,?) ON CONFLICT (user_id,provider,location_id) DO NOTHING').bind(userId,provider,item.id,item.name,item.isDefault,now)),
  ]);
}

export async function listStockLocations(userId:string):Promise<StockLocation[]> {
  const rows=await database().prepare('SELECT provider,location_id,name,is_default FROM stock_locations WHERE user_id=? ORDER BY is_default DESC,name').bind(userId).all<{provider:string;location_id:string;name:string;is_default:number}>();
  return rows.results.map(row=>({provider:row.provider,id:row.location_id,name:row.name,isDefault:Boolean(row.is_default)}));
}
