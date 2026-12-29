import { analyticsWindow, getProductAnalyticsData, listImports } from '../db/database';
import { listStockLinks } from '../db/inventory-cash';
import { getInventorySettings } from '../db/inventory-state';
import { listStockOrders, listSuppliers } from '../db/stock-orders';
import { listStockLocations } from '../db/stock-places';
import { argentinaDay } from '../lib/local-date';
import { incomingUnits } from '../lib/stock-orders';
import { DEFAULT_STOCK_PLAN, buildStockPlan } from '../lib/stock-plan';
import { calculateVariableAdditionalCosts, calculateOrderCosts, type CostRule } from '../lib/cost-engine';
import {planAnalyticsRange} from './analytics-window';
import {parseTaxHistory} from '../lib/tax-setup';

// Ventas, costos y ganancia por variante en el período (antes de publicidad y gastos fijos).
// La usan la sección Productos del panel y Renti con IA.
type CatalogRow={product_id:number;rentia_archived:number;variant_id:number;provider:string;external_product_id:string;external_variant_id:string;sku:string|null;price:number;effective_cost:number;stock:number|null;stock_places?:unknown;product_name:string;image_url:string|null;cost_source:string};
type SaleRow={provider:string;order_cursor:number;order_gross:number;variant_id:number|null;external_order_id:string;quantity:number;unit_price:number;unit_cost:number;order_total:number;currency:string;payment_method:string|null;payment_type:string|null;payment_installments:number|null;source_shipping_cost:number|null;source_commission_cost:number|null;mp_commission_cost:number|null;manual_commission_cost:number|null;source_created_at:string};

export async function productAnalytics(userId:string,url:URL) {
  const {days,range}=await planAnalyticsRange(userId,url);
  // offset: el período anterior del mismo largo, como en el Dashboard.
  const back=Number(url.searchParams.get('offset')||0),offset=!range&&Number.isSafeInteger(back)&&back>=0?back:0;
  // Packs, combos y publicaciones que salen del stock de otro producto (Inventario). Si falla, sin vínculos.
  const links=listStockLinks(userId).catch(()=>[]);
  // Unidades ya pedidas que vienen en camino (pedidos e importaciones) y cuánto tarda en llegar cada producto.
  const imported=listImports(userId);
  const incoming=Promise.all([listStockOrders(userId,true),imported]).then(([orders,imports])=>incomingUnits(orders,imports,argentinaDay(new Date().toISOString()))).catch(()=>[]);
  const plan=Promise.all([getInventorySettings(userId),listSuppliers(userId),imported]).then(([own,suppliers,imports])=>buildStockPlan(own,suppliers,imports)).catch(()=>DEFAULT_STOCK_PLAN);
  // Nombres de los depósitos cargados en la tienda (Inventario · Depósitos).
  const locations=listStockLocations(userId).catch(()=>[]);
  const data=await getProductAnalyticsData(userId,days,range,offset);
  const catalog=data.catalog as unknown as CatalogRow[];
  const settings={shipping_cost_ars:Number(data.settings?.shipping_cost_ars||0),shipping_mode:data.settings?.shipping_mode||'average',commission_percent:Number(data.settings?.commission_percent||0),tax_percent:Number(data.settings?.tax_percent||0),tiendanube_plan_name:data.settings?.tiendanube_plan_name||null,pago_nube_plan_override:data.settings?.pago_nube_plan_override||null,pago_nube_payout_days:data.settings?.pago_nube_payout_days||null,tax_history:parseTaxHistory(data.settings?.tax_history),pago_nube_learned:data.settings?.pago_nube_learned||null};
  const rules=data.costRules as unknown as CostRule[];
  const totalRevenue=data.totalRevenue;
  const additionalTotal=calculateVariableAdditionalCosts(totalRevenue,days,rules,new Date(analyticsWindow(days,offset,range).periodEnd));
  const lastOrderByVariant=new Map<number,number>();
  let costOrder=-1;
  let orderCosts:ReturnType<typeof calculateOrderCosts>&{additional:number}={shipping:0,commissions:0,taxes:0,shippingSource:'',commissionSource:'',additional:0};
  const rows=catalog.map(item=>({...item,units_sold:0,orders:0,revenue:0,product_cost:0,shipping_cost:0,commission_cost:0,commission_pending:false,commission_estimated:false,tax_cost:0,additional_cost:0,total_costs:0,profit:0,margin:0,sales_per_day:0,days_stock:null as number|null,currency:'ARS'}));
  const byVariant=new Map(rows.map(row=>[Number(row.variant_id),row]));
  for await (const raw of data.sales) {
    const sale=raw as unknown as SaleRow;
    if (sale.variant_id===null) continue;
    const row=byVariant.get(Number(sale.variant_id));
    if (!row) continue;
    const quantity=Number(sale.quantity||0);
    const lineGross=quantity*Number(sale.unit_price||0);
    const gross=Number(sale.order_gross||0);
    const share=gross>0?lineGross/gross:0;
    const actualRevenue=Number(sale.order_total||0)*share;
    const productCost=quantity*Number(sale.unit_cost||0);
    if(costOrder!==sale.order_cursor){costOrder=sale.order_cursor;orderCosts={...calculateOrderCosts({provider:sale.provider,total:Number(sale.order_total||0),currency:sale.currency,payment_method:sale.payment_method,payment_type:sale.payment_type,payment_installments:sale.payment_installments,source_shipping_cost:sale.source_shipping_cost,source_commission_cost:sale.source_commission_cost,mp_commission_cost:sale.mp_commission_cost,manual_commission_cost:sale.manual_commission_cost,source_created_at:sale.source_created_at},settings,rules),additional:totalRevenue?additionalTotal*Number(sale.order_total||0)/totalRevenue:0};}
    const shippingCost=Number(orderCosts?.shipping||0)*share;
    const commissionCost=Number(orderCosts?.commissions||0)*share;
    const taxCost=Number(orderCosts?.taxes||0)*share;
    const additionalCost=Number(orderCosts?.additional||0)*share;
    row.units_sold+=quantity;
    row.revenue+=actualRevenue;
    row.product_cost+=productCost;
    row.shipping_cost+=shippingCost;
    row.commission_cost+=commissionCost;
    if (orderCosts?.commissionSource==='Sin costo de pago informado'||orderCosts?.commissionSource==='Mercado Libre · cargo pendiente'||orderCosts?.shippingSource==='pendiente') row.commission_pending=true;
    if (orderCosts?.commissionSource.startsWith('Pago Nube · calculada')) row.commission_estimated=true;
    row.tax_cost+=taxCost;
    row.additional_cost+=additionalCost;
    row.currency=sale.currency||'ARS';
    if(lastOrderByVariant.get(row.variant_id)!==sale.order_cursor){row.orders++;lastOrderByVariant.set(row.variant_id,sale.order_cursor);}
  }
  for (const row of rows) {
    row.total_costs=row.product_cost+row.shipping_cost+row.commission_cost+row.tax_cost+row.additional_cost;
    row.profit=row.revenue-row.total_costs;
    row.margin=row.revenue?row.profit/row.revenue*100:0;
    row.sales_per_day=row.units_sold/days;
    row.days_stock=row.stock===null||row.sales_per_day<=0?null:Math.max(0,Number(row.stock))/row.sales_per_day;
  }
  return {days,products:rows,stockLinks:await links,incoming:await incoming,stockPlan:await plan,stockLocations:await locations};
}
