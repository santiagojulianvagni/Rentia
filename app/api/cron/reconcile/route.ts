import { env } from '../../../../lib/env';
import { NextResponse } from 'next/server';
import { getStoreUsersForReconciliation, getTiendanubeUsersForReconciliation } from '../../../../db/database';
import { reconcileShopify, shopifyConfigured } from '../../../../lib/shopify';
import { reconcileTiendanube } from '../../../../lib/tiendanube';
import {meliUsersForReconciliation,pruneMeliWebhookEvents} from '../../../../db/mercadolibre';
import {pruneRateLimits} from '../../../../lib/rate-limit';
import {syncRecentSeatLimits} from '../../../../lib/store-account';
import {mercadoLibreConfigured} from '../../../../lib/mercadolibre';
import {reconcileMercadoLibre} from '../../../../lib/mercadolibre-sync';
import {meliAdsUsersForReconciliation,syncMeliAds} from '../../../../lib/meli-ads';
import {dailyBillingMaintenance} from '../../../../lib/billing-checkout';
import {dailyTrialNotifications} from '../../../../lib/notifications';
import {weeklySummaryEmails} from '../../../../server/weekly-email';
import {dailyMeliDispatchNotices} from '../../../../lib/meli-dispatch-notices';
import {refreshMeliShippingRule} from '../../../../lib/meli-shipping-rule-sync';
import {activeInvoicingUsers,runInvoicing} from '../../../../server/arca-invoicing';
import {dailyImportPaymentNotices} from '../../../../lib/import-payment-notices';

function secureEqual(left:string,right:string) {
  if (left.length!==right.length) return false;
  let difference=0;
  for (let index=0;index<left.length;index++) difference|=left.charCodeAt(index)^right.charCodeAt(index);
  return difference===0;
}

export async function POST(request:Request) {
  // Vercel Cron sends CRON_SECRET as a Bearer token; RENTIA_CRON_SECRET is the older name.
  const secret=env.CRON_SECRET||env.RENTIA_CRON_SECRET;
  const authorization=request.headers.get('authorization')||'';
  const supplied=authorization.startsWith('Bearer ')?authorization.slice(7):'';
  if (!secret) return NextResponse.json({error:'cron_not_configured'},{status:503});
  if (!supplied||!secureEqual(supplied,secret)) return NextResponse.json({error:'unauthorized'},{status:401});
  const staleBefore=new Date(Date.now()-20*60*1000).toISOString();
  const meliUsers=mercadoLibreConfigured()?await meliUsersForReconciliation(staleBefore,2):[];
  const meliWork=Promise.all(meliUsers.map(async userId=>{
    try{return {userId,ok:true,...await reconcileMercadoLibre(userId)};}
    catch{return {userId,ok:false,error:'mercadolibre_reconciliation_pending'};}
  }));
  const users=await getTiendanubeUsersForReconciliation(staleBefore,10);
  const results=[];
  for (const userId of users) {
    try {
      const result=await reconcileTiendanube(userId,request.url,'scheduled');
      results.push({userId,ok:true,orders:result.orders,products:result.products,recovered:result.retry.recovered});
    } catch (error) {
      results.push({userId,ok:false,error:error instanceof Error?error.message:'reconciliation_failed'});
    }
  }
  // Shopify: misma lógica que Tiendanube (los avisos traen las ventas al instante; esto completa lo que falte).
  const shopify=[];
  for (const userId of shopifyConfigured()?await getStoreUsersForReconciliation('shopify',staleBefore,10):[]) {
    try { const result=await reconcileShopify(userId,request.url,'scheduled');shopify.push({userId,ok:true,orders:result.orders,products:result.products}); }
    catch { shopify.push({userId,ok:false,error:'shopify_reconciliation_pending'}); }
  }
  const mercadolibre=await meliWork;
  const productAds=mercadoLibreConfigured()?await Promise.all((await meliAdsUsersForReconciliation()).map(async userId=>({userId,...await syncMeliAds(userId)}))):[];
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
  return NextResponse.json({ok:true,processed:results.length+shopify.length+mercadolibre.length+productAds.length,results,shopify,mercadolibre,productAds,billing,trials,weekly,dispatch,shippingRule,cleanup,seats,invoicing,importPayments});
}

// Vercel Cron Jobs call the path with GET.
export const GET=POST;
