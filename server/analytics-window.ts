import { getOrCreateSubscription } from '../db/database';
import { analyticsRangeFromUrl, clampToHistory, type AnalyticsWindow } from '../lib/analytics-range';
import { billingEnforced } from '../lib/billing';
import { historyEntitlement, historyStartDate } from '../lib/plans';

// Primer día que deja ver el plan de la tienda (null = todo el historial).
export async function visibleHistoryFrom(userId:string):Promise<string|null> {
  if (!billingEnforced()) return null;
  const {months}=historyEntitlement(await getOrCreateSubscription(userId));
  return months===null?null:historyStartDate(months);
}

// Rango de fechas pedido, recortado al historial visible del plan de la tienda. Como el límite
// de órdenes, se aplica recién cuando el cobro está activo (RENTIA_BILLING_ENFORCED=1).
export async function planAnalyticsRange(userId:string,url:URL):Promise<AnalyticsWindow> {
  const requested=analyticsRangeFromUrl(url);
  if (!billingEnforced()||!requested.range) return requested;
  return clampToHistory(requested,await visibleHistoryFrom(userId));
}
