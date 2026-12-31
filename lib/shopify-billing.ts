import { applyPlanChange, applyPreapprovalStatus, cancelSubscription, clearPendingPlanChange, findSubscriptionByPendingChange, findSubscriptionByPreapproval, getAccount, getIntegrationCredentials, getIntegrations, getOrCreateSubscription, recordError, SANDBOX_BLOCKING_CHANNELS, savePendingCheckout, savePendingPlanChange, type SubscriptionRecord } from '../db/database';
import { isBillingTester, paidPlanMatches } from './billing-checkout';
import { subscriptionActiveEmail, subscriptionCanceledEmail } from './email/templates';
import { notify, storeName } from './notifications';
import { getPlan, type RentiaPlan } from './plans';
import { shopifyConfigured, shopifyCredentials, shopifyGraphql } from './shopify';

type Env=Record<string,string|undefined>;
type UnknownRecord=Record<string,unknown>;
const record=(value:unknown):UnknownRecord=>value&&typeof value==='object'&&!Array.isArray(value)?value as UnknownRecord:{};
const text=(value:unknown)=>value===null||value===undefined?'':String(value).trim();

// Cobro mixto: las tiendas que conectan Shopify pagan Rentia por Shopify (regla de la App Store),
// en dólares y sumado a su factura de Shopify. El resto sigue con Mercado Pago. Una suscripción
// de Mercado Pago que ya está andando se respeta.
// 'none': la cuenta todavía no tiene una tienda que defina cómo paga (ni Shopify ni Tiendanube/Mercado Libre):
// no se ofrece ningún cobro hasta conectar una.
export type BillingProvider='mercadopago'|'shopify'|'none';

// Quien usa Rentia desde Shopify paga por Shopify (lo exige la Shopify App Store), aunque haya
// desconectado la tienda desde el panel: la app sigue instalada en su Shopify. Solo vuelve a Mercado
// Pago quien ya no tiene Shopify y vende por otro canal (Tiendanube o Mercado Libre). Una
// suscripción de Mercado Pago que ya estaba andando se respeta hasta que termine.
export type ShopifyPresence={connected:boolean;ever?:boolean;otherStore?:boolean;origin?:boolean};
export function billingProviderFor(subscription:{provider:string|null;provider_status?:string|null}|null,shopify:boolean|ShopifyPresence):BillingProvider {
  const presence=typeof shopify==='boolean'?{connected:shopify}:shopify;
  if(subscription?.provider==='mercadopago'&&['authorized','paused'].includes(subscription.provider_status||''))return 'mercadopago';
  if(presence.connected)return 'shopify';
  if((presence.ever||presence.origin)&&!presence.otherStore)return 'shopify';
  return presence.otherStore?'mercadopago':'none';
}

export async function shopifyStoreFor(userId:string) {
  const integration=await getIntegrationCredentials(userId,'shopify');
  return integration?.external_store_id||null;
}

// Precio en Shopify: el mismo del plan en dólares (el anual vale 10 meses).
export function shopifyChargeInput(plan:RentiaPlan,cycle:'monthly'|'annual',input:{returnUrl:string;test:boolean;trialDays:number}) {
  if(plan.monthlyPrice===null||plan.monthlyPrice<=0)throw new Error('invalid_plan');
  const amount=cycle==='annual'?plan.monthlyPrice*10:plan.monthlyPrice;
  return {
    amount,
    variables:{
      name:`Rentia ${plan.name} · ${cycle==='annual'?'anual':'mensual'}`,
      returnUrl:input.returnUrl,
      test:input.test,
      trialDays:Math.max(0,Math.min(30,Math.floor(input.trialDays)))||null,
      lineItems:[{plan:{appRecurringPricingDetails:{price:{amount,currencyCode:'USD'},interval:cycle==='annual'?'ANNUAL':'EVERY_30_DAYS'}}}],
    },
  };
}

// Estado de Shopify → el mismo vocabulario que usa Mercado Pago en Rentia.
export function shopifyChargeStatus(status:string) {
  const value=status.toUpperCase();
  if(value==='ACTIVE')return 'authorized';
  if(value==='FROZEN')return 'paused';
  if(value==='CANCELLED')return 'cancelled';
  if(value==='DECLINED')return 'declined';
  if(value==='EXPIRED')return 'expired';
  return 'pending';
}

