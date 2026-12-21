import { database } from './client';
import { argentinaDay, argentinaDayStart, argentinaMonth, ARGENTINA_MONTH_SQL } from '../lib/local-date';
import { monotributoDataStart, resolveMonotributoSettings, type MonotributoActivity, type MonotributoCategory, type MonotributoSettings } from '../lib/monotributo';

// Termómetro del monotributo: ventas por mes desde monotributoDataStart (12 meses móviles, o hasta 13
// hacia atrás cuando la recategorización que viene ya cerró sus meses) y lo que la tienda dijo de su monotributo.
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

// onlyIfMonotributo (aviso del Dashboard): si la tienda no es monotributista con categoría, devuelve solo
// los ajustes, sin leer las ventas. Así el aviso no cuesta nada a las tiendas que no lo usan.
export async function getMonotributoData(userId:string,now=new Date(),options:{onlyIfMonotributo?:boolean}={}) {
  const today=argentinaDay(now.toISOString());
  const {settings:resolved,savedAt}=await readSettings(userId);
  if(options.onlyIfMonotributo&&!(resolved.enabled===true&&resolved.category))return {today,settings:resolved,savedAt,skipped:true as const};
  const fromMonth=monotributoDataStart(today),fromDay=`${fromMonth}-01`,since=argentinaDayStart(fromDay);
  const month=ARGENTINA_MONTH_SQL('o.source_created_at');
  const db=database();
  const [orders,external,foreign,first]=await Promise.all([
    db.prepare(`SELECT ${month} AS month,COUNT(*) AS orders,COALESCE(SUM(o.total),0) AS revenue FROM orders o WHERE o.user_id=? AND o.source_created_at>=? AND o.payment_status='paid' AND o.status!='cancelled' AND o.currency='ARS' GROUP BY 1`).bind(userId,since).all<{month:string;orders:number;revenue:number}>(),
    db.prepare("SELECT left(revenue_date,7) AS month,COALESCE(SUM(order_count),0) AS orders,COALESCE(SUM(revenue),0) AS revenue FROM external_revenue WHERE user_id=? AND revenue_date>=? AND currency='ARS' GROUP BY 1").bind(userId,fromDay).all<{month:string;orders:number;revenue:number}>(),
    db.prepare("SELECT COUNT(*) AS orders FROM orders o WHERE o.user_id=? AND o.source_created_at>=? AND o.payment_status='paid' AND o.status!='cancelled' AND o.currency<>'ARS'").bind(userId,since).first<{orders:number}>(),
    // MIN sobre la columna tal cual (usa el índice por tienda y fecha); el mes argentino se saca después.
    db.prepare('SELECT (SELECT MIN(source_created_at) FROM orders WHERE user_id=?) AS orders_from,(SELECT MIN(left(revenue_date,7)) FROM external_revenue WHERE user_id=?) AS external_from').bind(userId,userId).first<{orders_from:string|null;external_from:string|null}>(),
  ]);
  const months:Record<string,number>={},orderCount:Record<string,number>={};
  for(const row of [...orders.results,...external.results]) {
    const key=String(row.month);
    months[key]=(months[key]||0)+Number(row.revenue||0);
    orderCount[key]=(orderCount[key]||0)+Number(row.orders||0);
  }
  const firstMonth=[first?.orders_from?argentinaMonth(String(first.orders_from)):null,first?.external_from].filter((value):value is string=>Boolean(value)).sort()[0]||null;
  return {today,months,orders:orderCount,foreignOrders:Number(foreign?.orders||0),firstMonth,settings:resolved,savedAt};
}

export async function saveMonotributoSettings(userId:string,input:{enabled:boolean;category:MonotributoCategory|null;activity:MonotributoActivity},by:string|null,now=new Date()) {
  const stamp=now.toISOString();
  const row=await database().prepare(`INSERT INTO monotributo_settings (user_id,enabled,category,activity,updated_by,updated_at) SELECT user_id,?,?,?,?,? FROM accounts WHERE user_id=?
    ON CONFLICT (user_id) DO UPDATE SET enabled=excluded.enabled,category=excluded.category,activity=excluded.activity,updated_by=excluded.updated_by,updated_at=excluded.updated_at RETURNING user_id`)
    .bind(input.enabled?1:0,input.category,input.activity,by,stamp,userId).first();
  return Boolean(row);
}
