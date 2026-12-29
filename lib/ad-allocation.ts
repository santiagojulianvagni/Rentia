// Ganancia después de publicidad, por venta y por producto. Las órdenes no traen el anuncio que las
// generó, así que la publicidad del período se reparte con una regla simple que se explica en pantalla.
import { LIMIT_ABOVE, LIMIT_BELOW } from './campaign-profit';

export type OrderSplit='igual'|'proporcional';
// Publicidad que le toca a una venta cobrada. igual: total ÷ ventas cobradas. proporcional: según lo que
// vale la venta (total × venta ÷ facturación). null: no hay con qué repartir.
export function orderAdShare(mode:OrderSplit,adSpend:number,orders:number,revenue:number,orderTotal:number):number|null {
  if(!(adSpend>0))return 0;
  if(mode==='igual')return orders>0?adSpend/orders:null;
  return revenue>0?Number(orderTotal||0)*adSpend/revenue:null;
}

// Cuenta por pedido promedio del período: venta, lo que deja antes de publicidad, publicidad y ganancia.
export function perOrder(input:{revenue:number;orders:number;profitBeforeAds:number;adSpend:number}) {
  if(!(input.orders>0))return null;
  const ticket=input.revenue/input.orders,beforeAds=input.profitBeforeAds/input.orders,ads=input.adSpend/input.orders;
  return {ticket,beforeAds,ads,profit:beforeAds-ads};
}

// ROAS mínimo para no perder: cuánto tiene que vender cada $ 1 de publicidad. Sale del margen antes de
// publicidad (ganancia antes de publicidad ÷ facturación). Sin margen positivo, no hay ROAS que alcance.
export const breakEvenRoas=(revenue:number,profitBeforeAds:number)=>revenue>0&&profitBeforeAds>0?revenue/profitBeforeAds:null;

// Para ganar `target` por pedido: publicidad máxima por venta y el ROAS que hace falta. Con target 0 da el
// ROAS mínimo. null si con este margen no se puede ganar eso por pedido.
export function roasForTarget(ticket:number,beforeAds:number,target:number) {
  const allowed=beforeAds-Math.max(0,target);
  return {allowed,roas:allowed>0&&ticket>0?ticket/allowed:null};
}

export type RoasVerdict='rentable'|'limite'|'pierde';
// Mismo criterio que la ganancia por campaña: pierde por debajo del 95 % del mínimo, al límite hasta el 115 %.
export function roasVerdict(roas:number,min:number):RoasVerdict {
  return roas<min*LIMIT_BELOW?'pierde':roas<min*LIMIT_ABOVE?'limite':'rentable';
}

// Palabras de un nombre para cruzar campañas con productos: sin tildes, en minúscula, de 4 letras o más y
// sin palabras comunes de campañas (ventas, conversiones, promo…).
const STOPWORDS=new Set(['ventas','venta','conversiones','conversion','campana','campanas','trafico','alcance','retargeting','remarketing','advantage','catalogo','promo','promocion','oferta','ofertas','descuento','envio','gratis','nuevo','nueva','nuevos','nuevas','black','friday','cyber','monday','sale','hotsale','navidad','verano','invierno','otono','primavera','tienda','todos','todas','productos','producto','prueba','test','copia','copy','video','imagen','carrusel','reels','stories','historias','interes','intereses','publico','lookalike','abierto','broad','para','con','combo','pack','kit','unidad','unidades','original','marca','oficial']);
export function nameTokens(name:string):string[] {
  return [...new Set(String(name||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().split(/[^a-z0-9]+/).filter(word=>word.length>=4&&!STOPWORDS.has(word)&&!/^\d+$/.test(word)))];
}

export type CampaignAdInput={name:string;spend:number};

// Tarjetas de Productos: la ganancia de los productos menos las pérdidas por devoluciones del período (como
// Órdenes y el Dashboard, que las restan antes de la publicidad) y menos la publicidad. Así «Ganancia antes de
// publicidad» y «Ganancia final» dan lo mismo en Productos y en Órdenes.
export function productTotals(rows:Array<{revenue:number;profit:number;units_sold:number}>,adSpend:number,refundLoss=0) {
  const revenue=rows.reduce((sum,row)=>sum+Number(row.revenue||0),0),products=rows.reduce((sum,row)=>sum+Number(row.profit||0),0);
  const units=rows.reduce((sum,row)=>sum+Number(row.units_sold||0),0),refunds=Math.max(0,Number(refundLoss||0));
  const beforeAds=products-refunds,final=beforeAds-Math.max(0,Number(adSpend||0));
  return {revenue,units,products,refunds,beforeAds,final,margin:revenue?beforeAds/revenue:0,finalMargin:revenue?final/revenue:0};
}
