import { z } from 'zod';
import { getInventorySettings, listStockDays, saveInventorySettings, stockPace } from '../../../db/inventory-state';
import { argentinaDay } from '../../../lib/local-date';
import { HISTORY_DAYS } from '../../../lib/stock-history';
import { route } from '../../../server/http/route';
import { paceSince, recordStockDay } from '../../../server/stock-days';

// Inventario: cómo compra la tienda (tiempo de llegada, colchón y cobertura), el ritmo de cada producto y el
// historial del stock.
const Settings=z.object({leadDays:z.number().int().min(1).max(365),safetyDays:z.number().int().min(0).max(90),coverDays:z.number().int().min(7).max(365)});

export const GET=route({},async({user})=>{
  const now=Date.now(),today=argentinaDay(new Date(now).toISOString());
  const [settings,{pace},history]=await Promise.all([getInventorySettings(user.id),stockPace(user.id,paceSince()),listStockDays(user.id,argentinaDay(new Date(now-(HISTORY_DAYS+1)*86_400_000).toISOString()))]);
  // La primera visita del día guarda la foto si la tarea de la mañana todavía no pasó. Si falla, no frena la pantalla.
  if(history.at(-1)?.day!==today)await recordStockDay(user.id).then(item=>history.push(item)).catch(()=>undefined);
  return {settings,pace,history};
});

export const PUT=route({access:'manager',origin:'same',body:Settings,invalidBody:'invalid_inventory_settings'},async({user,body})=>{
  await saveInventorySettings(user.id,body);
  return {settings:await getInventorySettings(user.id)};
});
