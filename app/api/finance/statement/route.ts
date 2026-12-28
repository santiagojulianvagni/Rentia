import { analyticsWindow, getCostRules } from '../../../../db/database';
import { getCommissionParts } from '../../../../db/payment-costs';
import { firstStatementMonth, withheldTaxes } from '../../../../db/statement';
import { fixedCostRows, type CostRule } from '../../../../lib/cost-engine';
import { planAnalyticsRange, visibleHistoryFrom } from '../../../../server/analytics-window';
import { route } from '../../../../server/http/route';

// Lo que el Estado de resultados agrega a los números del panel (área Finanzas): desde qué mes hay datos, hasta
// dónde deja ver el plan y, del mes pedido (start y end), quién cobró las comisiones, cada costo fijo y lo retenido.
export const GET=route({},async({user,url})=>{
  const {days,range}=await planAnalyticsRange(user.id,url);
  const window=analyticsWindow(days,0,range);
  const [firstMonth,visibleFrom,commissions,rules,withheld]=await Promise.all([
    firstStatementMonth(user.id),visibleHistoryFrom(user.id),getCommissionParts(user.id,days,range),getCostRules(user.id),withheldTaxes(user.id,window.since,window.until),
  ]);
  return {firstMonth,visibleFrom,commissions,fixed:fixedCostRows(days,rules.results as unknown as CostRule[],new Date(window.periodEnd)),withheld};
});
