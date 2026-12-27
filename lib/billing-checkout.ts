import { applyPlanChange, applyPreapprovalStatus, clearPendingPlanChange, expireLapsedSubscriptions, findSubscriptionByPendingChange, findSubscriptionByPreapproval, recordError, lastApprovedPayment, recordSubscriptionPayment, saveProviderAmount, subscriptionsToCheck, subscriptionsToReprice, type SubscriptionRecord } from '../db/database';
import { applyDueScheduledChanges, applyScheduledPlanChange, approvedPaymentCount, clearScheduledPlanChange, findSubscriptionByScheduled, refundExists, saveScheduledAmount, scheduledToReprice, schedulePlanChange } from '../db/billing';
import { changeKind, firstChargeArs, periodStartOf, scheduledStart, upgradeCredit, type BillingChangeQuote } from './billing-changes';
import { getLiveRates } from './exchange-rate-provider';
import { GRACE_DAYS, arsAmount, getAuthorizedPayment, getPreapproval, listAuthorizedPayments, mercadoPagoToken, planUsd, updatePreapprovalAmount, type BillingCycle } from './mercadopago';
import { getPlan } from './plans';
import { notify, storeName } from './notifications';
import { paymentFailedEmail, planExpiredEmail, priceIncreaseEmail, subscriptionActiveEmail } from './email/templates';
import { createHash } from 'node:crypto';
import { cancelProviderSubscription } from './payments';

type Env=Record<string,string|undefined>;

// Dueños de Rentia que siempre pueden probar el cobro. Se guarda la huella del email, no el
// email: el repositorio es público.
const OWNER_HASHES=new Set(['d54d7d22fdd808660cfaa39fcbe81e05c1dd4e3975e98abecb40ed22f59200de','5f30737650ee791d884f4cfd7ec6c0f42e8ccfaac8c661799288c83cb23ac771']);
const ownerHash=(email:string)=>createHash('sha256').update(`rentia-tester:${email.trim().toLowerCase()}`).digest('hex');
// Dueños de Rentia: pueden entrar al panel de administración (/admin).
export const isRentiaOwnerEmail=(email:string|null|undefined)=>Boolean(email)&&OWNER_HASHES.has(ownerHash(email!));

// Quién puede pagar: mientras se prueba, solo los emails de RENTIA_BILLING_TESTERS; con
// RENTIA_BILLING_OPEN=1, todas las tiendas. Sin credenciales de Mercado Pago, nadie.
export function checkoutEnabledFor(email:string|null|undefined,env:Env=process.env) {
  if(!mercadoPagoToken(env))return false;
  if(env.RENTIA_BILLING_OPEN==='1')return true;
  return isBillingTester(email,env);
}

export function isBillingTester(email:string|null|undefined,env:Env=process.env) {
  if(!email)return false;
  const testers=(env.RENTIA_BILLING_TESTERS||'').split(',').map(item=>item.trim().toLowerCase()).filter(Boolean);
  return testers.includes(email.toLowerCase())||OWNER_HASHES.has(ownerHash(email));
}
// MERCADOPAGO_LIVE=1 gana sobre MERCADOPAGO_TEST: en Vercel editar una variable existente pide passkey,
// agregar una nueva no.
export const billingTestMode=(env:Env=process.env)=>env.MERCADOPAGO_TEST==='1'&&env.MERCADOPAGO_LIVE!=='1';

export async function officialDollar() {
  const rates=await getLiveRates(null);
  const sell=rates.quotes?.official?.sell;
  return typeof sell==='number'&&sell>0?sell:null;
}

export async function planAmountArs(planId:string,cycle:BillingCycle) {
  const usd=planUsd(getPlan(planId),cycle);
  const rate=await officialDollar();
  return usd===null||rate===null?null:{amount:arsAmount(usd,rate)!,usd,rate};
}

