import { database } from './client';
import { argentinaDay, argentinaDayStart, argentinaMonth, ARGENTINA_MONTH_SQL } from '../lib/local-date';
import { isDirectProvider } from '../lib/direct-sales';
import { addMonths, monotributoReadStart, MONOTRIBUTO_TABLE, resolveMonotributoSettings, type MonotributoActivity, type MonotributoCategory, type MonotributoSettings } from '../lib/monotributo';

// Termómetro del monotributo: ventas por mes y canal desde monotributoReadStart (14 meses hacia atrás, para
// comparar con la temporada del año anterior) y lo que la tienda dijo de su monotributo.
//
// Regla de las ventas (las mismas que «facturación» en todo el panel):
// · Órdenes de todos los canales (Tiendanube, Shopify, Mercado Libre y ventas directas) cobradas y no
//   canceladas: las devueltas completas quedan afuera. Las devoluciones parciales no se descuentan
//   (las plataformas no informan el monto devuelto de forma pareja).
// · Más lo cargado en «Otros canales» (locales, mayorista, ferias) y la facturación externa.
// · Solo en pesos: las ventas en otra moneda se cuentan aparte y se avisan.
// · Cada venta va al mes de su fecha en hora argentina.

async function readSettings(userId:string):Promise<{settings:MonotributoSettings;savedAt:string|null}> {
  const db=database();
  const [saved,account,arca,settings]=await Promise.all([
    db.prepare('SELECT enabled,category,activity,updated_at FROM monotributo_settings WHERE user_id=?').bind(userId).first<{enabled:number;category:string|null;activity:string;updated_at:string}>(),
    db.prepare('SELECT tax_condition FROM accounts WHERE user_id=?').bind(userId).first<{tax_condition:string|null}>(),
    db.prepare('SELECT iva_condition,monotributo_category FROM arca_settings WHERE user_id=?').bind(userId).first<{iva_condition:string|null;monotributo_category:string|null}>(),
    db.prepare('SELECT tax_setup FROM store_settings WHERE user_id=?').bind(userId).first<{tax_setup:string|null}>(),
  ]);
  let taxRegime:string|null=null;
  try{taxRegime=settings?.tax_setup?String(JSON.parse(settings.tax_setup)?.regime||'')||null:null;}catch{taxRegime=null;}
  const resolved=resolveMonotributoSettings(saved?{enabled:Number(saved.enabled)===1,category:saved.category,activity:saved.activity}:null,
    {arcaCondition:arca?.iva_condition||null,arcaCategory:arca?.monotributo_category||null,taxRegime,profileCondition:account?.tax_condition||null});
  return {settings:resolved,savedAt:saved?.updated_at||null};
}

// Lo único que necesita el menú: false = la tienda dijo (o ARCA dice) que no es monotributista.
export const isMonotributista=async(userId:string)=>(await readSettings(userId)).settings.enabled;

// Ventas con y sin factura desde que la tienda prendió el facturador (como mucho, los 12 meses). «external» es
// la venta que ya tenía factura de otro sistema (por ejemplo, el facturador de Mercado Libre).
export type InvoicedSales={since:string;orders:number;sales:number;missingOrders:number;missingSales:number};
async function invoicedSales(userId:string,windowStart:string):Promise<InvoicedSales|null> {
  const arca=await database().prepare('SELECT start_date,activated_at FROM arca_settings WHERE user_id=?').bind(userId).first<{start_date:string|null;activated_at:string|null}>();
  if(!arca?.activated_at||!arca.start_date)return null;
  const since=[String(arca.start_date).slice(0,10),windowStart].sort()[1];
  const row=await database().prepare(`SELECT COUNT(*) AS orders,COALESCE(SUM(o.total),0) AS sales,COALESCE(SUM(CASE WHEN i.id IS NULL THEN 1 ELSE 0 END),0) AS missing_orders,COALESCE(SUM(CASE WHEN i.id IS NULL THEN o.total ELSE 0 END),0) AS missing_sales
    FROM orders o LEFT JOIN invoices i ON i.user_id=o.user_id AND i.provider=o.provider AND i.external_order_id=o.external_order_id AND i.kind='factura' AND i.status IN ('authorized','external')
    WHERE o.user_id=? AND o.source_created_at>=? AND o.payment_status='paid' AND o.status!='cancelled' AND o.currency='ARS'`).bind(userId,argentinaDayStart(since)).first<{orders:number;sales:number;missing_orders:number;missing_sales:number}>();
  return {since,orders:Number(row?.orders||0),sales:Number(row?.sales||0),missingOrders:Number(row?.missing_orders||0),missingSales:Number(row?.missing_sales||0)};
}

// Productos publicados que cuestan más que el precio máximo por unidad del monotributo (Tiendanube y Mercado
// Libre: los precios de Shopify pueden estar en otra moneda).
export type OverpricedProducts={count:number;items:Array<{name:string;price:number}>};
async function overpricedProducts(userId:string,limit:number):Promise<OverpricedProducts> {
  const rows=await database().prepare(`SELECT p.name AS name,MAX(v.price) AS price,COUNT(*) OVER () AS total FROM product_variants v JOIN products p ON p.user_id=v.user_id AND p.provider=v.provider AND p.external_product_id=v.external_product_id
    WHERE v.user_id=? AND v.provider IN ('tiendanube','mercadolibre') AND v.price>? AND p.published=1 AND p.rentia_archived=0 GROUP BY p.provider,p.external_product_id,p.name ORDER BY price DESC LIMIT 5`).bind(userId,limit).all<{name:string;price:number;total:number}>();
  return {count:Number(rows.results[0]?.total||0),items:rows.results.map(row=>({name:String(row.name),price:Number(row.price)}))};
}

