// Inventario: estado de cada producto, plata en stock y pedido sugerido (cuánto pedir y cuándo).
// El ritmo de venta sale siempre de los últimos 30 días, aunque el panel muestre otro período.
//
// Reglas (todas con el ritmo = unidades vendidas en 30 días / 30):
// - Te alcanza para = stock / ritmo.
// - Punto de pedido = ritmo × (días que tarda en llegarte + colchón).
// - Cuándo pedir = cuando el stock llegue al punto de pedido: (stock − punto de pedido) / ritmo días.
// - Cuánto pedir = ritmo × días que querés cubrir. Si ya pasaste el punto de pedido, se suma lo que
//   te falta para llegar: ritmo × (llegada + colchón + cobertura) − stock.
// - Sobrestock: stock para más de 180 días. Lo que sobra = stock − ritmo × 180.
// - Sin movimiento: tiene stock y no se vendió nada en 30 días.

export const PACE_DAYS=30;
export const OVERSTOCK_DAYS=180;
export const ORDER_SOON_DAYS=15;
export type InventoryStatus='pedir'|'pronto'|'saludable'|'sobrestock'|'sin_movimiento'|'sin_stock'|'no_controla';
export type PlanSettings={leadDays:number;safetyDays:number;coverDays:number};
export const DEFAULT_PLAN:PlanSettings={leadDays:30,safetyDays:7,coverDays:60};
export type InventoryInput={stock:number|null;unitsSold:number;unitCost:number};

export const INVENTORY_LABELS:Record<InventoryStatus,string>={pedir:'Pedir ya',pronto:'Pedir pronto',saludable:'Saludable',sobrestock:'Sobrestock',sin_movimiento:'Sin movimiento',sin_stock:'Sin stock',no_controla:'No controla stock'};

const whole=(value:number)=>Math.max(0,Math.ceil(value-1e-9));

export function inventoryPlan(row:InventoryInput,settings:PlanSettings=DEFAULT_PLAN,paceDays=PACE_DAYS) {
  const stock=row.stock===null?null:Math.max(0,Number(row.stock)||0);
  const cost=Math.max(0,Number(row.unitCost)||0);
  const rate=paceDays>0?Math.max(0,Number(row.unitsSold)||0)/paceDays:0;
  const lead=Math.max(0,settings.leadDays),safety=Math.max(0,settings.safetyDays),cover=Math.max(0,settings.coverDays);
  const days=stock!==null&&rate>0?stock/rate:null;
  const value=(stock??0)*cost;
  const reorderPoint=rate*(lead+safety);
  const daysToOrder=stock!==null&&rate>0?(stock-reorderPoint)/rate:null;
  const late=daysToOrder!==null&&daysToOrder<=0;
  const orderQty=rate>0?whole(late?rate*(lead+safety+cover)-(stock??0):rate*cover):0;
  const extraUnits=stock!==null&&days!==null&&days>OVERSTOCK_DAYS?Math.max(0,Math.floor(stock-rate*OVERSTOCK_DAYS)):0;
  let status:InventoryStatus;
  if(stock===null)status='no_controla';
  else if(stock<=0)status='sin_stock';
  else if(rate<=0)status='sin_movimiento';
  else if(late)status='pedir';
  else if(daysToOrder!==null&&daysToOrder<=ORDER_SOON_DAYS)status='pronto';
  else if(days!==null&&days>OVERSTOCK_DAYS)status='sobrestock';
  else status='saludable';
  return {stock,cost,rate,days,value,reorderPoint,daysToOrder,orderQty,orderValue:orderQty*cost,extraUnits,extraValue:extraUnits*cost,status};
}

export type PlannedRow<T>=T&{plan:ReturnType<typeof inventoryPlan>};

// "Pedir ya": se vende y ya pasó el punto de pedido, o se quedó sin stock vendiéndose.
export const orderNow=(plan:ReturnType<typeof inventoryPlan>)=>plan.status==='pedir'||plan.status==='sin_stock'&&plan.rate>0;
// Número del menú lateral: productos para pedir ya, con la misma regla que la pantalla. paceDays son
// los días de las ventas que se pasan (el período elegido si no son los últimos 30).
export function orderNowCount(rows:Array<{stock:number|null;units_sold:number;effective_cost:number}>,paceDays=PACE_DAYS,settings:PlanSettings=DEFAULT_PLAN) {
  return rows.filter(row=>orderNow(inventoryPlan({stock:row.stock,unitsSold:row.units_sold,unitCost:row.effective_cost},settings,paceDays))).length;
}