// Cambio de plan con Mercado Pago sobre un período pagado y vigente. Subida: rige al autorizar y el
// primer cobro descuenta lo que queda del período (lo cobrado × tiempo restante / duración); después
// vuelve al precio completo (lo ajusta la tarea diaria). Bajada: primer cobro y cambio al vencimiento.
export async function quotePlanChange(current:SubscriptionRecord,planId:string,cycle:BillingCycle,now=new Date()):Promise<BillingChangeQuote&{rate:number;usd:number}|null> {
  const price=await planAmountArs(planId,cycle);
  if(!price)return null;
  const kind=changeKind({planId:current.plan_id,cycle:current.billing_cycle},{planId,cycle});
  const startsAt=kind==='downgrade'?scheduledStart(current.current_period_end,now.getTime()):null;
  let credit=0;
  // Solo cuenta lo cobrado de verdad por el período en curso (un cobro aprobado del débito vigente desde
  // el inicio del período) y sin devolución pedida: un período que todavía no se cobró no da crédito.
  if(kind==='upgrade'&&current.status==='active'&&current.provider==='mercadopago'&&current.provider_subscription_id&&current.current_period_end) {
    const last=await lastApprovedPayment(current.user_id,current.provider_subscription_id);
    const start=periodStartOf(current.current_period_end,current.billing_cycle).getTime();
    if(last&&Date.parse(last.paidAt)>=start-2*86400000&&!await refundExists({mpPaymentId:last.mpPaymentId}))credit=upgradeCredit({paidArs:last.amount,periodEnd:current.current_period_end,cycle:current.billing_cycle,now});
  }
  return {kind,price:price.amount,credit,firstCharge:kind==='upgrade'?firstChargeArs(price.amount,credit):price.amount,startsAt,cycle,rate:price.rate,usd:price.usd};
}

// Cancela un débito en Mercado Pago sin frenar lo demás (el error queda registrado).
export async function cancelPreapprovalQuietly(userId:string,preapprovalId:string|null|undefined,context:string) {
  if(!preapprovalId)return false;
  try{await cancelProviderSubscription({user_id:userId,provider:'mercadopago',provider_subscription_id:preapprovalId});return true;}
  catch(error){await recordError({source:'server',path:context,message:`No se pudo cancelar la suscripción ${preapprovalId}: ${error instanceof Error?error.message:String(error)}`}).catch(()=>undefined);return false;}
}

// Antes de activar un plan pago: tiene que ser un plan con precio (no Gratis ni Enterprise) y el
// monto que aprobó el proveedor no puede ser menor al que se fijó al ir a pagar (1 % de redondeo).
// Si el proveedor no informa el monto no se puede comparar y se acepta.
export function paidPlanMatches(planId:string|null|undefined,cycle:string|null|undefined,paid:number|null|undefined,expected:number|null|undefined) {
  const plan=getPlan(planId);
  if(!planId||plan.id!==planId||planUsd(plan,cycle==='annual'?'annual':'monthly')===null||!(Number(plan.monthlyPrice)>0))return false;
  const due=Number(expected),amount=Number(paid);
  if(!(due>0)||!(amount>0))return true;
  return amount>=due*0.99;
}

// Trae el estado real de la suscripción en Mercado Pago y lo aplica en Rentia. Se usa al
// volver de Mercado Pago y en cada aviso (webhook): nunca se confía en lo que dice la URL.
export async function syncPreapproval(preapprovalId:string,expectedUserId?:string) {
  const token=mercadoPagoToken();
  if(!token)throw new Error('payments_not_configured');
  const preapproval=await getPreapproval(token,preapprovalId);
  const stored=await findSubscriptionByPreapproval(preapproval.id);
  const pending=stored?null:await findSubscriptionByPendingChange(preapproval.id,'mercadopago');
  const scheduled=stored||pending?null:await findSubscriptionByScheduled(preapproval.id);
  const userId=stored?.user_id||pending?.user_id||scheduled?.user_id||preapproval.externalReference;
  if(!userId||(expectedUserId&&userId!==expectedUserId))throw new Error('preapproval_not_owned');
  if(pending)return applyMercadoPagoPlanChange(userId,preapproval,pending);
  if(scheduled) {
    // Bajada agendada: si se cancela en Mercado Pago, se borra y el plan actual termina al vencimiento
    // (su débito ya estaba cancelado). Si ya terminó el período, rige el plan nuevo.
    if(['cancelled','rejected','expired'].includes(preapproval.status)){await clearScheduledPlanChange(userId,preapproval.id);return applyPreapprovalStatus(userId,{status:'cancelled',nextPaymentDate:null});}
    if(scheduled.current_period_end&&Date.parse(scheduled.current_period_end)<=Date.now()){await applyScheduledPlanChange(userId);return syncPreapproval(preapproval.id,expectedUserId);}
    return scheduled;
  }
  if(!stored)return null;
  // El débito anterior a una bajada agendada se canceló a propósito: su aviso no es una baja.
  if(stored.scheduled_subscription_id&&stored.scheduled_subscription_id!==preapproval.id&&preapproval.status==='cancelled')return stored;
  // Primer cobro aprobado de un pago nuevo: el monto tiene que cubrir el plan atado a ese pago.
  if(preapproval.status==='authorized'&&stored.provider_status==='pending'&&stored.checkout_subscription_id===preapproval.id&&!paidPlanMatches(stored.checkout_plan_id,stored.checkout_billing_cycle,preapproval.amount,stored.checkout_amount)) {
    await recordError({source:'server',path:'mercadopago checkout',message:`Monto aprobado ${preapproval.amount} no cubre el plan ${stored.checkout_plan_id} (${stored.checkout_amount}) en ${preapproval.id}: no se activa`}).catch(()=>undefined);
    return stored;
  }
  const updated=await applyPreapprovalStatus(userId,{status:preapproval.status,nextPaymentDate:preapproval.nextPaymentDate,amount:preapproval.amount});
  // Avisos por mail: plan activado (una vez por suscripción) y cobro rechazado (una vez por atraso).
  if(updated?.status==='active'&&updated.provider_status==='authorized'&&stored.provider_status!=='authorized') {
    await notify(userId,'subscription_active',preapproval.id,account=>subscriptionActiveEmail({ownerName:account.owner_name,storeName:storeName(account),planName:getPlan(updated.plan_id).name,amount:updated.provider_amount??preapproval.amount??null,cycle:updated.billing_cycle,nextPaymentDate:preapproval.nextPaymentDate}));
  }
  if(updated?.status==='past_due'&&updated.past_due_since) {
    const graceUntil=new Date(Date.parse(updated.past_due_since)+GRACE_DAYS*86400000).toISOString();
    await notify(userId,'payment_failed',updated.past_due_since,account=>paymentFailedEmail({ownerName:account.owner_name,storeName:storeName(account),planName:getPlan(updated.plan_id).name,graceUntil}));
  }
  return updated;
}

