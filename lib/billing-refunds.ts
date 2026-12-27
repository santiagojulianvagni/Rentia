import { approvedPaymentsOn, createBillingRefund, endSubscriptionNow, getBillingRefund, getWithdrawal, hasOpenWithdrawal, refundExists, refundedAmount, resolveBillingRefund, resolveWithdrawal, voidOpenAnnualRefunds, type BillingRefund } from '../db/billing';
import { getAccount, getOrCreateSubscription, lastApprovedPayment, recordError, type SubscriptionRecord } from '../db/database';
import { annualCancelQuote, periodStartOf } from './billing-changes';
import { cancelPreapprovalQuietly } from './billing-checkout';
import { EMAIL_REPLY_TO, sendEmail } from './email/send';
import { refundDoneEmail, refundInternalEmail, withdrawalResolvedEmail } from './email/templates';
import { mercadoPagoToken, planUsd, refundPayment } from './mercadopago';
import { notify, storeName } from './notifications';
import { cancelProviderSubscription } from './payments';
import { getPlan } from './plans';

// Devoluciones de la suscripción. Ninguna mueve plata sola: se crean pendientes, le llega un mail
// a Rentia y un dueño las aprueba desde /admin (Mercado Pago) o las hace a mano (Shopify).

export type AnnualCancelInfo={provider:'mercadopago'|'shopify';currency:'ARS'|'USD';paid:number;mpPaymentId:string|null;subscriptionId:string|null;monthsUsed:number;refund:number;accessUntil:string;periodStart:string;dedupeKey:string};
const DAY=86400000;

// Baja de un plan anual pago y vigente: meses usados a precio mensual y el resto se devuelve. Vale una
// vez por año pagado (si ya hay una devolución de ese cobro, no), aunque el débito ya no se renueve
// (por ejemplo, si se canceló el cambio de plan o se dio de baja el débito desde Mercado Pago).
// Con Mercado Pago solo cuenta un cobro aprobado del año en curso: sin cobro, no hay nada que devolver.
export async function annualCancelInfo(subscription:SubscriptionRecord,now=new Date()):Promise<AnnualCancelInfo|null> {
  if(subscription.billing_cycle!=='annual'||subscription.status!=='active')return null;
  if(!subscription.current_period_end||Date.parse(subscription.current_period_end)<=now.getTime())return null;
  const periodStart=periodStartOf(subscription.current_period_end,'annual').getTime();
  if(subscription.provider==='mercadopago') {
    if(!subscription.provider_subscription_id||!['authorized','cancelled'].includes(subscription.provider_status||''))return null;
    const last=await lastApprovedPayment(subscription.user_id,subscription.provider_subscription_id);
    if(!last||!(last.amount>0)||!(Date.parse(last.paidAt)>=periodStart-2*DAY))return null;
    const dedupeKey=`annual:mp:${last.mpPaymentId||last.id}`;
    if(await refundExists({mpPaymentId:last.mpPaymentId,dedupeKey}))return null;
    return {provider:'mercadopago',currency:'ARS',paid:last.amount,mpPaymentId:last.mpPaymentId??null,subscriptionId:subscription.provider_subscription_id,dedupeKey,...annualCancelQuote({paid:last.amount,periodEnd:subscription.current_period_end,now})};
  }
  if(subscription.provider==='shopify'&&subscription.provider_status==='authorized') {
    const paid=planUsd(getPlan(subscription.plan_id),'annual');
    if(!paid)return null;
    const dedupeKey=`annual:shopify:${subscription.provider_subscription_id||subscription.user_id}:${new Date(periodStart).toISOString().slice(0,10)}`;
    if(await refundExists({dedupeKey}))return null;
    return {provider:'shopify',currency:'USD',paid,mpPaymentId:null,subscriptionId:subscription.provider_subscription_id,dedupeKey,...annualCancelQuote({paid,periodEnd:subscription.current_period_end,now,decimals:2})};
  }
  return null;
}