// Totales para las tarjetas: valor del stock al costo, plata parada (sin ventas en 30 días), stock
// de más (lo que pasa de 6 meses) y el próximo pedido. Los productos sin costo cargado no suman
// plata: se cuentan aparte para avisarlo.
export function inventoryTotals<T>(rows:PlannedRow<T>[]) {
  const tracked=rows.filter(row=>row.plan.stock!==null);
  const dead=tracked.filter(row=>row.plan.status==='sin_movimiento').sort((a,b)=>b.plan.value-a.plan.value);
  const extra=tracked.filter(row=>row.plan.extraUnits>0);
  const next=tracked.filter(row=>row.plan.rate>0&&row.plan.status!=='sobrestock'&&row.plan.daysToOrder!==null).sort((a,b)=>a.plan.daysToOrder!-b.plan.daysToOrder!)[0]||null;
  const value=tracked.reduce((sum,row)=>sum+row.plan.value,0);
  const deadValue=dead.reduce((sum,row)=>sum+row.plan.value,0);
  return {
    value,units:tracked.reduce((sum,row)=>sum+(row.plan.stock||0),0),
    dead,deadValue,deadShare:value>0?deadValue/value:0,
    extra,extraValue:extra.reduce((sum,row)=>sum+row.plan.extraValue,0),
    next,
    missingCost:tracked.filter(row=>(row.plan.stock||0)>0&&row.plan.cost<=0).length,
    untracked:rows.length-tracked.length,
  };
}

