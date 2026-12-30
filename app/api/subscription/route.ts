import { z } from 'zod';
import { getIntegrations, applyPreapprovalStatus, cancelSubscription, savePendingPlanChange, getOrderQuota, getOrderUsageLast30Days, getOrCreateSubscription, recordError, savePendingCheckout, saveRequestedPlan } from '../../../db/database';
import { billingTestMode, cancelPreapprovalQuietly, checkoutEnabledFor, planAmountArs, quotePlanChange, refreshPreapproval } from '../../../lib/billing-checkout';
import { annualCancelInfo, createAnnualCancelRefund, withdrawalState, type WithdrawalState } from '../../../lib/billing-refunds';
import { clearScheduledPlanChange } from '../../../db/billing';
import { getBillingProfile, listOwnerEmails, listPlanPayments, monthlyPlanSales, openPlanRequest } from '../../../db/plan-page';
import { sentEmails } from '../../../lib/email/names';
import { argentinaMonth } from '../../../lib/local-date';
import { monthsBefore } from '../../../lib/plan-usage';
import { longDate } from '../../../lib/email/templates';
import { hasShopifyOrigin } from '../../../db/database';
import { billingProviderFor, createShopifyCheckout, shopifyCheckoutAccess, syncShopifyCharge, type BillingProvider } from '../../../lib/shopify-billing';
import { createPreapproval, mercadoPagoToken } from '../../../lib/mercadopago';
import { checkoutReason } from '../../../lib/checkout-problem';
import { publicOrigin } from '../../../lib/public-origin';
import { billingEnforced } from '../../../lib/billing';
import { cancelProviderSubscription } from '../../../lib/payments';
import { notify, storeName } from '../../../lib/notifications';
import { subscriptionCanceledEmail } from '../../../lib/email/templates';
import { getPlan, plansFor, recommendedPlan, RENTIA_PLANS } from '../../../lib/plans';
import { requireRecentVerification } from '../../../lib/reverification';
import { canEditArea } from '../../../server/team-permissions';
import { TERMS_VERSION } from '../../../lib/terms';
import { recordTermsFromRequest } from '../../../db/terms';
import { HttpError, route } from '../../../server/http/route';

// annualRefund: plan anual con devolución disponible al darse de baja (aunque el débito ya no se renueve).
type Checkout={checkoutEnabled:boolean;testMode:boolean;payerEmail:string;payments:Awaited<ReturnType<typeof listPlanPayments>>;billingProvider:BillingProvider;annualRefund:boolean;withdrawal:WithdrawalState};
function serialize(userId:string,subscription:NonNullable<Awaited<ReturnType<typeof getOrCreateSubscription>>>,orders:number,canManage:boolean,quota:Awaited<ReturnType<typeof getOrderQuota>>,checkout?:Checkout) {
  const currentPlan=getPlan(subscription.plan_id);
  const recommendation=recommendedPlan(orders);
  const trialMs=new Date(subscription.trial_ends_at).getTime()-Date.now();
  const trialDaysRemaining=Math.max(0,Math.ceil(trialMs/(24*60*60*1000)));
  const limit=subscription.status==='trialing'?recommendation.orders:currentPlan.orders;
  const plans=plansFor(checkout?.billingProvider??(subscription.provider==='shopify'?'shopify':'mercadopago'));
  // Con Shopify el plan más grande de la ficha es Pro: se recomienda ese aunque el volumen sea mayor.
  const suggested=plans.includes(recommendation)?recommendation:plans[plans.length-1];
  return {
    userId,
    subscription:{
      planId:subscription.plan_id,
      requestedPlanId:subscription.requested_plan_id,
      pendingPlanId:subscription.pending_plan_id??null,
      // Bajada agendada: rige desde currentPeriodEnd.
      scheduledPlanId:subscription.scheduled_plan_id??null,
      scheduledBillingCycle:subscription.scheduled_billing_cycle??null,
      scheduledAmount:subscription.scheduled_amount??null,
      status:subscription.status,
      billingCycle:subscription.billing_cycle,
      trialEndsAt:subscription.trial_ends_at,
      trialDaysRemaining,
      currentPeriodEnd:subscription.current_period_end,
      cancelAtPeriodEnd:Boolean(subscription.cancel_at_period_end),
      canceledAt:subscription.canceled_at??null,
      termsAcceptedAt:subscription.terms_accepted_at??null,
      providerStatus:subscription.provider_status??null,
      pastDueSince:subscription.past_due_since??null,
      providerAmount:subscription.provider_amount??null,
      complimentary:subscription.provider==='complimentary',
    },
    usage:{orders,limit,percent:limit?Math.min(100,Math.round(orders/limit*100)):0},
    currentPlan,
    recommendation:suggested,
    plans,
    billingEnabled:billingEnforced(),
    termsVersion:TERMS_VERSION,
    quota,
    canManage,
    ...(checkout||{checkoutEnabled:false,testMode:false,payerEmail:'',payments:[],billingProvider:subscription.provider==='shopify'?'shopify':'mercadopago',annualRefund:false,withdrawal:null}),
  };
}