async function notifyOwner(refund:{id:number;user_id:string|null;provider:string;reason:string;refund_amount:number;paid_amount:number;currency:string;months_used:number|null}) {
  const account=refund.user_id?await getAccount(refund.user_id).catch(()=>null):null;
  await sendEmail(EMAIL_REPLY_TO,refundInternalEmail({id:refund.id,email:account?.email||'—',store:account?.store_name||null,provider:refund.provider,reason:refund.reason,paid:refund.paid_amount,refund:refund.refund_amount,currency:refund.currency,monthsUsed:refund.months_used}),{idempotencyKey:`refund:${refund.id}:internal`,lang:'es'}).catch(()=>undefined);
}

// Al dar de baja un anual: queda la devolución pendiente de aprobación (Shopify: a mano) y se avisa a Rentia.
export async function createAnnualCancelRefund(userId:string,info:AnnualCancelInfo) {
  if(!(info.refund>0))return null;
  // Dos bajas al mismo tiempo: la clave única deja una sola devolución (la segunda devuelve null).
  const refund=await createBillingRefund({userId,provider:info.provider,reason:'annual_cancel',subscriptionId:info.subscriptionId,mpPaymentId:info.mpPaymentId,paidAmount:info.paid,refundAmount:info.refund,currency:info.currency,monthsUsed:info.monthsUsed,status:info.provider==='shopify'?'manual':'pending',dedupeKey:info.dedupeKey});
  if(refund)await notifyOwner(refund);
  return refund;
}

// Aviso al cliente cuando la devolución está hecha (por Mercado Pago o a mano). Sale una sola vez.
async function notifyRefundDone(refund:BillingRefund) {
  if(!refund.user_id)return false;
  const sent=await notify(refund.user_id,'refund_done',String(refund.id),account=>refundDoneEmail({ownerName:account.owner_name,storeName:storeName(account),amount:refund.refund_amount,currency:refund.currency,provider:refund.provider,manual:refund.status==='manual'}));
  return sent.sent;
}

// Un dueño aprueba la devolución: se pide a Mercado Pago, a la misma tarjeta. La clave de
// idempotencia es fija por devolución, así repetir el pedido nunca devuelve dos veces.
// notifyCustomer: falso cuando el aviso va dentro del mail del arrepentimiento resuelto.
export async function executeRefund(id:number,actor:string|null,notifyCustomer=true) {
  const refund=await getBillingRefund(id);
  if(!refund)throw new Error('refund_not_found');
  if(refund.resolved_at)throw new Error('already_resolved');
  if(refund.provider!=='mercadopago')throw new Error('manual_only');
  if(!refund.mp_payment_id)return resolveBillingRefund(id,{status:'failed',error:'Falta el id del pago en Mercado Pago: hay que devolverlo a mano.'});
  const token=mercadoPagoToken();
  if(!token)return resolveBillingRefund(id,{status:'failed',error:'payments_not_configured'});
  try {
    await refundPayment(token,refund.mp_payment_id,refund.refund_amount>=refund.paid_amount?null:refund.refund_amount,`rentia-refund-${refund.id}`);
    const done=await resolveBillingRefund(id,{status:'done',actor});
    if(done&&notifyCustomer)return {...done,emailed:await notifyRefundDone(done)};
    return done;
  } catch(error) {
    const message=error instanceof Error?error.message:String(error);
    await recordError({source:'server',path:'billing refund',message:`Devolución ${refund.id}: ${message}`}).catch(()=>undefined);
    return resolveBillingRefund(id,{status:'failed',error:message.slice(0,300)});
  }
}

// Devuelta por fuera de Mercado Pago (más de ~180 días, Shopify, transferencia): solo se anota.
export async function markRefundManual(id:number,actor:string|null) {
  const refund=await getBillingRefund(id);
  if(!refund)throw new Error('refund_not_found');
  if(refund.resolved_at)throw new Error('already_resolved');
  const done=await resolveBillingRefund(id,{status:'manual',actor,error:refund.error});
  return done?{...done,emailed:await notifyRefundDone(done)}:done;
}

