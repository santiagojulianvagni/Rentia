import { applyPlanChange, applyPreapprovalStatus, clearPendingPlanChange, expireLapsedSubscriptions, findSubscriptionByPendingChange, findSubscriptionByPreapproval, recordError, lastApprovedPayment, recordSubscriptionPayment, saveProviderAmount, subscriptionsToReprice } from '../db/database';
import { getLiveRates } from './exchange-rate-provider';
import { GRACE_DAYS, arsAmount, getAuthorizedPayment, getPreapproval, mercadoPagoToken, planUsd, updatePreapprovalAmount, type BillingCycle } from './mercadopago';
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
  const userId=stored?.user_id||pending?.user_id||preapproval.externalReference;
  if(!userId||(expectedUserId&&userId!==expectedUserId))throw new Error('preapproval_not_owned');
  if(pending)return applyMercadoPagoPlanChange(userId,preapproval,pending);
  if(!stored)return null;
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
async function applyMercadoPagoPlanChange(userId:string,preapproval:{id:string;status:string;amount:number;nextPaymentDate:string|null},pending:{pending_plan_id?:string|null;pending_billing_cycle?:string|null;pending_amount?:number|null}) {
  if(['cancelled','rejected','expired'].includes(preapproval.status)){await clearPendingPlanChange(userId,preapproval.id);return null;}
  if(preapproval.status!=='authorized')return null;
  if(!paidPlanMatches(pending.pending_plan_id,pending.pending_billing_cycle,preapproval.amount,pending.pending_amount)) {
    await recordError({source:'server',path:'mercadopago plan change',message:`Monto aprobado ${preapproval.amount} no cubre el plan ${pending.pending_plan_id} (${pending.pending_amount}) en ${preapproval.id}: no se aplica el cambio`}).catch(()=>undefined);
    return null;
  }
  const change=await applyPlanChange(userId,{subscriptionId:preapproval.id,nextPaymentDate:preapproval.nextPaymentDate,amount:preapproval.amount});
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
  if(!stored)return null;
  await recordSubscriptionPayment(stored.user_id,{id:payment.id,preapprovalId:payment.preapprovalId,amount:payment.amount,currency:payment.currency,status:payment.status||'pendiente',date:payment.date});
  return syncPreapproval(payment.preapprovalId);
}

// Tarea diaria: actualiza el monto en pesos de cada suscripción al dólar oficial del día y
// pasa a Gratis las que terminaron su período o su gracia (sin borrar datos).
export async function dailyBillingMaintenance() {
  const token=mercadoPagoToken();
  const result={repriced:0,failed:0,expired:0};
  if(token) {
    const rate=await officialDollar();
    if(rate) for(const subscription of await subscriptionsToReprice()) {
      const usd=planUsd(getPlan(subscription.plan_id),subscription.billing_cycle==='annual'?'annual':'monthly');
      const amount=usd===null?null:arsAmount(usd,rate);
      if(!amount||amount===Number(subscription.provider_amount))continue;
      try {await updatePreapprovalAmount(token,subscription.provider_subscription_id,amount);await saveProviderAmount(subscription.user_id,amount);result.repriced++;}
      catch {result.failed++;continue;}
      // Si el próximo débito supera en más de un 10 % al último cobro, se avisa (una vez por cobro).
      const last=await lastApprovedPayment(subscription.user_id,subscription.provider_subscription_id);
      if(last&&amount>last.amount*1.1) await notify(subscription.user_id,'price_increase',`${subscription.provider_subscription_id}:${last.id}`,account=>priceIncreaseEmail({ownerName:account.owner_name,storeName:storeName(account),planName:getPlan(subscription.plan_id).name,previous:last.amount,next:amount,rate}));
    }
  }
  const expired=await expireLapsedSubscriptions(GRACE_DAYS);
  result.expired=expired.length;
  const today=new Date().toISOString().slice(0,10);
  for(const userId of expired) await notify(userId,'plan_expired',today,account=>planExpiredEmail({ownerName:account.owner_name,storeName:storeName(account)}));
  return result;
}