const CREATE_CHARGE=`mutation RentiaCharge($name:String!,$returnUrl:URL!,$test:Boolean,$trialDays:Int,$lineItems:[AppSubscriptionLineItemInput!]!){appSubscriptionCreate(name:$name,returnUrl:$returnUrl,test:$test,trialDays:$trialDays,lineItems:$lineItems){appSubscription{id status} confirmationUrl userErrors{field message}}}`;
const CHARGE_STATUS=`query RentiaChargeStatus($id:ID!){node(id:$id){... on AppSubscription{id status currentPeriodEnd test}}}`;
const CANCEL_CHARGE=`mutation RentiaChargeCancel($id:ID!){appSubscriptionCancel(id:$id){appSubscription{id status} userErrors{message}}}`;
const DEV_STORE=`query RentiaDevStore{shop{plan{partnerDevelopment}}}`;
const CHARGE_PRICE=`query RentiaChargePrice($id:ID!){node(id:$id){... on AppSubscription{lineItems{plan{pricingDetails{... on AppRecurringPricing{price{amount}}}}}}}}`;

// Las tiendas de desarrollo (de prueba) solo aceptan cobros de prueba, que no cobran plata real.
async function isDevelopmentStore(shop:string,token:string,env:Env) {
  if(env.SHOPIFY_BILLING_TEST==='1')return true;
  return partnerDevelopmentStore(shop,token);
}
async function partnerDevelopmentStore(shop:string,token:string) {
  const data=await shopifyGraphql(shop,token,DEV_STORE).catch(()=>null);
  return record(record(record(data).shop).plan).partnerDevelopment===true;
}

// Tiendas cuyos cobros de prueba activan el plan completo: las de Rentia para probar o revisar
// (SHOPIFY_TEST_CHARGE_SHOPS, separadas por coma; "tienda" o "tienda.myshopify.com").
export function testChargeShops(env:Env=process.env) {
  return (env.SHOPIFY_TEST_CHARGE_SHOPS||'').split(',').map(item=>item.trim().toLowerCase()).filter(Boolean).map(item=>item.includes('.')?item:`${item}.myshopify.com`);
}

// Un cobro de prueba no mueve plata. Activa un plan pago:
// - completo ('full') en las tiendas de SHOPIFY_TEST_CHARGE_SHOPS o si el dueño prueba el cobro de
//   Rentia (isBillingTester);
// - acotado ('sandbox') en una tienda de desarrollo real de Shopify (así la prueban quienes revisan
//   la app para la Shopify App Store) siempre que la cuenta no venda por otra tienda; si después
//   conecta una, el plan deja de valer (getOrCreateSubscription);
// - nunca ('refused') en el resto.
export async function testChargeGrant(userId:string,env:Env=process.env):Promise<'full'|'sandbox'|'refused'> {
  const integration=await getIntegrationCredentials(userId,'shopify');
  const shop=(integration?.external_store_id||'').trim().toLowerCase();
  if(shop&&testChargeShops(env).includes(shop))return 'full';
  const account=await getAccount(userId);
  if(isBillingTester(account?.email,env))return 'full';
  const {results}=await getIntegrations(userId);
  if(results.some(item=>item.status==='connected'&&SANDBOX_BLOCKING_CHANNELS.includes(item.provider)))return 'refused';
  const credentials=await shopifyCredentials(userId).catch(()=>null);
  return credentials&&await partnerDevelopmentStore(credentials.shop,credentials.token)?'sandbox':'refused';
}

// Precio que Shopify tiene para el cobro (null si no se pudo leer).
async function shopifyChargePrice(userId:string,chargeId:string) {
  try {
    const {shop,token}=await shopifyCredentials(userId);
    const node=record(record(await shopifyGraphql(shop,token,CHARGE_PRICE,{id:chargeId})).node);
    const amounts=(Array.isArray(node.lineItems)?node.lineItems:[]).map(item=>Number(record(record(record(record(item).plan).pricingDetails).price).amount)).filter(amount=>Number.isFinite(amount)&&amount>0);
    return amounts.length?amounts.reduce((sum,amount)=>sum+amount,0):null;
  } catch { return null; }
}

// El cobro aprobado tiene que cubrir el precio del plan atado a él (en dólares, el anual = 10 meses).
async function chargeCoversPlan(userId:string,chargeId:string,planId:string|null|undefined,cycle:string|null|undefined) {
  const plan=getPlan(planId);
  const price=plan.monthlyPrice===null?null:cycle==='annual'?plan.monthlyPrice*10:plan.monthlyPrice;
  const ok=paidPlanMatches(planId,cycle,await shopifyChargePrice(userId,chargeId),price);
  if(!ok)await recordError({source:'server',path:'shopify checkout',message:`El cobro ${chargeId} no cubre el plan ${planId} (${cycle}): no se activa`}).catch(()=>undefined);
  return ok;
}

type ChargeInfo={test?:boolean};
export type AppliedCharge=SubscriptionRecord&{testChargeRefused?:boolean};

// Toda tienda con Shopify conectada puede pagar por Shopify (lo pide la Shopify App Store). Las
// tiendas de desarrollo pagan con cobros de prueba, que no mueven plata real.
export async function shopifyCheckoutAccess(userId:string,env:Env=process.env) {
  if(!shopifyConfigured())return {enabled:false,testMode:false};
  const {shop,token}=await shopifyCredentials(userId);
  const test=await isDevelopmentStore(shop,token,env);
  return {enabled:true,testMode:test};
}