// Fecha (día de Argentina) dentro de N días, contando desde hoy.
export function dayFromToday(days:number,now:number) {
  const today=new Date(now-3*60*60*1000).toISOString().slice(0,10);
  const date=new Date(`${today}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate()+Math.max(0,Math.floor(days)));
  return date.toISOString().slice(0,10);
}

// Tiempo de llegada sacado de Importaciones: lo que tardó la importación del producto, desde el primer
// pago con fecha (la seña, cuando se encarga) hasta la llegada. Se usa la última que ya llegó; si
// ninguna llegó, la última con fecha de llegada estimada. Entre 1 y 365 días.
type LeadImport={name:string;variantId:number|null;arrivalDate:string|null;received:boolean;payments:Array<{date:string|null}>};
export type ImportLead={days:number;name:string;from:string;to:string;received:boolean};
const dayNumber=(date:string)=>Math.round(Date.parse(`${date}T00:00:00Z`)/86_400_000);
export function importLeadDays(imports:LeadImport[],variantId:number):ImportLead|null {
  const found:ImportLead[]=[];
  for(const item of imports){
    if(item.variantId!==variantId||!item.arrivalDate)continue;
    const dates=item.payments.map(payment=>payment.date).filter((date):date is string=>Boolean(date)&&date!<=item.arrivalDate!).sort();
    if(!dates.length)continue;
    const days=dayNumber(item.arrivalDate)-dayNumber(dates[0]);
    if(!(days>=1))continue;
    found.push({days:Math.min(365,days),name:item.name,from:dates[0],to:item.arrivalDate,received:item.received});
  }
  return found.sort((a,b)=>Number(b.received)-Number(a.received)||b.to.localeCompare(a.to))[0]||null;
}

// Mismo stock contado dos veces: una publicación de Mercado Libre y un producto de la tienda que
// pueden ser lo mismo (mismo SKU, o un nombre muy parecido) y que tienen stock los dos.
// "Muy parecido": de las palabras del nombre más corto (sin acentos ni palabras como "de", "con",
// "para"), al menos el 80 % está en el otro, y son 2 palabras o más.
export type StockLink={meliVariantId:number;storeVariantId:number;same:boolean};
// Respuestas guardadas por tienda como máximo (se cargan todas en cada visita a Inventario).
export const MAX_STOCK_LINKS=2000;
type StockRow={variant_id:number;provider:string;sku:string|null;product_name:string;stock:number|null;units_sold:number};
const STOP_WORDS=new Set(['de','del','la','el','los','las','y','e','o','con','para','en','por','un','una','sin','al','a']);
export function nameWords(name:string) {
  return [...new Set(name.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').split(' ').filter(word=>word.length>1&&!STOP_WORDS.has(word)))];
}
export function nameSimilarity(a:string,b:string) {
  const first=nameWords(a),second=new Set(nameWords(b));
  const [short,long]=first.length<=second.size?[first,second]:[[...second],new Set(first)];
  if(short.length<2)return 0;
  return short.filter(word=>long.has(word)).length/short.length;
}
export const SIMILAR_NAME=0.8;
export type StockDuplicate<T>={meli:T;store:T;reason:'sku'|'nombre'};
// Misma cuenta que nameSimilarity, pero sin comparar cada publicación con cada producto (con catálogos de
// miles de productos eso trababa la pantalla): las palabras de cada nombre se arman una sola vez y solo se
// miran los productos que comparten alguna palabra o el SKU. Palabras sin repetir, así que lo que comparten
// sobre las del nombre más corto es lo mismo que nameSimilarity. Con empate gana el primero, como antes.
export function stockDuplicates<T extends StockRow>(rows:T[],links:StockLink[]):StockDuplicate<T>[] {
  const answered=new Set(links.map(link=>`${link.meliVariantId}:${link.storeVariantId}`));
  const linkedMeli=new Set(links.filter(link=>link.same).map(link=>link.meliVariantId));
  const withStock=(row:T)=>row.stock!==null&&row.stock>0;
  const stores=rows.filter(row=>row.provider!=='mercadolibre'&&withStock(row));
  const storeWords=stores.map(store=>nameWords(store.product_name));
  const byWord=new Map<string,number[]>(),bySku=new Map<string,number[]>();
  stores.forEach((store,index)=>{
    for(const word of storeWords[index]){const list=byWord.get(word);if(list)list.push(index);else byWord.set(word,[index]);}
    const sku=store.sku?.trim().toLowerCase();
    if(sku){const list=bySku.get(sku);if(list)list.push(index);else bySku.set(sku,[index]);}
  });
  const shared=new Int32Array(stores.length);
  const result:StockDuplicate<T>[]=[];
  for(const meli of rows){
    if(meli.provider!=='mercadolibre'||!withStock(meli)||linkedMeli.has(meli.variant_id))continue;
    const words=nameWords(meli.product_name),touched:number[]=[];
    for(const word of words)for(const index of byWord.get(word)||[]){if(!shared[index])touched.push(index);shared[index]++;}
    const skuMatches=new Set(bySku.get(meli.sku?.trim().toLowerCase()||'')||[]);
    let best:{index:number;reason:'sku'|'nombre';score:number}|null=null;
    for(const index of new Set([...touched,...skuMatches])){
      if(answered.has(`${meli.variant_id}:${stores[index].variant_id}`))continue;
      const short=Math.min(words.length,storeWords[index].length);
      const score=skuMatches.has(index)?2:short<2?0:shared[index]/short;
      if(score>=SIMILAR_NAME&&(!best||score>best.score||score===best.score&&index<best.index))best={index,reason:score===2?'sku':'nombre',score};
    }
    for(const index of touched)shared[index]=0;
    if(best)result.push({meli,store:stores[best.index],reason:best.reason});
  }
  return result;
}

// Con el vínculo confirmado ("es el mismo stock"): la publicación de Mercado Libre deja de contarse
// aparte (su stock es el mismo que el de la tienda) y sus ventas se suman al ritmo del producto de la
// tienda, porque las dos ventas salen del mismo stock.
export function mergeLinkedStock<T extends StockRow>(rows:T[],links:StockLink[]) {
  const byId=new Map(rows.map(row=>[row.variant_id,row]));
  const merged=new Map<number,{units:number;names:Array<{variantId:number;name:string}>}>();
  const hidden=new Set<number>();
  for(const link of links){
    if(!link.same||hidden.has(link.meliVariantId))continue;
    const meli=byId.get(link.meliVariantId),store=byId.get(link.storeVariantId);
    if(!meli||!store||meli.provider!=='mercadolibre'||store.provider==='mercadolibre')continue;
    hidden.add(meli.variant_id);
    const entry=merged.get(store.variant_id)||{units:0,names:[]};
    entry.units+=Math.max(0,Number(meli.units_sold)||0);entry.names.push({variantId:meli.variant_id,name:meli.product_name});
    merged.set(store.variant_id,entry);
  }
  return rows.filter(row=>!hidden.has(row.variant_id)).map(row=>{
    const entry=merged.get(row.variant_id);
    return entry?{...row,units_sold:row.units_sold+entry.units,linkedMeli:entry.names}:{...row,linkedMeli:[] as Array<{variantId:number;name:string}>};
  });
}