// Cambio de plan con Mercado Pago: cuando la suscripción nueva queda autorizada, reemplaza a la
// anterior y la anterior se da de baja (así no se cobran las dos). Si no se autoriza, se descarta.
async function applyMercadoPagoPlanChange(userId:string,preapproval:{id:string;status:string;amount:number;nextPaymentDate:string|null},pending:SubscriptionRecord) {
  if(['cancelled','rejected','expired'].includes(preapproval.status)){await clearPendingPlanChange(userId,preapproval.id);return null;}
  if(preapproval.status!=='authorized')return null;
  if(!paidPlanMatches(pending.pending_plan_id,pending.pending_billing_cycle,preapproval.amount,pending.pending_amount)) {
    await recordError({source:'server',path:'mercadopago plan change',message:`Monto aprobado ${preapproval.amount} no cubre el plan ${pending.pending_plan_id} (${pending.pending_amount}) en ${preapproval.id}: no se aplica el cambio`}).catch(()=>undefined);
    return null;
  }
  // Un cambio nuevo reemplaza a una bajada que ya estaba agendada. Si su débito no se puede cancelar, no se
  // aplica (se cobrarían los dos y la bajada vieja pisaría el plan nuevo); se reintenta con el próximo aviso.
  if(pending.scheduled_subscription_id&&pending.scheduled_subscription_id!==preapproval.id) {
    if(!await cancelPreapprovalQuietly(userId,pending.scheduled_subscription_id,'mercadopago plan change'))return null;
    await clearScheduledPlanChange(userId,pending.scheduled_subscription_id);
  }
  // Bajada: el plan actual sigue hasta el vencimiento y la nueva queda agendada. Primero se cancela el
  // débito actual (para que no se renueve y no se cobren los dos); si no se puede, no se agenda. Si se
  // autoriza tarde y el plan actual ya se renovó (vence más adelante), también se agenda: no se pierde
  // el período que se acaba de pagar.
  const now=Date.now();
  if(pending.pending_starts_at&&pending.current_period_end&&Date.parse(pending.current_period_end)>now+3600000) {
    if(pending.provider_subscription_id&&pending.provider_subscription_id!==preapproval.id&&!['cancelled'].includes(pending.provider_status||'')&&!await cancelPreapprovalQuietly(userId,pending.provider_subscription_id,'mercadopago scheduled change'))return null;
    return schedulePlanChange(userId,{subscriptionId:preapproval.id,amount:preapproval.amount});
  }
  // Subida con descuento en el primer cobro: se guarda el precio completo para el aviso de suba por el dólar.
  const list=await planAmountArs(pending.pending_plan_id||'',pending.pending_billing_cycle==='annual'?'annual':'monthly').catch(()=>null);
  const listAmount=list&&Number(pending.pending_amount)>0&&Number(pending.pending_amount)<list.amount*0.99?list.amount:null;
  const change=await applyPlanChange(userId,{subscriptionId:preapproval.id,nextPaymentDate:preapproval.nextPaymentDate,amount:preapproval.amount,listAmount});
  if(!change?.subscription)return null;
  // Un plan que estaba dado de baja ya no tiene débito que cancelar.
  if(change.previousSubscriptionId&&change.previousSubscriptionId!==preapproval.id&&change.previousProviderStatus!=='cancelled'){
    try{await cancelProviderSubscription({user_id:userId,provider:'mercadopago',provider_subscription_id:change.previousSubscriptionId});}
    catch(error){await recordError({source:'server',path:'mercadopago plan change',message:`No se pudo dar de baja la suscripción anterior ${change.previousSubscriptionId}: ${error instanceof Error?error.message:String(error)}`}).catch(()=>undefined);}
  }
  const updated=change.subscription;
  await notify(userId,'subscription_active',preapproval.id,account=>subscriptionActiveEmail({ownerName:account.owner_name,storeName:storeName(account),planName:getPlan(updated.plan_id).name,amount:updated.provider_amount??preapproval.amount,cycle:updated.billing_cycle,nextPaymentDate:preapproval.nextPaymentDate}));
  return updated;
}