// change: quien ya paga un plan por Shopify y elige otro. Shopify reemplaza el cobro anterior al
// aprobar el nuevo (y ajusta lo ya pagado); en Rentia el plan actual sigue hasta esa aprobación.
export async function createShopifyCheckout(userId:string,input:{plan:RentiaPlan;cycle:'monthly'|'annual';returnUrl:string;termsVersion:string;change?:boolean},env:Env=process.env) {
  const {shop,token}=await shopifyCredentials(userId);
  const subscription=await getOrCreateSubscription(userId);
  const trialLeft=!input.change&&subscription?.status==='trialing'?Math.ceil((Date.parse(subscription.trial_ends_at)-Date.now())/86400000):0;
  const test=await isDevelopmentStore(shop,token,env);
  const charge=shopifyChargeInput(input.plan,input.cycle,{returnUrl:input.returnUrl,test,trialDays:trialLeft});
  const result=record(record(await shopifyGraphql(shop,token,CREATE_CHARGE,charge.variables)).appSubscriptionCreate);
  const problems=(Array.isArray(result.userErrors)?result.userErrors:[]).map(error=>text(record(error).message)).filter(Boolean);
  const id=text(record(result.appSubscription).id);
  const confirmationUrl=text(result.confirmationUrl);
  if(problems.length||!id||!confirmationUrl)throw new Error(`Shopify no creó el cobro: ${problems.join('; ')||'sin enlace de aprobación'}`);
  if(input.change)await savePendingPlanChange(userId,{planId:input.plan.id,cycle:input.cycle,subscriptionId:id,amount:charge.amount,termsVersion:input.termsVersion});
  else await savePendingCheckout(userId,{planId:input.plan.id,cycle:input.cycle,preapprovalId:id,amount:charge.amount,termsVersion:input.termsVersion,provider:'shopify'});
  return {confirmationUrl,amount:charge.amount,test};
}

// Aplica en Rentia el estado real del cobro en Shopify (al volver de aprobarlo y en cada aviso).
// charge.test: el cobro es de prueba (no mueve plata); ver testChargeGrant.
export async function applyShopifyCharge(userId:string,chargeId:string,status:string,currentPeriodEnd:string|null,charge:ChargeInfo={},env:Env=process.env):Promise<AppliedCharge|null> {
  const stored=await findSubscriptionByPreapproval(chargeId,'shopify');
  if(!stored){
    const pending=await findSubscriptionByPendingChange(chargeId,'shopify');
    if(!pending||pending.user_id!==userId)return null;
    return applyShopifyPlanChange(userId,chargeId,status,currentPeriodEnd,charge,pending,env);
  }
  if(stored.user_id!==userId)return null;
  // Al aprobar un cambio de plan, Shopify cancela el cobro anterior: si ese aviso llega antes que el
  // del cobro nuevo, primero se lee el nuevo para no dar de baja el plan por error.
  if(stored.pending_subscription_id&&status!=='ACTIVE'){
    const {shop,token}=await shopifyCredentials(userId);
    const node=record(record(await shopifyGraphql(shop,token,CHARGE_STATUS,{id:stored.pending_subscription_id})).node);
    if(text(node.status)==='ACTIVE')return applyShopifyPlanChange(userId,stored.pending_subscription_id,'ACTIVE',text(node.currentPeriodEnd)||null,{test:node.test===true},stored,env);
  }
  let sandbox=false;
  if(status==='ACTIVE') {
    // Primera aprobación (o vuelta de un cobro congelado): se revisa antes de dar el plan.
    const fresh=stored.provider_status!=='authorized';
    const grant=charge.test?await testChargeGrant(userId,env):'full';
    if(grant==='refused'&&fresh)return {...stored,testChargeRefused:true};
    sandbox=grant!=='full';
    if(fresh&&stored.checkout_subscription_id===chargeId&&!await chargeCoversPlan(userId,chargeId,stored.checkout_plan_id,stored.checkout_billing_cycle))return stored;
  }
  const updated=await applyPreapprovalStatus(userId,{status:shopifyChargeStatus(status),nextPaymentDate:currentPeriodEnd,sandbox});
  if(updated?.status==='active'&&updated.provider_status==='authorized'&&stored.provider_status!=='authorized') {
    await notify(userId,'subscription_active',chargeId,account=>subscriptionActiveEmail({ownerName:account.owner_name,storeName:storeName(account),planName:getPlan(updated.plan_id).name,amount:updated.provider_amount??null,cycle:updated.billing_cycle,nextPaymentDate:currentPeriodEnd,provider:'shopify'}));
  }
  return updated;
}