// Cobro mixto: quien usa Rentia desde Shopify paga por Shopify; el resto, con Mercado Pago.
const STORE_CHANNELS=['tiendanube','mercadolibre'];
async function billingProvider(userId:string) {
  const [subscription,{results:integrations},origin]=await Promise.all([getOrCreateSubscription(userId),getIntegrations(userId),hasShopifyOrigin(userId)]);
  const shopify=integrations.filter(item=>item.provider==='shopify');
  return billingProviderFor(subscription,{
    connected:shopify.some(item=>item.status==='connected'),
    ever:shopify.length>0,
    origin,
    otherStore:integrations.some(item=>STORE_CHANNELS.includes(item.provider)&&item.status==='connected'),
  });
}

async function checkoutInfo(user:{id:string;email:string}):Promise<Checkout> {
  const provider=await billingProvider(user.id);
  const payments=await listPlanPayments(user.id);
  const current=await getOrCreateSubscription(user.id);
  const annualRefund=current?((await annualCancelInfo(current).catch(()=>null))?.refund??0)>0:false;
  const withdrawal=current?await withdrawalState(current).catch(()=>null):null;
  if(provider==='shopify') {
    const access=await shopifyCheckoutAccess(user.id).catch(()=>({enabled:false,testMode:false}));
    return {checkoutEnabled:access.enabled,testMode:access.testMode,payerEmail:user.email,payments,billingProvider:'shopify',annualRefund,withdrawal};
  }
  // Sin tienda conectada no se ofrece ningún cobro: primero hay que conectar Shopify, Tiendanube o Mercado Libre.
  if(provider==='none')return {checkoutEnabled:false,testMode:false,payerEmail:user.email,payments,billingProvider:'none',annualRefund,withdrawal};
  return {checkoutEnabled:checkoutEnabledFor(user.email),testMode:billingTestMode(),payerEmail:user.email,payments,billingProvider:'mercadopago',annualRefund,withdrawal};
}

// Plan pago en curso con ese proveedor (vigente, con un cobro atrasado o dado de baja hasta el fin del período).
function paidPeriod(subscription:{status:string;provider:string|null},provider:BillingProvider) {
  return ['active','past_due'].includes(subscription.status)&&subscription.provider===provider;
}

const PlanBody=z.object({chargeId:z.unknown().optional(),action:z.unknown().optional(),planId:z.unknown().optional(),billingCycle:z.unknown().optional(),acceptTerms:z.unknown().optional(),confirmation:z.unknown().optional(),payerEmail:z.unknown().optional(),preapprovalId:z.unknown().optional()}).default({});

export const GET=route({},async({user})=>{
  const subscription=await getOrCreateSubscription(user.id);
  if (!subscription) throw new HttpError(404,'account_not_found');
  const manages=await canEditArea(user,'configuracion');
  const [orders,quota,checkout,extras]=await Promise.all([getOrderUsageLast30Days(user.id),getOrderQuota(user.id),checkoutInfo(user),pageExtras(user.id,manages)]);
  return {...serialize(user.id,subscription,orders,manages,quota,manages?checkout:{...checkout,payments:[],payerEmail:''}),...extras};
});