// Botón de arrepentimiento: se devuelve el total de lo cobrado en los 10 días corridos anteriores al
// pedido (o después) por una contratación de ese plazo (no una renovación), y solo del medio de pago con
// el que se cobra hoy. Mercado Pago: cobros aprobados del débito vigente, agendado o pendiente (descontando
// lo ya devuelto). Shopify: el período en curso, a mano. Un cobro más viejo o una renovación no se devuelven
// desde acá (se informan para decidir a mano).
export const WITHDRAWAL_DAYS=10;
export type WithdrawalRefundItem={provider:'mercadopago'|'shopify';amount:number;paid:number;currency:string;paidAt:string|null;mpPaymentId:string|null;subscriptionId:string|null};
export type WithdrawalRefundPlan={items:WithdrawalRefundItem[];older:{amount:number;currency:string;paidAt:string|null}|null};

export async function withdrawalRefunds(withdrawal:{created_at:string;user_id:string|null},subscription?:SubscriptionRecord|null):Promise<WithdrawalRefundPlan> {
  const none={items:[],older:null};
  if(!withdrawal.user_id)return none;
  const current=subscription===undefined?await getOrCreateSubscription(withdrawal.user_id):subscription;
  if(!current||current.provider==='complimentary')return none;
  const since=Date.parse(withdrawal.created_at)-WITHDRAWAL_DAYS*DAY;
  if(current.provider==='mercadopago') {
    const debits=[current.provider_subscription_id,current.scheduled_subscription_id,current.pending_subscription_id].filter((id):id is string=>Boolean(id));
    const items:WithdrawalRefundItem[]=[];let older:WithdrawalRefundPlan['older']=null;
    const payments=await approvedPaymentsOn(current.user_id,[...new Set(debits)]);
    // Primer cobro de cada débito: si es de antes del plazo, un cobro reciente es una renovación, no una contratación.
    const first=new Map<string,number>();
    for(const payment of payments)first.set(payment.preapprovalId,Math.min(first.get(payment.preapprovalId)??Infinity,Date.parse(payment.paidAt)));
    for(const payment of payments) {
      if(!(Date.parse(payment.paidAt)>=since)||!((first.get(payment.preapprovalId)??0)>=since)){older??={amount:payment.amount,currency:payment.currency,paidAt:payment.paidAt};continue;}
      const amount=Math.round((payment.amount-await refundedAmount({mpPaymentId:payment.mpPaymentId}))*100)/100;
      if(amount>0)items.push({provider:'mercadopago',amount,paid:payment.amount,currency:payment.currency,paidAt:payment.paidAt,mpPaymentId:payment.mpPaymentId,subscriptionId:payment.preapprovalId});
    }
    return {items,older};
  }
  if(current.provider==='shopify'&&['active','past_due'].includes(current.status)) {
    const cycle=current.billing_cycle==='annual'?'annual':'monthly';
    const paid=Number(current.provider_amount)||planUsd(getPlan(current.plan_id),cycle)||0;
    if(!(paid>0))return none;
    // Shopify cobra al empezar cada período: la fecha del cobro es el inicio del período en curso.
    const paidAt=current.current_period_end?periodStartOf(current.current_period_end,cycle).toISOString():null;
    if(paidAt&&!(Date.parse(paidAt)>=since))return {items:[],older:{amount:paid,currency:'USD',paidAt}};
    const amount=Math.round((paid-await refundedAmount({shopifySubscriptionId:current.provider_subscription_id}))*100)/100;
    if(!(amount>0))return none;
    return {items:[{provider:'shopify',amount,paid,currency:'USD',paidAt,mpPaymentId:null,subscriptionId:current.provider_subscription_id??null}],older:null};
  }
  return none;
}

// Para avisarlo en el panel: 'available' si hoy hay un cobro que se devolvería completo, 'requested' si
// ya lo pidió y falta resolverlo. Mismo cálculo que usa el dueño de Rentia al resolver el pedido.
export type WithdrawalState='available'|'requested'|null;
export async function withdrawalState(subscription:SubscriptionRecord,now=new Date()):Promise<WithdrawalState> {
  const plan=await withdrawalRefunds({created_at:now.toISOString(),user_id:subscription.user_id},subscription);
  if(!plan.items.length)return null;
  return await hasOpenWithdrawal(subscription.user_id)?'requested':'available';
}