// Respaldo de los avisos: lee la suscripción y sus cobros directo de Mercado Pago. Se usa al volver de
// pagar, al abrir Plan y facturación con un pago pendiente y en la tarea diaria.
export async function refreshPreapproval(preapprovalId:string,expectedUserId?:string) {
  const updated=await syncPreapproval(preapprovalId,expectedUserId);
  const stored=await findSubscriptionByPreapproval(preapprovalId);
  if(!stored||(expectedUserId&&stored.user_id!==expectedUserId))return updated;
  try {
    for(const payment of await listAuthorizedPayments(mercadoPagoToken(),preapprovalId))
      await recordSubscriptionPayment(stored.user_id,{id:payment.id,preapprovalId,amount:payment.amount,currency:payment.currency,status:payment.status||'pendiente',date:payment.date,mpPaymentId:payment.paymentId});
  } catch(error) {
    await recordError({source:'server',path:'mercadopago payments',message:`No se pudieron leer los cobros de ${preapprovalId}: ${error instanceof Error?error.message:String(error)}`}).catch(()=>undefined);
  }
  return updated;
}

// Aviso de un cobro: se guarda en el historial y se vuelve a leer la suscripción, que trae
// el próximo vencimiento (o queda pausada si el cobro no pasó).
export async function syncAuthorizedPayment(paymentId:string) {
  const token=mercadoPagoToken();
  if(!token)throw new Error('payments_not_configured');
  const payment=await getAuthorizedPayment(token,paymentId);
  if(!payment.preapprovalId)return null;
  let stored=await findSubscriptionByPreapproval(payment.preapprovalId);
  // El primer cobro de un cambio de plan puede avisarse antes que la suscripción nueva.
  if(!stored&&await findSubscriptionByPendingChange(payment.preapprovalId,'mercadopago')){await syncPreapproval(payment.preapprovalId);stored=await findSubscriptionByPreapproval(payment.preapprovalId);}
  // Primer cobro de una bajada agendada: llega al terminar el período pagado y la bajada rige.
  const scheduled=stored?null:await findSubscriptionByScheduled(payment.preapprovalId);
  if(scheduled) {
    const end=Date.parse(scheduled.current_period_end||'');
    if(Number.isFinite(end)&&end<=Date.now()+2*86400000){await applyScheduledPlanChange(scheduled.user_id,new Date(Math.max(Date.now(),end)));stored=await findSubscriptionByPreapproval(payment.preapprovalId);}
  }
  const owner=stored||scheduled;
  if(!owner)return null;
  // Se renovó el plan actual con una bajada todavía sin autorizar cuyo primer cobro ya pasó: queda vieja
  // (se agendaría sobre un período ya pagado). Se cancela en Mercado Pago y se borra; se elige de nuevo.
  if(stored&&stored.provider_subscription_id===payment.preapprovalId&&payment.status==='approved'&&stored.pending_subscription_id&&stored.pending_starts_at&&Date.parse(stored.pending_starts_at)<=Date.now()+86400000&&await cancelPreapprovalQuietly(stored.user_id,stored.pending_subscription_id,'mercadopago stale downgrade'))await clearPendingPlanChange(stored.user_id,stored.pending_subscription_id);
  await recordSubscriptionPayment(owner.user_id,{id:payment.id,preapprovalId:payment.preapprovalId,amount:payment.amount,currency:payment.currency,status:payment.status||'pendiente',date:payment.date,mpPaymentId:payment.paymentId});
  return syncPreapproval(payment.preapprovalId);
}

