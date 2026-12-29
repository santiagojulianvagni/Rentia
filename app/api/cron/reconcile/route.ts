import { NextResponse } from 'next/server';
import {pruneMeliWebhookEvents} from '../../../../db/mercadolibre';
import {pruneRateLimits} from '../../../../lib/rate-limit';
import {syncRecentSeatLimits} from '../../../../lib/store-account';
import {mercadoLibreConfigured} from '../../../../lib/mercadolibre';
import {dailyBillingMaintenance} from '../../../../lib/billing-checkout';
import {dailyTrialNotifications} from '../../../../lib/notifications';
import {weeklySummaryEmails} from '../../../../server/weekly-email';
import {dailyDispatchNotices} from '../../../../lib/dispatch-notices';
import {dailyCartNotices} from '../../../../server/cart-notices';
import {refreshMeliShippingRule} from '../../../../lib/meli-shipping-rule-sync';
import {dailyMeliListingWatch} from '../../../../server/meli-listing-watch';
import {dailyMercadoPagoRefresh} from '../../../../server/mercadopago-sync';
import {dailyInvoicing} from '../../../../server/invoicing-daily';
import {dailyImportPaymentNotices} from '../../../../lib/import-payment-notices';
import {dailyMonotributoNotices} from '../../../../server/monotributo-notices';
import {dailyLosingAds} from '../../../../server/launched-ads';
import {dailyStockDays} from '../../../../server/stock-days';
import {dailyConnectionNotices} from '../../../../server/connection-notices';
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
  // Despachos de todos los canales: aviso de la mañana con lo que vence hoy y los atrasados (tope de 45 s).
  const dispatch=await dailyDispatchNotices().catch(()=>({error:'dispatch_notices_failed'}));
  // Carritos nuevos para escribirles: un mail a la mañana con los de las últimas 48 horas (tope de 20 s).
  const carts=await dailyCartNotices().catch(()=>({error:'cart_notices_failed'}));
  // Regla de envío gratis obligatorio de Mercado Libre: se revisa una vez por día con sus tarifas oficiales.
  const shippingRule=mercadoLibreConfigured()?await refreshMeliShippingRule().catch(()=>({error:'shipping_rule_failed'})):null;
  // Limpieza: avisos de Mercado Libre ya resueltos y contadores de límites de uso vencidos.
  const cleanup=await Promise.all([pruneMeliWebhookEvents(),pruneRateLimits()]).then(([meliEvents])=>({meliEvents})).catch(()=>({error:'cleanup_failed'}));
  // Importaciones: aviso de los pagos que vencen en 3 días o menos y de los vencidos sin marcar.
  const importPayments=await dailyImportPaymentNotices().catch(()=>({error:'import_payment_notices_failed'}));
  // Facturación ARCA: emite y manda lo que quedó pendiente, y avisa por mail si algo se cortó (tope de 90 s).
  const invoicing=await dailyInvoicing().catch(()=>({error:'invoicing_failed'}));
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
  // Inventario: la foto del stock de hoy de cada tienda, para el historial (tope de 30 s).
  const stockDays=await dailyStockDays().catch(()=>({error:'stock_days_failed'}));
  // Mail de cosas urgentes: solo a quien lo prendió en Acciones y solo si hay algo nuevo (tope de 30 s).
  const alerts=await dailyAlertEmails().catch(()=>({error:'alert_emails_failed'}));
  // Conexiones que perdieron el permiso o están por vencer: un mail por corte (tope de 20 s).
  const connections=await dailyConnectionNotices().catch(()=>({error:'connection_notices_failed'}));
  return NextResponse.json({ok:true,connections,alerts,stockDays,monotributo,billing,trials,weekly,dispatch,carts,shippingRule,listingFees,mercadoPago,losingAds,cleanup,seats,invoicing,importPayments});
}

// Vercel Cron Jobs call the path with GET.
export const GET=POST;