// onlyIfMonotributo (aviso del Dashboard): si la tienda no es monotributista con categoría, devuelve solo
// los ajustes, sin leer las ventas. Así el aviso no cuesta nada a las tiendas que no lo usan.
export async function getMonotributoData(userId:string,now=new Date(),options:{onlyIfMonotributo?:boolean}={}) {
  const today=argentinaDay(now.toISOString());
  const {settings:resolved,savedAt}=await readSettings(userId);
  if(options.onlyIfMonotributo&&!(resolved.enabled===true&&resolved.category))return {today,settings:resolved,savedAt,skipped:true as const};
  const fromMonth=monotributoReadStart(today),fromDay=`${fromMonth}-01`,since=argentinaDayStart(fromDay);
  const month=ARGENTINA_MONTH_SQL('o.source_created_at');
  const db=database();
  const windowStart=`${addMonths(today.slice(0,7),-11)}-01`,full=resolved.enabled===true&&!options.onlyIfMonotributo;
  const [orders,external,foreign,first,invoiced,overpriced]=await Promise.all([
    db.prepare(`SELECT ${month} AS month,o.provider AS channel,COUNT(*) AS orders,COALESCE(SUM(o.total),0) AS revenue FROM orders o WHERE o.user_id=? AND o.source_created_at>=? AND o.payment_status='paid' AND o.status!='cancelled' AND o.currency='ARS' GROUP BY 1,2`).bind(userId,since).all<{month:string;channel:string;orders:number;revenue:number}>(),
    db.prepare("SELECT left(revenue_date,7) AS month,COALESCE(SUM(order_count),0) AS orders,COALESCE(SUM(revenue),0) AS revenue FROM external_revenue WHERE user_id=? AND revenue_date>=? AND currency='ARS' GROUP BY 1").bind(userId,fromDay).all<{month:string;orders:number;revenue:number}>(),
    db.prepare("SELECT COUNT(*) AS orders FROM orders o WHERE o.user_id=? AND o.source_created_at>=? AND o.payment_status='paid' AND o.status!='cancelled' AND o.currency<>'ARS'").bind(userId,argentinaDayStart(windowStart)).first<{orders:number}>(),
    // MIN sobre la columna tal cual (usa el índice por tienda y fecha); el mes argentino se saca después.
    db.prepare('SELECT (SELECT MIN(source_created_at) FROM orders WHERE user_id=?) AS orders_from,(SELECT MIN(left(revenue_date,7)) FROM external_revenue WHERE user_id=?) AS external_from').bind(userId,userId).first<{orders_from:string|null;external_from:string|null}>(),
    full?invoicedSales(userId,windowStart):null,
    full&&resolved.activity==='bienes'?overpricedProducts(userId,MONOTRIBUTO_TABLE.maxUnitPrice):null,
  ]);
  const months:Record<string,number>={},orderCount:Record<string,number>={};
  // Detalle por mes y canal, para el Excel del contador.
  // Las ventas directas se guardan por canal propio (directa_instagram, directa_feria…): acá van todas juntas.
  const cells=new Map<string,{month:string;channel:string;orders:number;sales:number}>();
  for(const row of [...orders.results,...external.results.map(item=>({...item,channel:'otros'}))]) {
    const month=String(row.month),channel=isDirectProvider(String(row.channel))?'directa':String(row.channel),key=`${month}|${channel}`,cell=cells.get(key)||{month,channel,orders:0,sales:0};
    cell.orders+=Number(row.orders||0);cell.sales+=Number(row.revenue||0);cells.set(key,cell);
  }
  const detail=[...cells.values()].sort((a,b)=>a.month.localeCompare(b.month)||b.sales-a.sales);
  for(const row of [...orders.results,...external.results]) {
    const key=String(row.month);
    months[key]=(months[key]||0)+Number(row.revenue||0);
    orderCount[key]=(orderCount[key]||0)+Number(row.orders||0);
  }
  const firstMonth=[first?.orders_from?argentinaMonth(String(first.orders_from)):null,first?.external_from].filter((value):value is string=>Boolean(value)).sort()[0]||null;
  return {today,months,orders:orderCount,foreignOrders:Number(foreign?.orders||0),firstMonth,detail,invoiced,overpriced,settings:resolved,savedAt};
}

export async function saveMonotributoSettings(userId:string,input:{enabled:boolean;category:MonotributoCategory|null;activity:MonotributoActivity},by:string|null,now=new Date()) {
  const stamp=now.toISOString();
  const row=await database().prepare(`INSERT INTO monotributo_settings (user_id,enabled,category,activity,updated_by,updated_at) SELECT user_id,?,?,?,?,? FROM accounts WHERE user_id=?
    ON CONFLICT (user_id) DO UPDATE SET enabled=excluded.enabled,category=excluded.category,activity=excluded.activity,updated_by=excluded.updated_by,updated_at=excluded.updated_at RETURNING user_id`)
    .bind(input.enabled?1:0,input.category,input.activity,by,stamp,userId).first();
  return Boolean(row);
}