// Tarea diaria: actualiza el monto en pesos de cada suscripción al dólar oficial del día y
// pasa a Gratis las que terminaron su período o su gracia (sin borrar datos).
export async function dailyBillingMaintenance() {
  const token=mercadoPagoToken();
  const result={checked:0,repriced:0,failed:0,expired:0};
  // Antes que nada se lee el estado real: si se perdió un aviso, acá se activa el plan o se nota el cobro rechazado.
  if(token) for(const item of await subscriptionsToCheck()) {
    try {await refreshPreapproval(item.id,item.user_id);result.checked++;}
    catch(error) {result.failed++;await recordError({source:'server',path:'mercadopago daily check',message:`${item.id}: ${error instanceof Error?error.message:String(error)}`}).catch(()=>undefined);}
  }
  // Primero rigen las bajadas cuyo período pagado terminó (así se ajusta el débito que corresponde).
  await applyDueScheduledChanges();
  if(token) {
    const rate=await officialDollar();
    if(rate) for(const subscription of await subscriptionsToReprice()) {
      const usd=planUsd(getPlan(subscription.plan_id),subscription.billing_cycle==='annual'?'annual':'monthly');
      const amount=usd===null?null:arsAmount(usd,rate);
      if(!amount||amount===Number(subscription.provider_amount))continue;
      // Recién autorizada y sin cobro registrado (por ejemplo una subida, cuyo primer cobro lleva el
      // descuento): se espera dos días para no cambiar el monto antes de ese primer cobro.
      const last=await lastApprovedPayment(subscription.user_id,subscription.provider_subscription_id);
      if(!last&&subscription.current_period_end&&Date.now()<periodStartOf(subscription.current_period_end,subscription.billing_cycle).getTime()+2*86400000)continue;
      try {await updatePreapprovalAmount(token,subscription.provider_subscription_id,amount);await saveProviderAmount(subscription.user_id,amount);result.repriced++;}
      catch {result.failed++;continue;}
      // Si el próximo débito supera en más de un 10 % al último cobro, se avisa (una vez por cobro). Si ese
      // cobro fue el primero de una subida (con descuento), se compara con el precio completo del plan en ese
      // momento: volver al precio completo no es una suba por el dólar.
      const discounted=last!==null&&subscription.checkout_subscription_id===subscription.provider_subscription_id&&Number(subscription.checkout_list_amount)>last.amount&&await approvedPaymentCount(subscription.user_id,subscription.provider_subscription_id)===1;
      const previous=last?(discounted?Number(subscription.checkout_list_amount):last.amount):0;
      if(last&&previous>0&&amount>previous*1.1) await notify(subscription.user_id,'price_increase',`${subscription.provider_subscription_id}:${last.id}`,account=>priceIncreaseEmail({ownerName:account.owner_name,storeName:storeName(account),planName:getPlan(subscription.plan_id).name,previous,next:amount,rate}));
    }
    // Bajadas agendadas: su débito se ajusta con el precio del plan agendado, nunca con el actual.
    if(rate) for(const scheduled of await scheduledToReprice()) {
      const usd=planUsd(getPlan(scheduled.scheduled_plan_id),scheduled.scheduled_billing_cycle==='annual'?'annual':'monthly');
      const amount=usd===null?null:arsAmount(usd,rate);
      if(!amount||amount===Number(scheduled.scheduled_amount))continue;
      try {await updatePreapprovalAmount(token,scheduled.scheduled_subscription_id,amount);await saveScheduledAmount(scheduled.user_id,amount);result.repriced++;}
      catch {result.failed++;}
    }
  }
  const expired=await expireLapsedSubscriptions(GRACE_DAYS);
  result.expired=expired.length;
  const today=new Date().toISOString().slice(0,10);
  for(const userId of expired) await notify(userId,'plan_expired',today,account=>planExpiredEmail({ownerName:account.owner_name,storeName:storeName(account)}));
  return result;
}
