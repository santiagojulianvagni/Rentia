// La regla única de Inventario: cuánto tarda en llegar cada producto y qué conviene pedir. La usan la pantalla, la
// campanita, los mails y el número del menú, siempre con las ventas de los últimos 30 días.
import {DEFAULT_PLAN,PACE_DAYS,importLeadDays,inventoryPlan,orderNow,type ImportLead,type PlanSettings,type PlannedRow,type StockLink} from './inventory-plan';
import {incomingByProduct,type Incoming,type ProductSupplier} from './stock-orders';
import {mergeLinkedStock,type LinkedProduct,type PackRow} from './stock-packs';

// from: lo cargó la tienda para ese producto, o sale de su última importación.
export type Lead={days:number;from:'producto'}|{days:number;from:'importacion';item:ImportLead};
export type StockPlan={settings:PlanSettings;leads:Record<string,Lead>;boxes:Record<string,number>};
export const DEFAULT_STOCK_PLAN:StockPlan={settings:DEFAULT_PLAN,leads:{},boxes:{}};
type ImportLike=Parameters<typeof importLeadDays>[0][number];

export function buildStockPlan(settings:PlanSettings|null,suppliers:ProductSupplier[],imports:ImportLike[]):StockPlan {
  const leads:StockPlan['leads']={},boxes:StockPlan['boxes']={};
  for(const id of new Set(imports.flatMap(item=>item.lines.map(line=>line.variantId)))) {
    const item=id===null?null:importLeadDays(imports,id);
    if(item)leads[String(id)]={days:item.days,from:'importacion',item};
  }
  for(const item of suppliers) {
    if(item.leadDays)leads[String(item.variantId)]={days:item.leadDays,from:'producto'};
    if(item.boxSize>1)boxes[String(item.variantId)]=item.boxSize;
  }
  return {settings:settings||DEFAULT_PLAN,leads,boxes};
}
export const leadOf=(plan:StockPlan,variantId:number)=>plan.leads[String(variantId)]?.days??plan.settings.leadDays;

export type StockRow=PackRow&{stock_places?:unknown};
export type Planned<T>=PlannedRow<T&{linkedStock:LinkedProduct[];fullUnits:number}>;
export function plannedStock<T extends StockRow>(rows:T[],links:StockLink[],incoming:Incoming[],plan:StockPlan,paceDays=PACE_DAYS):Planned<T>[] {
  const coming=incomingByProduct(rows,links,incoming);
  return mergeLinkedStock(rows,links).map(row=>({...row,plan:inventoryPlan({stock:row.stock,unitsSold:row.units_sold,unitCost:row.effective_cost,incoming:coming.get(row.variant_id),boxSize:plan.boxes[String(row.variant_id)]},{...plan.settings,leadDays:leadOf(plan,row.variant_id)},paceDays)}));
}

// Lo que hay que pedir ya, lo más urgente primero.
export type ToOrder={name:string;stock:number;days:number;lead:number};
export function toOrder(rows:StockRow[],links:StockLink[],incoming:Incoming[],plan:StockPlan):ToOrder[] {
  return plannedStock(rows,links,incoming,plan).filter(row=>orderNow(row.plan)).map(row=>({name:row.product_name,stock:row.plan.stock||0,days:row.plan.days||0,lead:leadOf(plan,row.variant_id)})).sort((a,b)=>a.days-a.lead-(b.days-b.lead)||a.name.localeCompare(b.name,'es'));
}