async function applyShopifyPlanChange(userId:string,chargeId:string,status:string,currentPeriodEnd:string|null,charge:ChargeInfo,row:SubscriptionRecord,env:Env):Promise<AppliedCharge|null> {
  if(['DECLINED','EXPIRED','CANCELLED'].includes(status)){await clearPendingPlanChange(userId,chargeId);return getOrCreateSubscription(userId);}
  if(status!=='ACTIVE')return getOrCreateSubscription(userId);
  const grant=charge.test?await testChargeGrant(userId,env):'full';
  if(grant==='refused'){
    await clearPendingPlanChange(userId,chargeId);
    const current=await getOrCreateSubscription(userId);
    return current?{...current,testChargeRefused:true}:null;
  }
  if(row.pending_subscription_id===chargeId&&!await chargeCoversPlan(userId,chargeId,row.pending_plan_id,row.pending_billing_cycle))return getOrCreateSubscription(userId);
  const change=await applyPlanChange(userId,{subscriptionId:chargeId,nextPaymentDate:currentPeriodEnd,sandbox:grant!=='full'});
  const updated=change?.subscription;
  if(updated)await notify(userId,'subscription_active',chargeId,account=>subscriptionActiveEmail({ownerName:account.owner_name,storeName:storeName(account),planName:getPlan(updated.plan_id).name,amount:updated.provider_amount??null,cycle:updated.billing_cycle,nextPaymentDate:currentPeriodEnd,provider:'shopify'}));
  return updated??null;
}

export async function syncShopifyCharge(userId:string,chargeId?:string|null) {
  const subscription=await getOrCreateSubscription(userId);
  const id=chargeId&&/^\d+$/.test(chargeId)?`gid://shopify/AppSubscription/${chargeId}`:chargeId||subscription?.provider_subscription_id;
  if(!id||subscription?.provider!=='shopify')return null;
  const {shop,token}=await shopifyCredentials(userId);
  const node=record(record(await shopifyGraphql(shop,token,CHARGE_STATUS,{id})).node);
  if(!text(node.id))return null;
  return applyShopifyCharge(userId,text(node.id),text(node.status),text(node.currentPeriodEnd)||null,{test:node.test===true});
}

// ¿El cobro guardado sigue activo en Shopify? Al desinstalar la app, Shopify lo cancela.
export async function shopifyChargeActive(userId:string,store:string) {
  const subscription=await getOrCreateSubscription(userId);
  if(subscription?.provider!=='shopify'||!subscription.provider_subscription_id)return false;
  const {shop,token}=await shopifyCredentials(userId,store);
  const node=record(record(await shopifyGraphql(shop,token,CHARGE_STATUS,{id:subscription.provider_subscription_id})).node);
  return text(node.status)==='ACTIVE';
}

export async function cancelShopifyCharge(userId:string,chargeId:string) {
  const {shop,token}=await shopifyCredentials(userId);
  const result=record(record(await shopifyGraphql(shop,token,CANCEL_CHARGE,{id:chargeId})).appSubscriptionCancel);
  const problems=(Array.isArray(result.userErrors)?result.userErrors:[]).map(error=>text(record(error).message)).filter(Boolean);
  if(problems.length)throw new Error(`Shopify no canceló el cobro: ${problems.join('; ')}`);
  return {cancelled:true};
}

// Al desinstalar la app, Shopify cancela el cobro solo: se anota igual que una baja (el plan
// sigue hasta el final del período ya pagado). Con un plan anual es una baja anual como la del panel:
// acceso hasta el final del mes en curso, devolución de los meses que quedan (a mano, por Shopify) y mail.
export async function shopifyUninstalledBilling(userId:string) {
  const subscription=await getOrCreateSubscription(userId);
  if(subscription?.provider!=='shopify'||!subscription.provider_subscription_id||subscription.provider_status==='cancelled')return null;
  const {annualCancelInfo,createAnnualCancelRefund}=await import('./billing-refunds');
  const annual=await annualCancelInfo(subscription).catch(()=>null);
  const updated=await applyPreapprovalStatus(userId,{status:'cancelled',nextPaymentDate:null});
  if(!annual||!(annual.refund>0))return updated;
  const cancelled=await cancelSubscription(userId,'shopify-uninstall',{accessUntil:annual.accessUntil});
  if(await createAnnualCancelRefund(userId,annual)) {
    await notify(userId,'subscription_canceled',cancelled?.canceled_at||new Date().toISOString(),account=>subscriptionCanceledEmail({ownerName:account.owner_name,storeName:storeName(account),planName:getPlan(subscription.plan_id).name,until:cancelled?.current_period_end??annual.accessUntil,refund:{amount:annual.refund,currency:annual.currency,provider:annual.provider}})).catch(()=>undefined);
  }
  return cancelled;
}
