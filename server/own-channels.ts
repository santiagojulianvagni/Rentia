import { getOrdersByIds, getSettings } from '../db/database';
import { channelBook } from '../db/own-channels';
import { findDirectSales, directSalesById, owedSales, pendingStock, saleCustomers, SALES_PAGE, type SaleFilter, type SaleRecord } from '../db/direct-sales';
import { listCostRules } from '../db/store-costs';
import { channelCostEntry, OWN_CHANNELS } from '../lib/channel-costs';
import { ruleSegments } from '../lib/cost-rules';
import { saleOwed } from '../lib/direct-sales';
import { costSettings, orderCosts, withProfit } from '../lib/order-calculations';

const costsOf=async(userId:string)=>{
  const [settings,rules]=await Promise.all([getSettings(userId),listCostRules(userId)]);
  return {settings:costSettings(settings as Record<string,unknown>|null),rules:rules.flatMap(ruleSegments)};
};
// Comisión que se supone cuando la persona no la sabe: la del canal o, si no tiene, la de las tiendas propias.
const averageFee=(settings:ReturnType<typeof costSettings>)=>Math.max(...OWN_CHANNELS.map(provider=>channelCostEntry(settings,provider).percent));
export const suggestedFee=async(userId:string)=>averageFee((await costsOf(userId)).settings);

// discounted: las tiendas donde ya se bajó el stock de esa venta (al borrarla, hay que volver a sumarlo allá).
const publicSale=(sale:SaleRecord)=>({...sale,owed:saleOwed(sale),discounted:[...new Set(sale.items.flatMap(item=>item.source&&item.stockPending===0?[item.source]:[]))],items:sale.items.map(item=>({variantId:item.variantId,provider:item.source,name:item.name,variant:item.variant,sku:item.sku,quantity:item.quantity,unitPrice:item.unitPrice}))});

// La pantalla «Otros canales»: los canales, lo que te deben, lo que falta descontar en la tienda y lo que hace falta
// para mostrar la ganancia de una venta antes de guardarla.
export async function ownChannels(userId:string) {
  const [book,owed,stock,customers,{settings,rules}]=await Promise.all([channelBook(userId),owedSales(userId),pendingStock(userId),saleCustomers(userId),costsOf(userId)]);
  return {...book,owed:owed.map(publicSale),stock,customers,
    costs:{taxPercent:settings.tax_percent,taxHistory:settings.tax_history||[],feePercent:averageFee(settings),rules:rules.filter(rule=>rule.category==='additional'&&rule.calculation!=='fixed_monthly')}};
}

// Las ventas cargadas de a una, con la ganancia de cada una (la misma cuenta que Órdenes).
export async function directSales(userId:string,filter:SaleFilter,page:number) {
  const found=await findDirectSales(userId,filter,page),[records,orders,{settings,rules}]=await Promise.all([directSalesById(userId,found.rows.map(row=>row.id)),getOrdersByIds(userId,found.rows.map(row=>row.cursor)),costsOf(userId)]);
  const sales=found.rows.flatMap(({id})=>{
    const record=records.find(item=>item.id===id),order=orders.find(item=>item.external_order_id===id);
    if(!record||!order)return [];
    const priced=withProfit(orderCosts(order,settings,rules)),costMissing=Number(priced.missing_product_costs||0)>0;
    return [{...publicSale(record),productCost:priced.product_cost,taxes:priced.tax_cost,extraCosts:priced.additional_cost,costMissing,profit:record.pending||costMissing?null:priced.profit}];
  });
  return {sales,total:found.total,amount:found.amount,page,pages:Math.max(1,Math.ceil(found.total/SALES_PAGE))};
}