// Resolver: el plan termina ya (se cancela en el proveedor y pasa a Gratis), se devuelve lo que
// corresponde (ver withdrawalRefunds) y el pedido queda resuelto.
export async function resolveWithdrawalRequest(id:number,actor:string) {
  const withdrawal=await getWithdrawal(id);
  if(!withdrawal)throw new Error('withdrawal_not_found');
  if(withdrawal.resolved_at)throw new Error('already_resolved');
  const refunds:BillingRefund[]=[];
  const subscription=withdrawal.user_id?await getOrCreateSubscription(withdrawal.user_id):null;
  if(subscription&&subscription.provider!=='complimentary') {
    const userId=subscription.user_id;
    // Se calcula antes de terminar el plan (después ya no hay débito ni período en curso).
    const plan=await withdrawalRefunds(withdrawal,subscription);
    if(subscription.provider==='mercadopago') {
      // El débito agendado o pendiente se cobraría después: se cancelan también.
      await cancelPreapprovalQuietly(userId,subscription.scheduled_subscription_id,'withdrawal resolve');
      await cancelPreapprovalQuietly(userId,subscription.pending_subscription_id,'withdrawal resolve');
      if(subscription.provider_subscription_id&&subscription.provider_status!=='cancelled')await cancelProviderSubscription(subscription).catch(()=>{throw new Error('provider_cancel_failed');});
    } else if(subscription.provider==='shopify'&&subscription.provider_subscription_id) {
      await cancelProviderSubscription(subscription).catch(()=>{throw new Error('provider_cancel_failed');});
    }
    await endSubscriptionNow(userId,actor);
    for(const item of plan.items) {
      const created=await createBillingRefund({userId,provider:item.provider,reason:'withdrawal',subscriptionId:item.subscriptionId,mpPaymentId:item.mpPaymentId,withdrawalId:id,paidAmount:item.paid,refundAmount:item.amount,currency:item.currency,status:item.provider==='shopify'?'manual':'pending',dedupeKey:`withdrawal:${id}:${item.mpPaymentId||item.subscriptionId||item.provider}`});
      if(!created)continue;
      // La devolución total reemplaza a la de una baja anual del mismo cobro que siguiera abierta.
      await voidOpenAnnualRefunds({userId,mpPaymentId:item.mpPaymentId,subscriptionId:item.provider==='shopify'?item.subscriptionId:null,actor});
      const done=item.provider==='mercadopago'?await executeRefund(created.id,actor,false):created;
      if(done)refunds.push(done);
    }
  }
  const refund=refunds.find(item=>item.status==='failed')??refunds[0]??null;
  const resolved=await resolveWithdrawal(id);
  // El mail del pedido promete avisar cuando esté hecho. Sin cuenta asociada (o con plan regalado) no se cambió nada.
  let emailed=false;
  if(subscription&&subscription.provider!=='complimentary') {
    const total=Math.round(refunds.reduce((sum,item)=>sum+item.refund_amount,0)*100)/100;
    const info=refund?{amount:total,currency:refund.currency,done:refunds.every(item=>item.status==='done')}:null;
    emailed=(await notify(subscription.user_id,'withdrawal_resolved',withdrawal.code,account=>withdrawalResolvedEmail({ownerName:account.owner_name,storeName:storeName(account),code:withdrawal.code,refund:info}))).sent;
  }
  return {withdrawal:resolved,refund,refunds,emailed};
}

// Cerrar sin cambios: el pedido no corresponde (fuera de plazo, o el titular de la cuenta no lo confirmó).
// No cancela el plan ni devuelve nada.
export async function closeWithdrawalRequest(id:number) {
  const withdrawal=await getWithdrawal(id);
  if(!withdrawal)throw new Error('withdrawal_not_found');
  if(withdrawal.resolved_at)throw new Error('already_resolved');
  return {withdrawal:await resolveWithdrawal(id,'closed'),refund:null};
}
