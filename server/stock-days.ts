import { analyticsWindow, getProductAnalyticsData } from '../db/database';
import { listStockLinks } from '../db/inventory-cash';
import { saveStockDay, stockPace, usersWithoutStockDay } from '../db/inventory-state';
import { inventoryTotals } from '../lib/inventory-plan';
import { argentinaDay } from '../lib/local-date';
import type { StockDay } from '../lib/stock-history';
import { DEFAULT_STOCK_PLAN, plannedStock, type StockRow } from '../lib/stock-plan';

export const paceSince=()=>({month:analyticsWindow(30).since,quarter:analyticsWindow(90).since,year:analyticsWindow(365).since});

// La foto del stock de hoy, con las mismas cuentas que Inventario. La guarda la tarea de la mañana o, si todavía no
// corrió, la primera visita del día.
export async function recordStockDay(userId:string,now=new Date()):Promise<StockDay> {
  const [data,links,{units30}]=await Promise.all([getProductAnalyticsData(userId,30),listStockLinks(userId),stockPace(userId,paceSince())]);
  const rows=(data.catalog as unknown as Array<StockRow&{rentia_archived:number}>).filter(row=>!Number(row.rentia_archived)).map(row=>({...row,units_sold:units30.get(Number(row.variant_id))||0}));
  const totals=inventoryTotals(plannedStock(rows,links,[],DEFAULT_STOCK_PLAN)),item={day:argentinaDay(now.toISOString()),value:Math.round(totals.value*100)/100,units:Math.round(totals.units),deadValue:Math.round(totals.deadValue*100)/100};
  await saveStockDay(userId,item);
  return item;
}

const TIME_LIMIT=30_000;
export async function dailyStockDays(now=new Date()) {
  const result={saved:0,failed:0},started=Date.now();
  for(const userId of await usersWithoutStockDay(argentinaDay(now.toISOString()),500)) {
    if(Date.now()-started>TIME_LIMIT)break;
    try{await recordStockDay(userId,now);result.saved++;}catch{result.failed++;}
  }
  return result;
}
