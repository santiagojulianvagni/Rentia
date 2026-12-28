import { NextResponse } from 'next/server';
import {pruneMeliWebhookEvents} from '../../../../db/mercadolibre';
import {pruneRateLimits} from '../../../../lib/rate-limit';
import {syncRecentSeatLimits} from '../../../../lib/store-account';
import {mercadoLibreConfigured} from '../../../../lib/mercadolibre';
import {dailyBillingMaintenance} from '../../../../lib/billing-checkout';
import {dailyTrialNotifications} from '../../../../lib/notifications';
import {weeklySummaryEmails} from '../../../../server/weekly-email';
import {dailyMeliDispatchNotices} from '../../../../lib/meli-dispatch-notices';
import {refreshMeliShippingRule} from '../../../../lib/meli-shipping-rule-sync';
import {dailyMeliListingWatch} from '../../../../server/meli-listing-watch';
import {dailyMercadoPagoRefresh} from '../../../../server/mercadopago-sync';
import {activeInvoicingUsers,runInvoicing} from '../../../../server/arca-invoicing';
import {dailyImportPaymentNotices} from '../../../../lib/import-payment-notices';
import {dailyMonotributoNotices} from '../../../../server/monotributo-notices';
import {dailyLosingAds} from '../../../../server/launched-ads';
import {dailyAlertEmails} from '../../../../server/alert-email';
import {rejectUnauthorizedCron} from '../../../../lib/cron-auth';

export async function POST(request:Request) {
  // Vercel Cron sends CRON_SECRET as a Bearer token (lib/cron-auth.ts).
  const rejected=rejectUnauthorizedCron(request);
  if (rejected) return rejected;
  // Las tiendas se actualizan antes, durante la noche, en /api/cron/stores: así nunca frenan los cobros ni los mails.
  // Cobro de Rentia: monto en pesos al dólar del día y fin de gracias o períodos vencidos.
  const billing=await dailyBillingMaintenance().catch(error=>({error:error instanceof Error?error.message:'billing_failed'}));
  // Avisos por mail de la prueba gratis (3 días antes, 1 día antes y al terminar).
  const trials=await dailyTrialNotifications().catch(()=>({error:'trial_notifications_failed'}));
  // Resumen semanal por mail (solo los lunes, para quien lo activó en Alertas).
  const weekly=await weeklySummaryEmails().catch(()=>({error:'weekly_summary_failed'}));
  // Despachos de Mercado Libre: aviso de la mañana con lo que vence hoy (y los atrasados).
  const dispatch=mercadoLibreConfigured()?await dailyMeliDispatchNotices().catch(()=>({error:'dispatch_notices_failed'})):null;
  // Regla de envío gratis obligatorio de Mercado Libre: se revisa una vez por día con sus tarifas oficiales.
  const shippingRule=mercadoLibreConfigured()?await refreshMeliShippingRule().catch(()=>({error:'shipping_rule_failed'})):null;
  // Limpieza: avisos de Mercado Libre ya resueltos y contadores de límites de uso vencidos.
  const cleanup=await Promise.all([pruneMeliWebhookEvents(),pruneRateLimits()]).then(([meliEvents])=>({meliEvents})).catch(()=>({error:'cleanup_failed'}));
  // Importaciones: aviso de los pagos que vencen en 3 días o menos y de los vencidos sin marcar.
  const importPayments=await dailyImportPaymentNotices().catch(()=>({error:'import_payment_notices_failed'}));
  // Facturación ARCA: arma, emite y manda por mail lo que haya quedado pendiente.
  const invoicing=await activeInvoicingUsers().then(async users=>{const out=[];for(const userId of users){try{out.push({userId,ok:true,...await runInvoicing(userId)});}catch{out.push({userId,ok:false});}}return out;}).catch(()=>({error:'invoicing_failed'}));
  // Cupo de personas en Clerk de las tiendas que cambiaron de plan.
  const seats=await syncRecentSeatLimits().catch(()=>({error:'seat_sync_failed'}));
  // Tarifas de las publicaciones de Mercado Libre y aviso de "Avisame" (pasó a perder plata o cambió la tarifa).
  // Va al final y con su propio tope de tiempo, así nunca deja sin hacer la facturación ni el cupo de Clerk.
  const listingFees=mercadoLibreConfigured()?await dailyMeliListingWatch().catch(()=>({error:'listing_fees_failed'})):null;
  // Mercado Pago de las tiendas: renueva permisos que vencen pronto y actualiza la plata a liberar (tope de 30 s).
  const mercadoPago=await dailyMercadoPagoRefresh().catch(()=>({error:'mercadopago_failed'}));
  // Anuncios creados desde Rentia que empezaron a perder plata: un mail por anuncio (tope de 30 s).
  const losingAds=await dailyLosingAds().catch(()=>({error:'losing_ads_failed'}));
  // Monotributo: mail de la recategorización, solo a quien le toca cambiar de categoría (tope de 20 s).
  const monotributo=await dailyMonotributoNotices().catch(()=>({error:'monotributo_notices_failed'}));
  // Mail de cosas urgentes: solo a quien lo prendió en Acciones y solo si hay algo nuevo (tope de 30 s).
  const alerts=await dailyAlertEmails().catch(()=>({error:'alert_emails_failed'}));
  return NextResponse.json({ok:true,alerts,monotributo,billing,trials,weekly,dispatch,shippingRule,listingFees,mercadoPago,losingAds,cleanup,seats,invoicing,importPayments});
}

// Vercel Cron Jobs call the path with GET.
export const GET=POST;
