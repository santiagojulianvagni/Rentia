import { z } from 'zod';
import { analyticsWindow } from '../../../../db/database';
import { getPaymentCostLines, getPaymentCostSettings, getPreviousPaymentLines, savePaymentCostSettings } from '../../../../db/payment-costs';
import { planAnalyticsRange, visibleHistoryFrom } from '../../../../server/analytics-window';
import { route } from '../../../../server/http/route';

// Medios de pago (área Finanzas): GET trae las órdenes del período agrupadas por canal, medio y cuotas,
// con el escenario guardado del descuento por transferencia; POST guarda ese escenario (quien edita Finanzas).
export const GET=route({},async({user,url})=>{
  const {days,range,historyFrom}=await planAnalyticsRange(user.id,url);
  const window=analyticsWindow(days,0,range);
  const [data,settings,previous]=await Promise.all([getPaymentCostLines(user.id,days,range),getPaymentCostSettings(user.id),visibleHistoryFrom(user.id).then(from=>getPreviousPaymentLines(user.id,days,range,from))]);
  return {period:{days,since:window.since,until:window.until},historyFrom:historyFrom||null,...data,previous,settings};
});

const percent=(max:number)=>z.coerce.number().finite().min(0).max(max).transform(value=>Math.round(value*100)/100);
const SettingsBody=z.object({
  discountPercent:percent(50),
  sharePercent:percent(100),
  transferFeePercent:percent(20).nullable(),
});

export const POST=route({access:'manager',origin:'same',body:SettingsBody,invalidBody:'invalid_payment_settings'},async({user,body})=>({ok:true,settings:await savePaymentCostSettings(user.id,body,user.clerkUserId||user.email||null)}));