// Lo que solo se lee al abrir la pantalla: las respuestas a las acciones no lo repiten (el panel conserva lo que ya tenía).
// Los pagos, la factura y los mails son para quien maneja la configuración; las ventas por mes, para todos.
async function pageExtras(userId:string,manages:boolean) {
  const since=monthsBefore(argentinaMonth(new Date().toISOString()),11);
  const [months,emails,billing,enterpriseAskedAt]=await Promise.all([monthlyPlanSales(userId,since),...(manages?[listOwnerEmails(userId).then(sentEmails),getBillingProfile(userId),openPlanRequest(userId)] as const:[[],null,null] as const)]);
  return {months,emails,billing,enterpriseAskedAt};
}

export const POST=route({access:'manager',body:PlanBody,invalidBody:'invalid_plan'},async({user,body,request})=>{
  if (body.action==='checkout') {
    // Ir a Mercado Pago (o a Shopify) a aprobar el cobro. El plan se activa recién cuando lo confirman.
    const info=await checkoutInfo(user);
    if (!info.checkoutEnabled) throw new HttpError(403,'checkout_disabled');
    const plan=RENTIA_PLANS.find(item=>item.id===body.planId);
    const cycle=body.billingCycle==='annual'?'annual':'monthly';
    if (!plan||plan.id==='free'||plan.id==='enterprise'||!plansFor(info.billingProvider).includes(plan)) throw new HttpError(400,'invalid_plan');
    if (body.acceptTerms!==true) throw new HttpError(400,'terms_required');
    // Queda registrado quién aceptó, qué versión y cuándo (además de la versión en la suscripción).
    await recordTermsFromRequest(request,user,'checkout');
    if (info.billingProvider==='shopify') {
      const current=await getOrCreateSubscription(user.id);
      if (!current) throw new HttpError(404,'account_not_found');
      if (current.provider==='complimentary') throw new HttpError(409,'complimentary_plan');
      // Con un plan pago en curso (aunque esté dado de baja), elegir otro es un cambio de plan: queda
      // pendiente y no toca el plan ni la baja hasta que se aprueba. El mismo plan y ciclo vigente, no.
      const change=paidPeriod(current,'shopify');
      if (change&&current.provider_status==='authorized'&&current.plan_id===plan.id&&current.billing_cycle===cycle) throw new HttpError(409,'already_subscribed');
      try {
        const charge=await createShopifyCheckout(user.id,{plan,cycle,change,returnUrl:`${publicOrigin()}/panel?section=plan&sh=volver`,termsVersion:TERMS_VERSION});
        return {ok:true,initPoint:charge.confirmationUrl,amount:charge.amount,currency:'USD'};
      } catch (error) {
        const detail=error instanceof Error?error.message:String(error);
        await recordError({source:'server',path:'/api/subscription checkout shopify',message:detail}).catch(()=>undefined);
        throw new HttpError(502,'checkout_failed',info.testMode?{detail}:undefined);
      }
    }
    const payerEmail=typeof body.payerEmail==='string'&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.payerEmail.trim())?body.payerEmail.trim().toLowerCase():user.email;
    const current=await getOrCreateSubscription(user.id);
    if (!current) throw new HttpError(404,'account_not_found');
    if (current.provider==='complimentary') throw new HttpError(409,'complimentary_plan');
    const change=paidPeriod(current,'mercadopago');
    if (change&&current.provider_status==='authorized'&&current.plan_id===plan.id&&current.billing_cycle===cycle) throw new HttpError(409,'already_subscribed');
    if (!change&&current.status==='active'&&current.provider_status==='authorized') throw new HttpError(409,'already_subscribed');
    const price=await planAmountArs(plan.id,cycle);
    if (!price) throw new HttpError(503,'exchange_rate_unavailable');
    // Cambio de plan: una subida se cobra ya, con el crédito de lo que queda del período (solo el primer
    // cobro); una bajada empieza a cobrarse al vencimiento y recién ahí cambia el plan.
    const quote=change?await quotePlanChange(current,plan.id,cycle):null;
    if (change&&!quote) throw new HttpError(503,'exchange_rate_unavailable');
    const amount=quote?quote.firstCharge:price.amount;
    const startDate=quote?quote.startsAt:null;
    const origin=publicOrigin();
    try {
      const preapproval=await createPreapproval({token:mercadoPagoToken(),reason:`Rentia ${plan.name} · ${cycle==='annual'?'anual':'mensual'}`,userId:user.id,payerEmail,amount,cycle,backUrl:`${origin}/panel?section=plan&mp=volver`,notificationUrl:`${origin}/api/webhooks/mercadopago`,startDate});
      if (!preapproval.id||!preapproval.initPoint) throw new Error('missing_init_point');
      if (change) await savePendingPlanChange(user.id,{planId:plan.id,cycle,subscriptionId:preapproval.id,amount,termsVersion:TERMS_VERSION,startsAt:startDate});
      else await savePendingCheckout(user.id,{planId:plan.id,cycle,preapprovalId:preapproval.id,amount:price.amount,termsVersion:TERMS_VERSION});
      return {ok:true,initPoint:preapproval.initPoint,amount,rate:price.rate,...(quote?{change:{kind:quote.kind,credit:quote.credit,price:quote.price,startsAt:quote.startsAt}}:{})};
    } catch (error) {
      if (error instanceof HttpError) throw error;
      const detail=error instanceof Error?error.message:String(error);
      await recordError({source:'server',path:'/api/subscription checkout',message:detail}).catch(()=>undefined);
      // En modo prueba se muestra el motivo de Mercado Pago para poder corregirlo.
      console.error('rentia-checkout',detail);
      throw new HttpError(502,'checkout_failed',{reason:checkoutReason(detail),...(billingTestMode()?{detail}:{})});
    }
  }
  if (body.action==='sync') {
    // Al volver de Mercado Pago o Shopify: se lee el estado real allá, no se confía en la dirección.
    const current=await getOrCreateSubscription(user.id);
    if (current?.provider==='shopify') {
      let synced:Awaited<ReturnType<typeof syncShopifyCharge>>=null;
      try { synced=await syncShopifyCharge(user.id,typeof body.chargeId==='string'&&body.chargeId?body.chargeId:null); } catch { throw new HttpError(502,'sync_failed'); }
      const subscription=await getOrCreateSubscription(user.id);
      const orders=await getOrderUsageLast30Days(user.id);
      // Cobro de prueba (tienda de desarrollo) que no activa un plan pago: ver testChargeGrant.
      const testRefused=Boolean(synced?.testChargeRefused)||Boolean(subscription?.test_charge_sandbox&&subscription.status==='active'&&subscription.plan_id==='free');
      const message=testRefused?'El cobro que aprobaste en Shopify es de prueba (tienda de desarrollo) y no activa un plan pago en una cuenta que también vende por Tiendanube o Mercado Libre.':subscription?.status==='active'&&subscription.provider_status==='authorized'?`¡Listo! Tu plan ${getPlan(subscription.plan_id).name} ya está activo. El cobro se suma a tu factura de Shopify.`:subscription?.provider_status==='pending'?'Shopify todavía no confirmó el cobro. Si ya lo aprobaste, se activa solo en unos minutos.':'No se aprobó el cobro en Shopify.';
      return {...serialize(user.id,subscription!,orders,true,await getOrderQuota(user.id),await checkoutInfo(user)),message};
    }
    const preapprovalId=typeof body.preapprovalId==='string'&&body.preapprovalId?body.preapprovalId:current?.provider_subscription_id;
    if (!preapprovalId) throw new HttpError(404,'no_checkout');
    try { await refreshPreapproval(preapprovalId,user.id); } catch { throw new HttpError(502,'sync_failed'); }
    const subscription=await getOrCreateSubscription(user.id);
    const orders=await getOrderUsageLast30Days(user.id);
    const message=subscription?.status==='active'?`¡Listo! Tu plan ${getPlan(subscription.plan_id).name} ya está activo.`:subscription?.provider_status==='pending'?'Mercado Pago todavía no confirmó el pago. Si ya lo hiciste, se activa solo en unos minutos.':'No se completó el pago en Mercado Pago.';
    return {...serialize(user.id,subscription!,orders,true,await getOrderQuota(user.id),await checkoutInfo(user)),message};
  }
  if (body.action==='quote') {
    // Lo que se va a cobrar o devolver, para mostrarlo antes de confirmar. No cambia nada.
    const current=await getOrCreateSubscription(user.id);
    if (!current) throw new HttpError(404,'account_not_found');
    if (body.planId===undefined) {
      const annual=await annualCancelInfo(current);
      return {cancel:annual&&annual.refund>0?{refund:annual.refund,currency:annual.currency,provider:annual.provider,monthsUsed:annual.monthsUsed,accessUntil:annual.accessUntil}:null};
    }
    const plan=RENTIA_PLANS.find(item=>item.id===body.planId);
    const cycle=body.billingCycle==='annual'?'annual':'monthly';
    if (!plan||plan.id==='free'||plan.id==='enterprise') throw new HttpError(400,'invalid_plan');
    if (!paidPeriod(current,'mercadopago')) return {change:null};
    const quote=await quotePlanChange(current,plan.id,cycle);
    if (!quote) throw new HttpError(503,'exchange_rate_unavailable');
    return {change:{kind:quote.kind,price:quote.price,credit:quote.credit,firstCharge:quote.firstCharge,startsAt:quote.startsAt,cycle,currency:'ARS'}};
  }
  if (body.action==='undo_change') {
    // Deshacer una bajada agendada: se cancela su débito en Mercado Pago. El débito del plan actual ya
    // se había cancelado (Mercado Pago no permite reactivarlo): el plan sigue hasta el vencimiento.
    const current=await getOrCreateSubscription(user.id);
    if (!current?.scheduled_subscription_id) throw new HttpError(409,'no_scheduled_change');
    try { await cancelProviderSubscription({user_id:user.id,provider:'mercadopago',provider_subscription_id:current.scheduled_subscription_id}); }
    catch { throw new HttpError(502,'provider_cancel_failed'); }
    await clearScheduledPlanChange(user.id,current.scheduled_subscription_id);
    const subscription=await applyPreapprovalStatus(user.id,{status:'cancelled',nextPaymentDate:null});
    const orders=await getOrderUsageLast30Days(user.id);
    const name=getPlan(current.plan_id).name;
    const until=current.current_period_end?` hasta el ${longDate(current.current_period_end)}`:' hasta el final del período pagado';
    return {...serialize(user.id,subscription!,orders,true,await getOrderQuota(user.id),await checkoutInfo(user)),message:`Listo, cancelamos el cambio a ${getPlan(current.scheduled_plan_id).name}. Seguís con ${name}${until}. Para seguir con ${name} después, elegilo de nuevo acá.`};
  }
  if (body.action==='cancel') {
    // Doble resguardo contra una baja sin querer: confirmación escrita y verificación de identidad reciente.
    if (body.confirmation!=='DAR DE BAJA') throw new HttpError(400,'confirmation_required');
    const reverify=await requireRecentVerification();
    if (reverify) return reverify;
    const current=await getOrCreateSubscription(user.id);
    if (!current) throw new HttpError(404,'account_not_found');
    if (current.provider==='complimentary') throw new HttpError(409,'complimentary_plan');
    // Plan anual vigente: se cobran los meses usados a precio mensual y el resto se devuelve
    // (con aprobación de Rentia). El acceso sigue hasta el final del mes en curso del plan.
    const annual=await annualCancelInfo(current);
    const refunding=annual&&annual.refund>0?annual:null;
    if (current.status==='active'||current.status==='past_due') {
      if (current.provider==='mercadopago') {
        // Una bajada agendada se cobraría al vencimiento: se cancela primero. Un cambio que espera
        // aprobación también (si falla, queda registrado y no frena la baja).
        if (current.scheduled_subscription_id) {
          try { await cancelProviderSubscription({user_id:user.id,provider:'mercadopago',provider_subscription_id:current.scheduled_subscription_id}); }
          catch { throw new HttpError(502,'provider_cancel_failed'); }
        }
        await cancelPreapprovalQuietly(user.id,current.pending_subscription_id,'/api/subscription cancel');
      }
      let cancelled=false;
      // El débito del plan actual ya está cancelado si había una bajada agendada.
      if (current.provider==='mercadopago'&&current.provider_status==='cancelled') cancelled=true;
      else {
        try { cancelled=(await cancelProviderSubscription(current)).cancelled; }
        catch { throw new HttpError(502,'provider_cancel_failed'); }
      }
      // Mercado Pago ya canceló: se anota enseguida, sin esperar su aviso, así no se le vuelve a ajustar el precio.
      if (cancelled) await applyPreapprovalStatus(user.id,{status:'cancelled',nextPaymentDate:null});
    }
    const subscription=await cancelSubscription(user.id,user.clerkUserId||user.email,{accessUntil:refunding?.accessUntil??null});
    if (!subscription) throw new HttpError(404,'account_not_found');
    if (refunding) await createAnnualCancelRefund(user.id,refunding);
    if (current.status==='active'||current.status==='past_due') {
      await notify(user.id,'subscription_canceled',subscription.canceled_at||new Date().toISOString(),account=>subscriptionCanceledEmail({ownerName:account.owner_name,storeName:storeName(account),planName:getPlan(current.plan_id).name,until:subscription.current_period_end??null,refund:refunding?{amount:refunding.refund,currency:refunding.currency,provider:refunding.provider}:null}));
    }
    const orders=await getOrderUsageLast30Days(user.id);
    const planName=getPlan(current.plan_id).name;
    const refundText=refunding?(refunding.currency==='USD'?`USD ${new Intl.NumberFormat('es-AR',{maximumFractionDigits:2}).format(refunding.refund)}`:`$ ${new Intl.NumberFormat('es-AR',{maximumFractionDigits:0}).format(refunding.refund)}`):'';
    const message=refunding
      ?(refunding.provider==='shopify'
        ?`Listo, te diste de baja. Seguís con ${planName} hasta el ${longDate(refunding.accessUntil)} y te devolvemos ${refundText} por Shopify dentro de los 10 días hábiles.`
        :`Listo, te diste de baja. Seguís con ${planName} hasta el ${longDate(refunding.accessUntil)} y te devolvemos ${refundText} a la misma tarjeta dentro de los 10 días hábiles.`)
      :current.status==='active'||current.status==='past_due'
      ?`Listo, te diste de baja. No se te va a cobrar más y seguís con ${planName} hasta el final del período pagado.`
      :'Listo, quitamos el plan que habías elegido. No se realizó ni se realizará ningún cobro.';
    return {...serialize(user.id,subscription,orders,true,await getOrderQuota(user.id),await checkoutInfo(user)),message};
  }
  const plan=RENTIA_PLANS.find(item=>item.id===body.planId);
  const billingCycle=body.billingCycle==='annual'?'annual':'monthly';
  if (!plan||plan.id==='free'||!plansFor(await billingProvider(user.id)).includes(plan)) throw new HttpError(400,'invalid_plan');
  if (body.acceptTerms!==true) throw new HttpError(400,'terms_required');
  await recordTermsFromRequest(request,user,'plan_choice');
  // Guardar una preferencia es solo para quien todavía no paga. Con un plan pago en curso o un pago
  // esperando aprobación, cambiar de plan pasa siempre por el checkout (y se activa lo que se paga).
  const current=await getOrCreateSubscription(user.id);
  if (!current) throw new HttpError(404,'account_not_found');
  if (['active','past_due'].includes(current.status)||current.pending_subscription_id||(current.provider_status==='pending'&&current.provider_subscription_id)) throw new HttpError(409,'checkout_required');
  const subscription=await saveRequestedPlan(user.id,plan.id,billingCycle,TERMS_VERSION);
  if (!subscription) throw new HttpError(404,'account_not_found');
  const orders=await getOrderUsageLast30Days(user.id);
  return {...serialize(user.id,subscription,orders,true,await getOrderQuota(user.id),await checkoutInfo(user)),message:'Plan guardado. Todavía no se realizó ningún cobro.'};
});
