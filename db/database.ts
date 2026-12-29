import { learnedFees } from '../lib/pago-nube-learned';
import { nextCommissionCheck } from '../lib/commission-retries';
import type { StockPlace } from '../lib/stock-places';
import { defaultAlertSettings, type AlertSettings } from '../lib/alerts';
import { markPrefix, type AlertMark } from '../lib/alert-marks';
import { database, type Statement } from './client';
import {orderSearch} from '../lib/order-search';
import type {StateRow} from '../lib/order-list';
import {SKU_COST_LOOKUP,ITEM_COST_JOINS,ITEM_UNIT_COST_SQL,ITEM_COST_SOURCE_SQL,ORDER_ARRIVALS_SQL,orderBatchSql,orderElsewhereSql,orderExportSql,orderIdsSql,orderListSql,orderPageSql,orderStatesSql,PAID_TOTAL_SQL,PRODUCT_SALES_BATCH_SQL} from '../lib/commerce-queries';
import type {AnalyticsOrder} from '../lib/order-calculations';
import {atomicBatches} from '../lib/atomic-batches';
import {ARGENTINA_DAY_SQL,ARGENTINA_MONTH_SQL,argentinaDay,argentinaDayStart,argentinaMonth} from '../lib/local-date';
import {billingEnforced,monthKey,monthlyOrderLimit,QUOTA_ORDER_SQL} from '../lib/billing';
import type {CashAccount,ImportInput,ImportPayment,ImportRecord} from '../lib/imports';
import {applyDueScheduledChanges,applyScheduledPlanChange} from './billing';

export type Account = {
  user_id: string; email: string; owner_name: string; store_name: string;
  country: string; currency: string; trial_started_at: string;
  created_at: string; updated_at: string;
};

export type SubscriptionRecord = {
  user_id:string; plan_id:string; requested_plan_id:string|null; status:string; billing_cycle:string;
  trial_ends_at:string; provider:string|null; provider_customer_id:string|null; provider_subscription_id:string|null;
  current_period_start:string|null; current_period_end:string|null; created_at:string; updated_at:string;
  terms_version?:string|null; terms_accepted_at?:string|null; cancel_at_period_end?:boolean; canceled_at?:string|null; canceled_by?:string|null; past_due_since?:string|null; provider_amount?:number|null; provider_status?:string|null;
  pending_plan_id?:string|null; pending_billing_cycle?:string|null; pending_subscription_id?:string|null; pending_amount?:number|null;
  checkout_plan_id?:string|null; checkout_billing_cycle?:string|null; checkout_subscription_id?:string|null; checkout_amount?:number|null; checkout_list_amount?:number|null; test_charge_sandbox?:boolean;
  pending_starts_at?:string|null; scheduled_plan_id?:string|null; scheduled_billing_cycle?:string|null; scheduled_subscription_id?:string|null; scheduled_amount?:number|null; scheduled_at?:string|null;
};

export type SyncedProduct = {
  externalId:string; name:string; imageUrl:string|null; published:boolean;
  createdAt:string|null; updatedAt:string|null; categories?:string[]|null;
  variants:Array<{externalId:string;sku:string|null;price:number;cost:number;stock:number|null;stockManagement:boolean;places?:StockPlace[]|null}>;
};

export type SyncedOrder = {
  externalId:string; number:string|null; currency:string; status:string; paymentStatus:string;
  paymentMethod:string|null; paymentType:string|null; paymentInstallments:number|null; shippingStatus:string|null; shippingCost:number|null; total:number; subtotal:number; discount:number; createdAt:string; updatedAt:string|null;
  customerKey?:string|null; province?:string|null; city?:string|null; shippingMethod?:string|null; storefront?:string|null; landingUtm?:string|null; contactKeys?:string|null; paidAt?:string|null;
  items:Array<{externalLineId:string;productId:string|null;variantId:string|null;name:string;sku:string|null;quantity:number;unitPrice:number;unitCost:number}>;
};

export type ExternalRevenueEntry = {
  revenueDate:string; orderCount:number; revenue:number; currency:string; productCost?:number|null;
};

export type ExchangeRateSettings = {
  rate_type:string; base_rate:number; adjustment_percent:number; updated_at:string;
};

export type AnalyticsDateRange = { start:string; end:string };

export type MetaAdAccountInput = {
  externalId:string; name:string; currency:string; timezoneName:string|null; accountStatus:number;
};

export type MetaCampaignInput = {
  externalId:string; name:string; status:string|null; effectiveStatus:string|null; dailyBudget:number; lifetimeBudget:number;
  objective?:string|null; bidStrategy?:string|null; startTime?:string|null; stopTime?:string|null; adsetDailyBudget?:number; adsetLifetimeBudget?:number; activeAdsets?:number;
};

export type MetaInsightInput = {
  campaignId:string; date:string; spend:number; impressions:number; clicks:number; purchases:number; purchaseValue:number;
};

// TikTok Ads (solo lectura): cuentas publicitarias autorizadas y gasto diario por campaña.
export type TiktokAdAccountInput = {
  externalId:string; name:string; currency:string; timezoneName:string|null; accountStatus:string|null;
};

export type TiktokInsightInput = {
  campaignId:string; campaignName:string; date:string; spend:number; impressions:number; clicks:number; purchases:number; purchaseValue:number;
};

export type TiktokAdAccount = {external_account_id:string;name:string;currency:string;timezone_name:string|null;account_status:string|null;selected:number;history_synced_at:string|null;synced_at:string};

// Google Ads (solo lectura): cuentas que se pueden medir y gasto diario por campaña.
export type GoogleAdsAccountInput = {
  externalId:string; name:string; currency:string; timezoneName:string|null; accountStatus:string|null; loginCustomerId:string|null;
};

export type GoogleAdsInsightInput = {
  campaignId:string; campaignName:string; campaignStatus:string|null; date:string; spend:number; impressions:number; clicks:number; conversions:number; conversionsValue:number;
};

export type GoogleAdsAccount = {external_account_id:string;name:string;currency:string;timezone_name:string|null;account_status:string|null;login_customer_id:string|null;selected:number;history_synced_at:string|null;synced_at:string};

export type WebhookEventRecord = {
  id:number; provider:string; event_key:string; user_id:string|null; external_store_id:string;
  event_type:string; resource_id:string|null; payload_json:string; status:string; attempts:number;
  last_error:string|null; next_retry_at:string|null; received_at:string; processed_at:string|null; updated_at:string;
};

async function runInChunks(statements:Statement[],size=50) {
  for (let index=0;index<statements.length;index+=size) await database().batch(statements.slice(index,index+size));
}

// Schema changes are applied by scripts/migrate.mjs on every deploy. Running
// DDL from request handlers could leave API requests waiting on locks, so the
// call sites stay lightweight and deployments own schema changes.
export async function ensureSchema() {
  return;
}

export async function getAccount(userId: string) {
  await ensureSchema();
  const account=await database().prepare('SELECT * FROM accounts WHERE user_id = ?').bind(userId).first<Account&{is_test?:unknown}>();
  // is_test es de la administración de Rentia: el panel de la tienda recibe esta cuenta entera.
  if (account) delete account.is_test;
  return account as Account|null;
}

// Idioma del dueño (es, en o pt): con él se mandan los mails de la cuenta.
// Meta de facturación propia del mes (AAAA-MM). Solo vale para ese mes; null la borra.
export async function getMonthlyGoal(userId:string,month:string) {
  await ensureSchema();
  const row=await database().prepare('SELECT goal_amount FROM accounts WHERE user_id=? AND goal_month=?').bind(userId,month).first<{goal_amount:number|null}>();
  return row?.goal_amount===null||row?.goal_amount===undefined?null:Number(row.goal_amount);
}

export async function setMonthlyGoal(userId:string,month:string,amount:number|null) {
  await ensureSchema();
  await database().prepare('UPDATE accounts SET goal_month=?,goal_amount=? WHERE user_id=?').bind(amount===null?null:month,amount,userId).run();
}

export async function setAccountLanguage(userId:string,language:'es'|'en'|'pt') {
  await ensureSchema();
  await database().prepare('UPDATE accounts SET language=? WHERE user_id=?').bind(language,userId).run();
}

export async function getAccountLanguageByEmail(email:string):Promise<'es'|'en'|'pt'> {
  await ensureSchema();
  const row=await database().prepare('SELECT language FROM accounts WHERE lower(email)=lower(?) LIMIT 1').bind(email).first<{language:string|null}>();
  return row?.language==='en'||row?.language==='pt'?row.language:'es';
}

export async function getAccountByEmail(email:string) {
  await ensureSchema();
  return database().prepare('SELECT * FROM accounts WHERE lower(email) = lower(?) LIMIT 1').bind(email).first<Account>();
}

export type StoreIdentityLink = {
  store_user_id:string;
  clerk_organization_id:string;
  owner_clerk_user_id:string;
};

export async function getStoreIdentityByOrganization(organizationId:string) {
  await ensureSchema();
  return database().prepare('SELECT store_user_id,clerk_organization_id,owner_clerk_user_id FROM store_identity_links WHERE clerk_organization_id=?')
    .bind(organizationId).first<StoreIdentityLink>();
}

export async function getStoreIdentityByOwner(clerkUserId:string) {
  await ensureSchema();
  return database().prepare('SELECT store_user_id,clerk_organization_id,owner_clerk_user_id FROM store_identity_links WHERE owner_clerk_user_id=? ORDER BY created_at LIMIT 1')
    .bind(clerkUserId).first<StoreIdentityLink>();
}

export async function getStoreIdentityByAccount(storeUserId:string) {
  await ensureSchema();
  return database().prepare('SELECT store_user_id,clerk_organization_id,owner_clerk_user_id FROM store_identity_links WHERE store_user_id=?')
    .bind(storeUserId).first<StoreIdentityLink>();
}

export async function saveStoreIdentityLink(input:{storeUserId:string;organizationId:string;ownerClerkUserId:string}) {
  await ensureSchema();
  const now=new Date().toISOString();
  await database().prepare('INSERT INTO store_identity_links (store_user_id,clerk_organization_id,owner_clerk_user_id,created_at,updated_at) VALUES (?,?,?,?,?) ON CONFLICT(store_user_id) DO UPDATE SET clerk_organization_id=excluded.clerk_organization_id,owner_clerk_user_id=excluded.owner_clerk_user_id,updated_at=excluded.updated_at')
    .bind(input.storeUserId,input.organizationId,input.ownerClerkUserId,now,now).run();
}

export async function saveAccount(input: {userId:string; email:string; name:string; store:string}) {
  await ensureSchema();
  const now = new Date().toISOString();
  await database().prepare("INSERT INTO accounts (user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES (?,?,?,?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET email=excluded.email,owner_name=excluded.owner_name,store_name=excluded.store_name,updated_at=excluded.updated_at")
    .bind(input.userId,input.email,input.name,input.store,now,now,now).run();
}

export async function saveAccountContact(input:{userId:string;phoneCountry:string;phoneNumber:string;phoneE164:string}) {
  await ensureSchema();
  const now=new Date().toISOString();
  await database().prepare("INSERT INTO account_profiles (user_id,phone_country,phone_number,phone_e164,phone_verification_status,created_at,updated_at) VALUES (?,?,?,?,'pending_provider',?,?) ON CONFLICT(user_id) DO UPDATE SET phone_country=excluded.phone_country,phone_number=excluded.phone_number,phone_e164=excluded.phone_e164,phone_verification_status=CASE WHEN account_profiles.phone_e164=excluded.phone_e164 THEN account_profiles.phone_verification_status ELSE 'pending_provider' END,phone_verified_at=CASE WHEN account_profiles.phone_e164=excluded.phone_e164 THEN account_profiles.phone_verified_at ELSE NULL END,updated_at=excluded.updated_at")
    .bind(input.userId,input.phoneCountry,input.phoneNumber,input.phoneE164,now,now).run();
}

export async function getOrCreateSubscription(userId:string) {
  await ensureSchema();
  let subscription=await database().prepare('SELECT * FROM subscriptions WHERE user_id=?').bind(userId).first<SubscriptionRecord>();
  const now=new Date();
  if (!subscription) {
    const account=await getAccount(userId);
    if (!account) return null;
    const trialStart=new Date(account.trial_started_at);
    const validTrialStart=Number.isFinite(trialStart.getTime())?trialStart:now;
    const trialEndsAt=new Date(validTrialStart.getTime()+14*24*60*60*1000).toISOString();
    const status=new Date(trialEndsAt).getTime()>now.getTime()?'trialing':'free';
    const timestamp=now.toISOString();
    await database().prepare("INSERT INTO subscriptions (user_id,plan_id,status,billing_cycle,trial_ends_at,created_at,updated_at) VALUES (?,'free',?,'monthly',?,?,?)")
      .bind(userId,status,trialEndsAt,timestamp,timestamp).run();
    subscription=await database().prepare('SELECT * FROM subscriptions WHERE user_id=?').bind(userId).first<SubscriptionRecord>();
  } else if (['active','past_due'].includes(subscription.status)&&subscription.scheduled_subscription_id&&subscription.current_period_end&&new Date(subscription.current_period_end).getTime()<=now.getTime()) {
    // Terminó el período pagado y hay una bajada agendada y autorizada: rige el plan nuevo.
    await applyScheduledPlanChange(userId,now);
    subscription=await database().prepare('SELECT * FROM subscriptions WHERE user_id=?').bind(userId).first<SubscriptionRecord>();
  } else if (subscription.status==='active'&&subscription.current_period_end&&new Date(subscription.current_period_end).getTime()<=now.getTime()&&(subscription.cancel_at_period_end||providerLapsed(subscription))) {
    // Terminó el período pagado y no hay cobro vigente en el proveedor (baja, o un pago que nunca se
    // aprobó): pasa a Gratis. Un pago todavía pendiente se conserva para activarlo si se aprueba.
    const keep=subscription.provider_status==='pending'?subscription.provider_subscription_id:null;
    await database().prepare("UPDATE subscriptions SET plan_id='free',status='free',requested_plan_id=NULL,provider_subscription_id=?,updated_at=? WHERE user_id=?")
      .bind(keep,now.toISOString(),userId).run();
    subscription={...subscription,plan_id:'free',status:'free',requested_plan_id:null,provider_subscription_id:keep,updated_at:now.toISOString()};
  } else if (subscription.status==='trialing'&&new Date(subscription.trial_ends_at).getTime()<=now.getTime()) {
    await database().prepare("UPDATE subscriptions SET plan_id='free',status='free',updated_at=? WHERE user_id=?")
      .bind(now.toISOString(),userId).run();
    subscription={...subscription,plan_id:'free',status:'free',updated_at:now.toISOString()};
  }
  // Plan activado con un cobro de prueba de Shopify (tienda de desarrollo): no vale para una cuenta
  // que también vende por otra tienda, así no se usa gratis con ventas reales.
  if (subscription?.test_charge_sandbox&&['active','past_due'].includes(subscription.status)&&subscription.plan_id!=='free') {
    const other=await database().prepare(`SELECT 1 AS found FROM integrations WHERE user_id=? AND status='connected' AND provider IN (${SANDBOX_BLOCKING_CHANNELS.map(()=>'?').join(',')}) LIMIT 1`).bind(userId,...SANDBOX_BLOCKING_CHANNELS).first<{found:number}>();
    if (other) subscription={...subscription,plan_id:'free'};
  }
  return subscription;
}

// Tiendas con ventas reales: con alguna conectada, un plan de cobro de prueba de Shopify no vale.
export const SANDBOX_BLOCKING_CHANNELS=['tiendanube','mercadolibre'];

// Suscripción paga sin cobro vigente en el proveedor: dada de baja, rechazada o nunca aprobada.
function providerLapsed(subscription:Pick<SubscriptionRecord,'provider'|'provider_status'>) {
  return ['mercadopago','shopify'].includes(subscription.provider||'')&&!['authorized','paused'].includes(subscription.provider_status||'');
}

export async function getOrderUsageLast30Days(userId:string) {
  await ensureSchema();
  const since=new Date(Date.now()-30*24*60*60*1000).toISOString();
  const row=await database().prepare("SELECT COUNT(*) AS orders FROM orders WHERE user_id=? AND left(provider,8)<>'directa_' AND source_created_at>=? AND total>0 AND lower(status) NOT IN ('cancelled','canceled','voided') AND lower(payment_status) NOT IN ('refunded','voided')")
    .bind(userId,since).first<{orders:number}>();
  return Number(row?.orders||0);
}

export async function saveRequestedPlan(userId:string,planId:string,billingCycle:string,termsVersion:string) {
  const subscription=await getOrCreateSubscription(userId);
  if (!subscription) return null;
  const now=new Date().toISOString();
  // Es solo una preferencia: nunca activa un plan. Con un plan pago en curso no toca el ciclo ni la
  // baja pedida (si no, un plan dado de baja no vencería nunca).
  await database().prepare("UPDATE subscriptions SET requested_plan_id=?,billing_cycle=CASE WHEN status IN ('active','past_due') THEN billing_cycle ELSE ? END,terms_version=?,terms_accepted_at=?,cancel_at_period_end=CASE WHEN status IN ('active','past_due') THEN cancel_at_period_end ELSE FALSE END,canceled_at=CASE WHEN status IN ('active','past_due') THEN canceled_at ELSE NULL END,canceled_by=CASE WHEN status IN ('active','past_due') THEN canceled_by ELSE NULL END,updated_at=? WHERE user_id=?")
    .bind(planId,billingCycle,termsVersion,now,now,userId).run();
  return database().prepare('SELECT * FROM subscriptions WHERE user_id=?').bind(userId).first<SubscriptionRecord>();
}

export async function ensureTiendanubeAccount(userId:string, storeId:string) {
  await ensureSchema();
  const existing = await getAccount(userId);
  if (existing) return existing;
  const now = new Date().toISOString();
  await database().prepare("INSERT INTO accounts (user_id,email,owner_name,store_name,country,currency,trial_started_at,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)")
    .bind(userId,`pending+tiendanube-${storeId}@rentia.invalid`,'','Tienda Tiendanube','AR','ARS',now,now,now).run();
  return getAccount(userId);
}

export async function getSettings(userId:string) {
  await ensureSchema();
  const [settings,learned]=await Promise.all([database().prepare("SELECT primary_channel, shipping_cost_ars, shipping_mode, commission_percent, tax_percent, tiendanube_plan_name, pago_nube_plan_override, pago_nube_payout_days, onboarding_complete, tax_zero_confirmed_at, tax_history, tax_notice_snoozed_until FROM store_settings WHERE user_id = ?")
    .bind(userId).first<{primary_channel:string|null;shipping_cost_ars:number;shipping_mode:string;commission_percent:number;tax_percent:number;tiendanube_plan_name:string|null;pago_nube_plan_override:string|null;pago_nube_payout_days:number|null;onboarding_complete:number;tax_zero_confirmed_at:string|null;tax_history:string|null;tax_notice_snoozed_until:string|null}>(),getLearnedPagoNubeFees(userId)]);
  return settings?{...settings,pago_nube_learned:learned}:settings;
}

// Lo que Pago Nube cobró en las últimas 10 ventas de cada medio y plan de cuotas (de los últimos 6 meses).
export async function getLearnedPagoNubeFees(userId:string,now=Date.now()) {
  const rows=await database().prepare(`SELECT payment_type,payment_installments,SUM(source_commission_cost) AS cost,SUM(total) AS sales,COUNT(*) AS orders FROM (
    SELECT payment_type,payment_installments,source_commission_cost,total,ROW_NUMBER() OVER (PARTITION BY payment_type,payment_installments ORDER BY source_created_at DESC) AS position
    FROM orders WHERE user_id=? AND provider='tiendanube' AND payment_status='paid' AND status<>'cancelled' AND COALESCE(currency,'ARS')='ARS' AND total>0
      AND source_commission_cost>0 AND payment_method ~* 'pago[-_ ]?nube|nuvem[-_ ]?pago' AND source_created_at>=?) recent
    WHERE position<=10 GROUP BY payment_type,payment_installments`)
    .bind(userId,new Date(now-180*24*60*60*1000).toISOString()).all<{payment_type:string|null;payment_installments:number|null;cost:number;sales:number;orders:number}>();
  return learnedFees(rows.results);
}

export async function saveTiendanubePlan(userId:string,planName:string|null) {
  await ensureSchema();
  const now=new Date().toISOString();
  await database().prepare("INSERT INTO store_settings (user_id,tiendanube_plan_name,updated_at) VALUES (?,?,?) ON CONFLICT(user_id) DO UPDATE SET tiendanube_plan_name=excluded.tiendanube_plan_name,updated_at=excluded.updated_at")
    .bind(userId,planName,now).run();
}

export async function saveChannels(userId:string, channels:string[]) {
  await ensureSchema();
  const now = new Date().toISOString();
  await database().prepare("INSERT INTO store_settings (user_id,primary_channel,updated_at) VALUES (?,?,?) ON CONFLICT(user_id) DO UPDATE SET primary_channel=excluded.primary_channel,updated_at=excluded.updated_at")
    .bind(userId,channels.join(','),now).run();
}

// One statement, so costs and Pago Nube options are saved together or not at all.
export async function saveCostSettings(userId:string,input:{shipping:number;shippingMode:'actual'|'average_only';fees:number;taxes:number;pagoNubePayoutDays:number|null;pagoNubePlan:string|null}) {
  await ensureSchema();
  const now = new Date().toISOString();
  await database().prepare("INSERT INTO store_settings (user_id,shipping_cost_ars,shipping_mode,commission_percent,tax_percent,pago_nube_payout_days,pago_nube_plan_override,onboarding_complete,updated_at) VALUES (?,?,?,?,?,?,?,1,?) ON CONFLICT(user_id) DO UPDATE SET shipping_cost_ars=excluded.shipping_cost_ars,shipping_mode=excluded.shipping_mode,commission_percent=excluded.commission_percent,tax_percent=excluded.tax_percent,pago_nube_payout_days=excluded.pago_nube_payout_days,pago_nube_plan_override=excluded.pago_nube_plan_override,onboarding_complete=1,updated_at=excluded.updated_at")
    .bind(userId,input.shipping,input.shippingMode,input.fees,input.taxes,input.pagoNubePayoutDays,input.pagoNubePlan,now).run();
}

// Cuánto espera Rentia a que la persona acepte en la otra plataforma (elegir negocio, cuentas, código al celular).
export const OAUTH_STATE_SECONDS=30*60;
export async function createOAuthState(userId:string, provider:string, state:string) {
  await ensureSchema();
  const created = new Date();
  const expires = new Date(created.getTime()+OAUTH_STATE_SECONDS*1000);
  await database().prepare("DELETE FROM oauth_states WHERE expires_at < ?").bind(created.toISOString()).run();
  await database().prepare("INSERT INTO oauth_states (state,user_id,provider,expires_at,created_at) VALUES (?,?,?,?,?)").bind(state,userId,provider,expires.toISOString(),created.toISOString()).run();
}

// Se usa una sola vez y en un solo paso: dos vueltas al mismo tiempo no pueden usar el mismo estado.
// Con userId, solo lo consume la cuenta que lo creó.
export async function consumeOAuthState(state:string, provider:string, userId?:string) {
  await ensureSchema();
  const now = new Date().toISOString();
  const record = userId
    ? await database().prepare("DELETE FROM oauth_states WHERE state = ? AND provider = ? AND user_id = ? AND expires_at > ? RETURNING user_id").bind(state,provider,userId,now).first<{user_id:string}>()
    : await database().prepare("DELETE FROM oauth_states WHERE state = ? AND provider = ? AND expires_at > ? RETURNING user_id").bind(state,provider,now).first<{user_id:string}>();
  return record?.user_id||null;
}

export async function saveIntegration(input:{userId:string;provider:string;storeId:string;encryptedToken:string;iv:string;scopes:string}) {
  await ensureSchema();
  const now = new Date().toISOString();
  await database().prepare("INSERT INTO integrations (user_id,provider,external_store_id,encrypted_access_token,token_iv,scopes,connected_at,updated_at) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(user_id,provider,external_store_id) DO UPDATE SET encrypted_access_token=excluded.encrypted_access_token,token_iv=excluded.token_iv,scopes=excluded.scopes,status='connected',updated_at=excluded.updated_at")
    .bind(input.userId,input.provider,input.storeId,input.encryptedToken,input.iv,input.scopes,now,now).run();
}

// Marca que la cuenta llegó por Shopify. Queda para siempre: decide que pague por Shopify aunque la
// conexión se borre después (la Shopify App Store no permite cobrarle por otro medio).
export async function markShopifyOrigin(userId:string) {
  await database().prepare('UPDATE accounts SET shopify_origin_at=COALESCE(shopify_origin_at,?) WHERE user_id=?').bind(new Date().toISOString(),userId).run();
}
export async function hasShopifyOrigin(userId:string) {
  const row=await database().prepare('SELECT shopify_origin_at FROM accounts WHERE user_id=?').bind(userId).first<{shopify_origin_at:string|null}>();
  return Boolean(row?.shopify_origin_at);
}

// Última cuenta que tuvo conectada la tienda, aunque ahora esté desconectada (por ejemplo, después de
// desinstalar la app). Sirve para que al reinstalar vuelva a la misma cuenta.
export async function getPreviousIntegrationUser(provider:string, storeId:string) {
  await ensureSchema();
  return database().prepare('SELECT user_id FROM integrations WHERE provider = ? AND external_store_id = ? ORDER BY updated_at DESC LIMIT 1')
    .bind(provider,storeId).first<{user_id:string}>();
}

export async function getIntegrationUser(provider:string, storeId:string) {
  await ensureSchema();
  return database().prepare("SELECT user_id FROM integrations WHERE provider = ? AND external_store_id = ? AND status = 'connected' ORDER BY updated_at DESC LIMIT 1")
    .bind(provider,storeId).first<{user_id:string}>();
}

export async function getIntegrations(userId:string) {
  await ensureSchema();
  return database().prepare("SELECT provider, external_store_id, scopes, status, connected_at FROM integrations WHERE user_id = ? ORDER BY connected_at DESC")
    .bind(userId).all<{provider:string;external_store_id:string;scopes:string;status:string;connected_at:string}>();
}

// Cuándo se actualizó por última vez cada conexión (Calidad de datos).
export async function getSourceRows(userId:string) {
  await ensureSchema();
  return (await database().prepare('SELECT i.provider,i.status,s.last_completed_at,s.last_webhook_at FROM integrations i LEFT JOIN sync_status s ON s.user_id=i.user_id AND s.provider=i.provider WHERE i.user_id=? ORDER BY i.connected_at DESC')
    .bind(userId).all<{provider:string;status:string;last_completed_at:string|null;last_webhook_at:string|null}>()).results;
}

export async function getIntegrationCredentials(userId:string,provider:string) {
  await ensureSchema();
  return database().prepare("SELECT external_store_id, encrypted_access_token, token_iv, scopes, status FROM integrations WHERE user_id = ? AND provider = ? AND status = 'connected' ORDER BY updated_at DESC LIMIT 1")
    .bind(userId,provider).first<{external_store_id:string;encrypted_access_token:string;token_iv:string;scopes:string;status:string}>();
}

export async function registerWebhookEvent(input:{provider:string;eventKey:string;userId:string|null;storeId:string;eventType:string;resourceId:string|null;payloadJson:string}) {
  await ensureSchema();
  const now=new Date().toISOString();
  await database().prepare("INSERT INTO webhook_events (provider,event_key,user_id,external_store_id,event_type,resource_id,payload_json,status,received_at,updated_at) VALUES (?,?,?,?,?,?,?,'pending',?,?) ON CONFLICT DO NOTHING")
    .bind(input.provider,input.eventKey,input.userId,input.storeId,input.eventType,input.resourceId,input.payloadJson,now,now).run();
  if (input.userId) await database().prepare('UPDATE webhook_events SET user_id=COALESCE(user_id,?) WHERE event_key=?').bind(input.userId,input.eventKey).run();
  const event=await database().prepare('SELECT * FROM webhook_events WHERE event_key=?').bind(input.eventKey).first<WebhookEventRecord>();
  if (!event) throw new Error('No pudimos registrar el webhook');
  if (event.status==='processed') return {event,claimed:false,duplicate:true};
  const staleBefore=new Date(Date.now()-5*60*1000).toISOString();
  const claim=await database().prepare("UPDATE webhook_events SET status='processing',attempts=attempts+1,last_error=NULL,next_retry_at=NULL,updated_at=? WHERE id=? AND (status IN ('pending','failed') OR (status='processing' AND updated_at<?))")
    .bind(now,event.id,staleBefore).run();
  const claimed=Number(claim.meta.changes||0)>0;
  const current=claimed?await database().prepare('SELECT * FROM webhook_events WHERE id=?').bind(event.id).first<WebhookEventRecord>():event;
  return {event:current||event,claimed,duplicate:!claimed};
}

export async function getRetryableWebhookEvents(provider:string,userId:string,limit=20) {
  await ensureSchema();
  const now=new Date().toISOString();
  const staleBefore=new Date(Date.now()-5*60*1000).toISOString();
  return database().prepare("SELECT * FROM webhook_events WHERE provider=? AND user_id=? AND ((status='failed' AND (next_retry_at IS NULL OR next_retry_at<=?)) OR (status='processing' AND updated_at<?)) ORDER BY received_at LIMIT ?")
    .bind(provider,userId,now,staleBefore,limit).all<WebhookEventRecord>();
}

export async function claimWebhookEvent(eventId:number) {
  await ensureSchema();
  const now=new Date().toISOString();
  const staleBefore=new Date(Date.now()-5*60*1000).toISOString();
  const result=await database().prepare("UPDATE webhook_events SET status='processing',attempts=attempts+1,last_error=NULL,next_retry_at=NULL,updated_at=? WHERE id=? AND ((status='failed' AND (next_retry_at IS NULL OR next_retry_at<=?)) OR (status='processing' AND updated_at<?))")
    .bind(now,eventId,now,staleBefore).run();
  if (!Number(result.meta.changes||0)) return null;
  return database().prepare('SELECT * FROM webhook_events WHERE id=?').bind(eventId).first<WebhookEventRecord>();
}

export async function markWebhookEventProcessed(eventId:number,userId:string|null) {
  await ensureSchema();
  const now=new Date().toISOString();
  await database().prepare("UPDATE webhook_events SET user_id=COALESCE(user_id,?),status='processed',processed_at=?,last_error=NULL,next_retry_at=NULL,updated_at=? WHERE id=?")
    .bind(userId,now,now,eventId).run();
}

export async function markWebhookEventFailed(eventId:number,userId:string|null,message:string) {
  await ensureSchema();
  const event=await database().prepare('SELECT attempts FROM webhook_events WHERE id=?').bind(eventId).first<{attempts:number}>();
  const attempts=Math.max(1,Number(event?.attempts||1));
  const delayMs=Math.min(6*60*60*1000,Math.pow(2,Math.min(attempts-1,8))*60*1000);
  const now=new Date();
  await database().prepare("UPDATE webhook_events SET user_id=COALESCE(user_id,?),status='failed',last_error=?,next_retry_at=?,updated_at=? WHERE id=?")
    .bind(userId,message.slice(0,500),new Date(now.getTime()+delayMs).toISOString(),now.toISOString(),eventId).run();
}

export async function getSyncReliability(userId:string,provider:string) {
  await ensureSchema();
  const [events,lastRun]=await Promise.all([
    database().prepare("SELECT COUNT(*) AS total,SUM(CASE WHEN status='processed' THEN 1 ELSE 0 END) AS processed,SUM(CASE WHEN status='failed' THEN 1 ELSE 0 END) AS failed,SUM(CASE WHEN status IN ('pending','processing') THEN 1 ELSE 0 END) AS pending,MAX(received_at) AS last_received_at,MAX(processed_at) AS last_processed_at FROM webhook_events WHERE user_id=? AND provider=?").bind(userId,provider).first<Record<string,unknown>>(),
    database().prepare('SELECT trigger_source,status,summary_json,error,started_at,completed_at FROM reconciliation_runs WHERE user_id=? AND provider=? ORDER BY started_at DESC LIMIT 1').bind(userId,provider).first<Record<string,unknown>>(),
  ]);
  return {
    events:{total:Number(events?.total||0),processed:Number(events?.processed||0),failed:Number(events?.failed||0),pending:Number(events?.pending||0),lastReceivedAt:events?.last_received_at||null,lastProcessedAt:events?.last_processed_at||null},
    lastReconciliation:lastRun||null,
  };
}

export async function startReconciliationRun(userId:string,provider:string,triggerSource:string) {
  await ensureSchema();
  const run=await database().prepare("INSERT INTO reconciliation_runs (user_id,provider,trigger_source,status,started_at) VALUES (?,?,?,'running',?) RETURNING id")
    .bind(userId,provider,triggerSource,new Date().toISOString()).first<{id:number}>();
  return Number(run?.id);
}

export async function finishReconciliationRun(runId:number,status:'success'|'failed'|'pending',summary:unknown,error:string|null=null) {
  await ensureSchema();
  await database().prepare('UPDATE reconciliation_runs SET status=?,summary_json=?,error=?,completed_at=? WHERE id=?')
    .bind(status,JSON.stringify(summary),error?.slice(0,500)||null,new Date().toISOString(),runId).run();
}

// Tiendas (Tiendanube o Shopify) con la última actualización vieja, con error o con una importación a medias.
// Primero las que hace más que no se intentan: una que siempre falla no les saca el turno a las demás.
export async function getStoreUsersForReconciliation(provider:'tiendanube'|'shopify',staleBefore:string,limit=25) {
  await ensureSchema();
  const rows=await database().prepare("SELECT i.user_id FROM integrations i LEFT JOIN sync_status s ON s.user_id=i.user_id AND s.provider=i.provider LEFT JOIN sync_jobs j ON j.user_id=i.user_id AND j.provider=i.provider WHERE i.provider=? AND i.status='connected' AND (s.last_completed_at IS NULL OR s.last_completed_at<? OR s.status='error' OR s.webhook_status='error' OR (j.state_json::jsonb->>'done') IN ('false','0')) GROUP BY i.user_id ORDER BY MIN(COALESCE(s.last_started_at,s.last_completed_at,'')) LIMIT ?")
    .bind(provider,staleBefore,limit).all<{user_id:string}>();
  return rows.results.map(row=>row.user_id);
}

export async function claimImportJob(userId:string,provider:string,initialState:string,leaseMs=10*60*1000) {
  const now=Date.now(),token=crypto.randomUUID();
  const duration=Math.max(30_000,Math.min(10*60*1000,leaseMs));
  await database().prepare('INSERT INTO sync_jobs (user_id,provider,state_json,updated_at) VALUES (?,?,?,?) ON CONFLICT DO NOTHING').bind(userId,provider,initialState,new Date(now).toISOString()).run();
  const row=await database().prepare('UPDATE sync_jobs SET lease_token=?,lease_expires_at=? WHERE user_id=? AND provider=? AND (lease_token IS NULL OR lease_expires_at<?) RETURNING state_json').bind(token,now+duration,userId,provider,now).first<{state_json:string}>();
  return row?{token,stateJson:row.state_json}:null;
}

export async function checkpointImportJob(userId:string,provider:string,token:string,state:string,release=false,leaseMs=10*60*1000) {
  const now=Date.now();
  const duration=Math.max(30_000,Math.min(10*60*1000,leaseMs));
  const result=await database().prepare('UPDATE sync_jobs SET state_json=?,updated_at=?,lease_expires_at=?,lease_token=? WHERE user_id=? AND provider=? AND lease_token=?').bind(state,new Date(now).toISOString(),release?0:now+duration,release?null:token,userId,provider,token).run();
  if(!Number(result.meta.changes))throw new Error('Otro proceso retomó esta importación. El lote se volverá a verificar sin duplicar órdenes.');
}

export async function releaseImportJob(userId:string,provider:string,token:string) {
  await database().prepare('UPDATE sync_jobs SET lease_token=NULL,lease_expires_at=0 WHERE user_id=? AND provider=? AND lease_token=?').bind(userId,provider,token).run();
}

export async function markSyncPending(userId:string,provider:string,orders:number,products:number) {
  await database().prepare("UPDATE sync_status SET status='pending',orders_synced=?,products_synced=?,last_error=NULL WHERE user_id=? AND provider=?").bind(orders,products,userId,provider).run();
}

export async function getSyncStatus(userId:string,provider:string) {
  await ensureSchema();
  return database().prepare('SELECT status,last_started_at,last_completed_at,last_error,orders_synced,products_synced,details_version,webhook_status,last_webhook_at,webhooks_registered_at,webhook_error FROM sync_status WHERE user_id=? AND provider=?')
    .bind(userId,provider).first<{status:string;last_started_at:string|null;last_completed_at:string|null;last_error:string|null;orders_synced:number;products_synced:number;details_version:number;webhook_status:string;last_webhook_at:string|null;webhooks_registered_at:string|null;webhook_error:string|null}>();
}

export async function markSyncStarted(userId:string,provider:string) {
  await ensureSchema();
  const now=new Date().toISOString();
  await database().prepare("INSERT INTO sync_status (user_id,provider,status,last_started_at) VALUES (?,?,'running',?) ON CONFLICT(user_id,provider) DO UPDATE SET status='running',last_started_at=excluded.last_started_at,last_error=NULL")
    .bind(userId,provider,now).run();
}

export async function markSyncCompleted(userId:string,provider:string,orders:number,products:number,detailsVersion=1,completedAt?:string) {
  await ensureSchema();
  const now=new Date().toISOString();
  await database().prepare("INSERT INTO sync_status (user_id,provider,status,last_started_at,last_completed_at,orders_synced,products_synced,details_version) VALUES (?,?,'success',?,?,?,?,?) ON CONFLICT(user_id,provider) DO UPDATE SET status='success',last_completed_at=excluded.last_completed_at,last_error=NULL,orders_synced=excluded.orders_synced,products_synced=excluded.products_synced,details_version=excluded.details_version")
    .bind(userId,provider,now,completedAt||now,orders,products,detailsVersion).run();
}

export async function markSyncFailed(userId:string,provider:string,message:string) {
  await ensureSchema();
  await database().prepare("INSERT INTO sync_status (user_id,provider,status,last_started_at,last_error) VALUES (?,?,'error',?,?) ON CONFLICT(user_id,provider) DO UPDATE SET status='error',last_error=excluded.last_error")
    .bind(userId,provider,new Date().toISOString(),message.slice(0,500)).run();
}

export async function markWebhooksRegistered(userId:string,provider:string) {
  await ensureSchema();
  const now=new Date().toISOString();
  await database().prepare("INSERT INTO sync_status (user_id,provider,status,webhook_status,webhooks_registered_at) VALUES (?,?,'idle','active',?) ON CONFLICT(user_id,provider) DO UPDATE SET webhook_status='active',webhooks_registered_at=excluded.webhooks_registered_at,webhook_error=NULL")
    .bind(userId,provider,now).run();
}

export async function markWebhookProcessed(userId:string,provider:string) {
  await ensureSchema();
  const now=new Date().toISOString();
  await database().prepare("INSERT INTO sync_status (user_id,provider,status,last_completed_at,webhook_status,last_webhook_at) VALUES (?,?,'success',?,'active',?) ON CONFLICT(user_id,provider) DO UPDATE SET status='success',last_completed_at=excluded.last_completed_at,last_webhook_at=excluded.last_webhook_at,webhook_status='active',last_error=NULL,webhook_error=NULL")
    .bind(userId,provider,now,now).run();
}

export async function markWebhookFailed(userId:string,provider:string,message:string) {
  await ensureSchema();
  await database().prepare("INSERT INTO sync_status (user_id,provider,status,webhook_status,webhook_error) VALUES (?,?,'idle','error',?) ON CONFLICT(user_id,provider) DO UPDATE SET webhook_status='error',webhook_error=excluded.webhook_error")
    .bind(userId,provider,message.slice(0,500)).run();
}

export async function getVariantStoreCosts(userId:string,provider:string) {
  await ensureSchema();
  const rows=await database().prepare("SELECT external_variant_id,cost FROM product_variants WHERE user_id=? AND provider=?")
    .bind(userId,provider).all<{external_variant_id:string;cost:number}>();
  return new Map(rows.results.map(row=>[row.external_variant_id,Number(row.cost||0)]));
}

export async function archiveProduct(userId:string,provider:string,externalProductId:string) {
  await ensureSchema();
  const now=new Date().toISOString();
  await database().batch([
    database().prepare("UPDATE products SET published=0,source_updated_at=?,synced_at=? WHERE user_id=? AND provider=? AND external_product_id=?").bind(now,now,userId,provider,externalProductId),
    database().prepare("UPDATE product_variants SET stock=0,synced_at=? WHERE user_id=? AND provider=? AND external_product_id=?").bind(now,userId,provider,externalProductId),
  ]);
}

export async function disconnectIntegrationByStore(provider:string,storeId:string) {
  await ensureSchema();
  const integration=await getIntegrationUser(provider,storeId);
  const now=new Date().toISOString();
  await database().prepare("UPDATE integrations SET status='disconnected',updated_at=? WHERE provider=? AND external_store_id=?")
    .bind(now,provider,storeId).run();
  if (integration) await database().prepare("UPDATE sync_status SET webhook_status='disconnected',webhook_error=NULL WHERE user_id=? AND provider=?")
    .bind(integration.user_id,provider).run();
  return integration;
}

// Desconexión pedida desde el panel: deja de usar el permiso y borra el token guardado. Lo ya importado queda.
export async function disconnectIntegration(userId:string,provider:string) {
  await ensureSchema();
  const now=new Date().toISOString();
  const result=await database().prepare("UPDATE integrations SET status='disconnected',encrypted_access_token='',token_iv='',updated_at=? WHERE user_id=? AND provider=? AND status IN ('connected','authorized','reauthorization_required')")
    .bind(now,userId,provider).run();
  await database().prepare("UPDATE sync_status SET webhook_status='disconnected',webhook_error=NULL WHERE user_id=? AND provider=?")
    .bind(userId,provider).run();
  return Number(result.meta.changes||0)>0;
}

export async function upsertProducts(userId:string,provider:string,products:SyncedProduct[]) {
  await ensureSchema();
  const now=new Date().toISOString();
  const statements:Statement[]=[];
  for (const product of products) {
    statements.push(database().prepare("INSERT INTO products (user_id,provider,external_product_id,name,image_url,published,source_created_at,source_updated_at,synced_at,categories) VALUES (?,?,?,?,?,?,?,?,?,?) ON CONFLICT(user_id,provider,external_product_id) DO UPDATE SET categories=COALESCE(excluded.categories,products.categories),name=excluded.name,image_url=excluded.image_url,published=excluded.published,source_updated_at=excluded.source_updated_at,synced_at=excluded.synced_at")
      .bind(userId,provider,product.externalId,product.name,product.imageUrl,product.published?1:0,product.createdAt,product.updatedAt,now,product.categories?JSON.stringify(product.categories):null));
    for (const variant of product.variants) statements.push(database().prepare("INSERT INTO product_variants (user_id,provider,external_product_id,external_variant_id,sku,price,cost,stock,stock_management,synced_at,stock_places) VALUES (?,?,?,?,?,?,?,?,?,?,?::jsonb) ON CONFLICT(user_id,provider,external_variant_id) DO UPDATE SET stock_places=CASE WHEN excluded.stock_places IS NOT NULL OR product_variants.stock IS DISTINCT FROM excluded.stock THEN excluded.stock_places ELSE product_variants.stock_places END,external_product_id=excluded.external_product_id,sku=excluded.sku,price=excluded.price,cost=CASE WHEN excluded.cost>0 THEN excluded.cost ELSE product_variants.cost END,stock=excluded.stock,stock_management=excluded.stock_management,synced_at=excluded.synced_at")
      .bind(userId,provider,product.externalId,variant.externalId,variant.sku,variant.price,variant.cost,variant.stock,variant.stockManagement?1:0,now,variant.places?.length?JSON.stringify(variant.places):null));
  }
  await runInChunks(statements);
}

export async function upsertOrders(userId:string,provider:string,orders:SyncedOrder[]) {
  await ensureSchema();
  const allowed=await allowedOrderIds(userId,provider,orders.map(order=>({externalId:order.externalId,createdAt:order.createdAt})));
  orders=orders.filter(order=>allowed.has(order.externalId));
  const now=new Date().toISOString();
  const groups:Statement[][]=[];
  for (const order of orders) {
    const statements:Statement[]=[];
    statements.push(database().prepare("INSERT INTO orders (user_id,provider,external_order_id,order_number,currency,status,payment_status,payment_method,payment_type,payment_installments,shipping_status,source_shipping_cost,total,subtotal,discount,source_created_at,source_updated_at,synced_at,customer_key,ship_province,ship_city,shipping_method,storefront,landing_utm,contact_keys,paid_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(user_id,provider,external_order_id) DO UPDATE SET paid_at=COALESCE(excluded.paid_at,orders.paid_at),shipped_at=CASE WHEN orders.shipped_at IS NULL AND excluded.shipping_status IN ('shipped','fulfilled') AND orders.shipping_status IS DISTINCT FROM excluded.shipping_status THEN excluded.synced_at ELSE orders.shipped_at END,customer_key=COALESCE(excluded.customer_key,orders.customer_key),landing_utm=COALESCE(excluded.landing_utm,orders.landing_utm),contact_keys=COALESCE(excluded.contact_keys,orders.contact_keys),ship_province=COALESCE(excluded.ship_province,orders.ship_province),ship_city=COALESCE(excluded.ship_city,orders.ship_city),shipping_method=COALESCE(excluded.shipping_method,orders.shipping_method),storefront=COALESCE(excluded.storefront,orders.storefront),order_number=excluded.order_number,currency=excluded.currency,status=excluded.status,payment_status=excluded.payment_status,payment_method=excluded.payment_method,payment_type=COALESCE(excluded.payment_type,orders.payment_type),payment_installments=COALESCE(excluded.payment_installments,orders.payment_installments),shipping_status=excluded.shipping_status,source_shipping_cost=excluded.source_shipping_cost,source_commission_cost=CASE WHEN orders.source_updated_at IS DISTINCT FROM excluded.source_updated_at THEN NULL ELSE orders.source_commission_cost END,source_commission_checked_at=CASE WHEN orders.source_updated_at IS DISTINCT FROM excluded.source_updated_at THEN NULL ELSE orders.source_commission_checked_at END,total=excluded.total,subtotal=excluded.subtotal,discount=excluded.discount,source_updated_at=excluded.source_updated_at,synced_at=excluded.synced_at")
      .bind(userId,provider,order.externalId,order.number,order.currency,order.status,order.paymentStatus,order.paymentMethod,order.paymentType,order.paymentInstallments,order.shippingStatus,order.shippingCost,order.total,order.subtotal,order.discount,order.createdAt,order.updatedAt,now,order.customerKey??null,order.province??null,order.city??null,order.shippingMethod??null,order.storefront??null,order.landingUtm??null,order.contactKeys??null,order.paidAt??null));
    statements.push(database().prepare("DELETE FROM order_items WHERE user_id=? AND provider=? AND external_order_id=?").bind(userId,provider,order.externalId));
    // Nine lines use 99 parameters per statement, which keeps each insert small.
    for(let index=0;index<order.items.length;index+=9) {
      const items=order.items.slice(index,index+9);
      statements.push(database().prepare(`INSERT INTO order_items (user_id,provider,external_order_id,external_line_id,external_product_id,external_variant_id,name,sku,quantity,unit_price,unit_cost) VALUES ${items.map(()=>'(?,?,?,?,?,?,?,?,?,?,?)').join(',')}`)
        .bind(...items.flatMap(item=>[userId,provider,order.externalId,item.externalLineId,item.productId,item.variantId,item.name,item.sku,item.quantity,item.unitPrice,item.unitCost])));
    }
    groups.push(statements);
  }
  for(const batch of atomicBatches(groups))await database().batch(batch);
}

// Ventas pagas sin la comisión real que ya toca consultar: no se miraron en esta pasada y pasó la espera
// desde la última vez (lib/commission-retries.ts).
const COMMISSION_DUE="AND (source_commission_checked_at IS NULL OR source_commission_checked_at<?) AND (source_commission_next_at IS NULL OR source_commission_next_at<=?)";
const COMMISSION_WAITING="FROM orders WHERE user_id=? AND provider=? AND payment_status='paid' AND status!='cancelled' AND source_commission_cost IS NULL AND NOT source_commission_final";
export async function getOrdersAwaitingSourceCommission(userId:string,provider:string,limit=20,checkedBefore=new Date().toISOString()) {
  await ensureSchema();
  const rows=await database().prepare(`SELECT external_order_id,currency ${COMMISSION_WAITING} ${COMMISSION_DUE} ORDER BY source_commission_checked_at ASC NULLS FIRST,source_created_at DESC LIMIT ?`)
    .bind(userId,provider,checkedBefore,checkedBefore,limit).all<{external_order_id:string;currency:string}>();
  return rows.results;
}

export async function countOrdersAwaitingSourceCommission(userId:string,provider:string,checkedBefore?:string) {
  await ensureSchema();
  const statement=database().prepare(`SELECT COUNT(*) AS total ${COMMISSION_WAITING} ${checkedBefore?COMMISSION_DUE:''}`);
  const row=await (checkedBefore?statement.bind(userId,provider,checkedBefore,checkedBefore):statement.bind(userId,provider)).first<{total:number}>();
  return Number(row?.total||0);
}

export async function resetSourceCommissionChecks(userId:string,provider:string) {
  await ensureSchema();
  await database().prepare("UPDATE orders SET source_commission_checked_at=NULL WHERE user_id=? AND provider=? AND payment_status='paid' AND status!='cancelled'")
    .bind(userId,provider).run();
}

export async function getOrderForCommissionLookup(userId:string,provider:string,externalOrderId:string) {
  await ensureSchema();
  return database().prepare("SELECT external_order_id,currency,payment_status,status FROM orders WHERE user_id=? AND provider=? AND external_order_id=?")
    .bind(userId,provider,externalOrderId).first<{external_order_id:string;currency:string;payment_status:string;status:string}>();
}

export async function saveSourceCommission(userId:string,provider:string,externalOrderId:string,cost:number|null) {
  await ensureSchema();
  await database().prepare("UPDATE orders SET source_commission_cost=?,source_commission_checked_at=?,source_commission_attempts=source_commission_attempts+1,source_commission_final=TRUE WHERE user_id=? AND provider=? AND external_order_id=?")
    .bind(cost,new Date().toISOString(),userId,provider,externalOrderId).run();
}

// Una consulta que no trajo el cargo (todavía no figura o hubo un error temporal). La orden se vuelve a
// consultar más adelante, cada vez más espaciado (lib/commission-retries.ts); al terminar las consultas, o
// si el pago ya es viejo, queda cerrada y no se vuelve a pedir a la API. "Viejo" cuenta desde que Rentia vio
// el pago en vivo (aviso de Tiendanube) y, si no lo vio, desde que se creó la orden: una venta pagada días
// después de crearse tiene sus reintentos completos, y el historial importado se consulta una sola vez.
export async function recordSourceCommissionMiss(userId:string,provider:string,externalOrderId:string,options:{livePayment?:boolean;now?:number}={}) {
  await ensureSchema();
  const now=options.now??Date.now(),at=new Date(now).toISOString();
  const row=await database().prepare('SELECT source_commission_attempts AS attempts,payment_method,source_commission_paid_seen_at AS paid_seen,source_created_at AS created FROM orders WHERE user_id=? AND provider=? AND external_order_id=? AND source_commission_cost IS NULL')
    .bind(userId,provider,externalOrderId).first<{attempts:number;payment_method:string|null;paid_seen:string|null;created:string|null}>();
  if(!row)return;
  const paidSeen=row.paid_seen||(options.livePayment?at:null),attempts=Number(row.attempts)+1;
  const next=nextCommissionCheck({attempts,paymentMethod:row.payment_method,since:paidSeen||row.created,now});
  await database().prepare(`UPDATE orders SET source_commission_checked_at=?,source_commission_attempts=?,source_commission_paid_seen_at=?,source_commission_next_at=?,source_commission_final=${next===null?'TRUE':'FALSE'} WHERE user_id=? AND provider=? AND external_order_id=? AND source_commission_cost IS NULL`)
    .bind(at,attempts,paidSeen,next,userId,provider,externalOrderId).run();
}

// Reserva la consulta de la comisión de una orden (avisos de Tiendanube que llegan juntos):
// solo la toma quien la reserva, y no se repite si se consultó hace menos de minIntervalMs o todavía no toca.
export async function claimSourceCommissionCheck(userId:string,provider:string,externalOrderId:string,minIntervalMs:number,now=Date.now()) {
  await ensureSchema();
  const result=await database().prepare("UPDATE orders SET source_commission_checked_at=? WHERE user_id=? AND provider=? AND external_order_id=? AND payment_status='paid' AND status!='cancelled' AND source_commission_cost IS NULL AND NOT source_commission_final AND (source_commission_checked_at IS NULL OR source_commission_checked_at<?) AND (source_commission_next_at IS NULL OR source_commission_next_at<=?)")
    .bind(new Date(now).toISOString(),userId,provider,externalOrderId,new Date(now-minIntervalMs).toISOString(),new Date(now).toISOString()).run();
  return Number(result.meta.changes||0)>0;
}

// Medio de pago y cuotas que Rentia ya conoce de cada orden, para no volver a pedírselos a la API.
export async function getKnownPaymentDetails(userId:string,provider:string,externalOrderIds:string[]) {
  const known=new Map<string,{paymentType:string;installments:number}>();
  if(!externalOrderIds.length)return known;
  await ensureSchema();
  const rows=await database().prepare(`SELECT external_order_id,payment_type,payment_installments FROM orders WHERE user_id=? AND provider=? AND payment_type IS NOT NULL AND payment_installments IS NOT NULL AND external_order_id IN (${externalOrderIds.map(()=>'?').join(',')})`)
    .bind(userId,provider,...externalOrderIds).all<{external_order_id:string;payment_type:string;payment_installments:number}>();
  for(const row of rows.results)known.set(row.external_order_id,{paymentType:row.payment_type,installments:Number(row.payment_installments)});
  return known;
}

export async function saveManualCommission(userId:string,provider:string,externalOrderId:string,cost:number|null) {
  await ensureSchema();
  const result=await database().prepare("UPDATE orders SET manual_commission_cost=? WHERE user_id=? AND provider=? AND external_order_id=? AND lower(payment_status)='paid' AND lower(status)!='cancelled' AND total>=?")
    .bind(cost,userId,provider,externalOrderId,cost??0).run();
  return Number(result.meta.changes||0)>0;
}

export function analyticsWindow(days:number,offsetDays=0,range?:AnalyticsDateRange) {
  if (range) {
    const since=argentinaDayStart(range.start);
    const untilValue=new Date(argentinaDayStart(range.end));
    untilValue.setUTCDate(untilValue.getUTCDate()+1);
    const until=untilValue.toISOString();
    return {since,until,sinceDate:range.start,untilDate:until.slice(0,10),periodEnd:until};
  }
  // Días calendario de Argentina: hoy y los `days - 1` anteriores (la publicidad, que se guarda por
  // día, y las ventas, que tienen hora, cubren exactamente los mismos días). Con offset, el período
  // anterior del mismo largo, completo.
  const DAY=24*60*60*1000,day=(value:number)=>new Date(value).toISOString().slice(0,10);
  const today=Date.parse(`${argentinaDay(new Date().toISOString())}T00:00:00Z`);
  const last=today-offsetDays*DAY,first=last-(Math.max(1,days)-1)*DAY;
  const since=argentinaDayStart(day(first));
  const until=offsetDays?argentinaDayStart(day(last+DAY)):new Date().toISOString();
  // periodEnd: fin del último día completo del período (para repartir gastos fijos por días enteros).
  return {since,until,sinceDate:day(first),untilDate:offsetDays?day(last+DAY):'9999-12-31',periodEnd:argentinaDayStart(day(last+DAY))};
}

export async function getDashboardData(userId:string,days:number,offsetDays=0,range?:AnalyticsDateRange) {
  await ensureSchema();
  const {since,until,sinceDate,untilDate}=analyticsWindow(days,offsetDays,range);
  const [products,sync,reliability,settings,costRules,externalRevenue,exchangeRate,paidTotals,methods]=await Promise.all([
    database().prepare("SELECT p.external_product_id,p.name,p.image_url,p.published,COUNT(pv.id) AS variants,COALESCE(SUM(CASE WHEN pv.stock IS NULL THEN 0 ELSE pv.stock END),0) AS stock,COALESCE(MIN(CASE WHEN COALESCE(pv.manual_cost,pv.cost)>0 THEN COALESCE(pv.manual_cost,pv.cost) END),0) AS min_cost,COALESCE(MIN(pv.price),0) AS min_price FROM products p LEFT JOIN product_variants pv ON pv.user_id=p.user_id AND pv.provider=p.provider AND pv.external_product_id=p.external_product_id WHERE p.user_id=? GROUP BY p.id ORDER BY p.name").bind(userId).all<Record<string,unknown>>(),
    database().prepare("SELECT status,last_started_at,last_completed_at,last_error,orders_synced,products_synced,webhook_status,last_webhook_at,webhooks_registered_at,webhook_error FROM sync_status WHERE user_id=? AND provider='tiendanube'").bind(userId).first<Record<string,unknown>>(),
    getSyncReliability(userId,'tiendanube'),
    getSettings(userId),
    getCostRules(userId),
    database().prepare("SELECT revenue_date,order_count,revenue,currency,store_id,product_cost FROM external_revenue WHERE user_id=? AND revenue_date>=? AND revenue_date<? ORDER BY revenue_date").bind(userId,sinceDate,untilDate).all<Record<string,unknown>>(),
    getExchangeRateSettings(userId),
    database().prepare(PAID_TOTAL_SQL).bind(userId,since,until).first<{orders:number;revenue:number}>(),
    database().prepare("SELECT DISTINCT payment_method FROM orders WHERE user_id=? AND source_created_at>=? AND source_created_at<? AND payment_method IS NOT NULL ORDER BY payment_method").bind(userId,since,until).all<{payment_method:string}>(),
  ]);
  return {orders:iterateAnalyticsOrders(userId,days,offsetDays,range),products:products.results,sync:sync?{...sync,reliability}:sync,settings,costRules:costRules.results,externalRevenue:externalRevenue.results,exchangeRate,paidTotals:{orders:Number(paidTotals?.orders||0),revenue:Number(paidTotals?.revenue||0)},paymentMethods:methods.results.map(row=>row.payment_method)};
}

// detail: 'list' suma por dónde llegó cada venta; 'export', además qué se vendió (para el Excel).
export async function* iterateAnalyticsOrders(userId:string,days:number,offsetDays=0,range?:AnalyticsDateRange,query='',detail:'none'|'list'|'export'='none') {
  const {since,until}=analyticsWindow(days,offsetDays,range),search=orderSearch(query);
  const sql=(detail==='export'?orderExportSql:detail==='list'?orderListSql:orderBatchSql)(search.sql);
  let cursorDate='',cursorId=0;
  for (;;) {
    const batch=await database().prepare(sql).bind(userId,since,until,...search.binds,cursorDate,cursorDate,cursorId,5000).all<AnalyticsOrder>();
    if (!batch.results.length) return;
    for (const row of batch.results) yield row;
    const last=batch.results[batch.results.length-1];
    cursorDate=String(last.source_created_at);cursorId=Number(last.cursor_id);
    if (batch.results.length<5000) return;
  }
}

export const ORDERS_PAGE=100;
// Los productos de cada orden de una página.
async function withItems(userId:string,rows:AnalyticsOrder[]) {
  // At most 75 ids per statement keeps each query small.
  const itemsByOrder=new Map<string,Record<string,unknown>[]>();
  const byProvider=new Map<string,string[]>();
  for (const row of rows) byProvider.set(row.provider,[...(byProvider.get(row.provider)||[]),row.external_order_id]);
  for (const [provider,ids] of byProvider) for (let index=0;index<ids.length;index+=75) {
    const part=ids.slice(index,index+75);
    const items=await database().prepare(`SELECT oi.external_order_id,oi.external_line_id,oi.external_product_id,oi.external_variant_id,oi.name,oi.sku,oi.quantity,oi.unit_price,${ITEM_UNIT_COST_SQL} AS unit_cost,${ITEM_COST_SOURCE_SQL} AS cost_source FROM order_items oi ${ITEM_COST_JOINS} WHERE oi.user_id=? AND oi.provider=? AND oi.external_order_id IN (${part.map(()=>'?').join(',')}) ORDER BY oi.id`).bind(userId,provider,...part).all<Record<string,unknown>>();
    for (const item of items.results) {const key=`${provider}:${item.external_order_id}`;const list=itemsByOrder.get(key)||[];list.push(item);itemsByOrder.set(key,list);}
  }
  return rows.map(row=>({...row,items:itemsByOrder.get(`${row.provider}:${row.external_order_id}`)||[]}));
}

// Cuántas órdenes hay por canal y estado en el período (con la búsqueda aplicada).
export async function getOrderStates(userId:string,days:number,range?:AnalyticsDateRange,query=''):Promise<StateRow[]> {
  const {since,until}=analyticsWindow(days,0,range),search=orderSearch(query);
  const rows=await database().prepare(orderStatesSql(search.sql)).bind(userId,since,until,...search.binds).all<StateRow>();
  return rows.results.map(row=>({...row,total:Number(row.total||0)}));
}

export async function getOrdersPage(userId:string,days:number,range:AnalyticsDateRange|undefined,page=1,query='',known?:number) {
  const {since,until}=analyticsWindow(days,0,range),search=orderSearch(query);
  const total=known??(await getOrderStates(userId,days,range,query)).reduce((sum,row)=>sum+row.total,0),pages=Math.max(1,Math.ceil(total/ORDERS_PAGE));
  const current=Math.min(pages,Math.max(1,Math.floor(page)));
  const rows=await database().prepare(orderPageSql(search.sql)).bind(userId,since,until,...search.binds,ORDERS_PAGE,(current-1)*ORDERS_PAGE).all<AnalyticsOrder>();
  return {orders:await withItems(userId,rows.results),pagination:{total,page:current,pages,pageSize:ORDERS_PAGE}};
}

// Las órdenes con esos números internos, en el mismo orden en que se pidieron.
export async function getOrdersByIds(userId:string,ids:number[]) {
  if(!ids.length)return [];
  const rows=await database().prepare(orderIdsSql(ids.length)).bind(userId,...ids).all<AnalyticsOrder>();
  const byId=new Map(rows.results.map(row=>[Number(row.cursor_id),row]));
  return withItems(userId,ids.flatMap(id=>byId.get(id)||[]));
}

// Ventas cobradas que traen por dónde llegaron (o son de Mercado Libre), agrupadas por link de entrada.
export async function getOrderArrivals(userId:string,days:number,range?:AnalyticsDateRange) {
  const {since,until}=analyticsWindow(days,0,range);
  const rows=await database().prepare(ORDER_ARRIVALS_SQL).bind(userId,since,until).all<{provider:string;storefront:string|null;landing_utm:string|null;total:number}>();
  return rows.results.map(row=>({...row,total:Number(row.total||0)}));
}

// La misma búsqueda en todo el historial visible, para decir en qué fechas está lo que se busca.
export async function findOrdersElsewhere(userId:string,query:string,historyFrom:string|null) {
  const search=orderSearch(query);
  if(!search.binds.length)return null;
  const row=await database().prepare(orderElsewhereSql(search.sql)).bind(userId,historyFrom?argentinaDayStart(historyFrom):'',...search.binds).first<{total:number;first:string|null;last:string|null}>();
  return Number(row?.total||0)&&row?.first&&row.last?{total:Number(row.total),first:row.first,last:row.last}:null;
}

export async function saveOrderItemCost(userId:string,provider:string,orderId:string,lineId:string,cost:number|null) {
  if(cost===null) {
    const result=await database().prepare('DELETE FROM order_item_cost_overrides WHERE user_id=? AND provider=? AND external_order_id=? AND external_line_id=?').bind(userId,provider,orderId,lineId).run();
    return Number(result.meta.changes)>0;
  }
  const result=await database().prepare('INSERT INTO order_item_cost_overrides (user_id,provider,external_order_id,external_line_id,unit_cost,updated_at) SELECT user_id,provider,external_order_id,external_line_id,?,? FROM order_items WHERE user_id=? AND provider=? AND external_order_id=? AND external_line_id=? ON CONFLICT(user_id,provider,external_order_id,external_line_id) DO UPDATE SET unit_cost=excluded.unit_cost,updated_at=excluded.updated_at').bind(cost,new Date().toISOString(),userId,provider,orderId,lineId).run();
  return Number(result.meta.changes)>0;
}

export async function getPaidOrderTotals(userId:string,days:number,range?:AnalyticsDateRange) {
  const {since,until}=analyticsWindow(days,0,range);
  const row=await database().prepare(PAID_TOTAL_SQL).bind(userId,since,until).first<{orders:number;revenue:number}>();
  return {orders:Number(row?.orders||0),revenue:Number(row?.revenue||0)};
}

export async function getExternalRevenue(userId:string,from:string,to:string,storeId:number|null=null) {
  await ensureSchema();
  return database().prepare("SELECT revenue_date,order_count,revenue,currency,product_cost,updated_at FROM external_revenue WHERE user_id=? AND COALESCE(store_id,0)=? AND revenue_date>=? AND revenue_date<=? ORDER BY revenue_date")
    .bind(userId,storeId||0,from,to).all<Record<string,unknown>>();
}

export async function saveExternalRevenueMonth(userId:string,month:string,entries:ExternalRevenueEntry[],storeId:number|null=null) {
  await ensureSchema();
  const now=new Date().toISOString();
  const statements:Statement[]=[database().prepare("DELETE FROM external_revenue WHERE user_id=? AND COALESCE(store_id,0)=? AND revenue_date LIKE ?").bind(userId,storeId||0,`${month}-%`)];
  for (const entry of entries) {
    if (entry.orderCount===0&&entry.revenue===0) continue;
    statements.push(database().prepare("INSERT INTO external_revenue (user_id,store_id,revenue_date,order_count,revenue,product_cost,currency,updated_at) VALUES (?,?,?,?,?,?,?,?)")
      .bind(userId,storeId,entry.revenueDate,entry.orderCount,entry.revenue,entry.productCost??null,entry.currency,now));
  }
  // Un mes completo en una sola transacción: el panel nunca ve el mes vacío a mitad del guardado.
  await database().batch(statements);
}

export async function getExchangeRateSettings(userId:string) {
  await ensureSchema();
  return database().prepare("SELECT rate_type,base_rate,adjustment_percent,updated_at FROM exchange_rate_settings WHERE user_id=?")
    .bind(userId).first<ExchangeRateSettings>();
}

export async function saveExchangeRateSettings(userId:string,input:{rateType:string;baseRate:number;adjustmentPercent:number}) {
  await ensureSchema();
  const now=new Date().toISOString();
  await database().prepare("INSERT INTO exchange_rate_settings (user_id,rate_type,base_rate,adjustment_percent,updated_at) VALUES (?,?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET rate_type=excluded.rate_type,base_rate=excluded.base_rate,adjustment_percent=excluded.adjustment_percent,updated_at=excluded.updated_at")
    .bind(userId,input.rateType,input.baseRate,input.adjustmentPercent,now).run();
}

export async function getDashboardPreferences(userId:string) {
  await ensureSchema();
  return database().prepare("SELECT layout_json,updated_at FROM dashboard_preferences WHERE user_id=?")
    .bind(userId).first<{layout_json:string;updated_at:string}>();
}

export async function saveDashboardPreferences(userId:string,layoutJson:string) {
  await ensureSchema();
  const now=new Date().toISOString();
  await database().prepare("INSERT INTO dashboard_preferences (user_id,layout_json,updated_at) VALUES (?,?,?) ON CONFLICT(user_id) DO UPDATE SET layout_json=excluded.layout_json,updated_at=excluded.updated_at")
    .bind(userId,layoutJson,now).run();
  return now;
}

export async function upsertMetaAdAccounts(userId:string,accounts:MetaAdAccountInput[]) {
  await ensureSchema();
  const now=new Date().toISOString();
  const selected=await database().prepare("SELECT external_account_id FROM meta_ad_accounts WHERE user_id=? AND selected=1 LIMIT 1").bind(userId).first<{external_account_id:string}>();
  const defaultId=selected?.external_account_id||accounts[0]?.externalId||null;
  const statements=accounts.map(account=>database().prepare("INSERT INTO meta_ad_accounts (user_id,external_account_id,name,currency,timezone_name,account_status,selected,synced_at) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(user_id,external_account_id) DO UPDATE SET name=excluded.name,currency=excluded.currency,timezone_name=excluded.timezone_name,account_status=excluded.account_status,synced_at=excluded.synced_at")
    .bind(userId,account.externalId,account.name,account.currency,account.timezoneName,account.accountStatus,account.externalId===defaultId?1:0,now));
  await runInChunks(statements);
  if (defaultId) await selectMetaAdAccount(userId,defaultId);
}

export async function getMetaAdAccounts(userId:string) {
  await ensureSchema();
  return database().prepare("SELECT external_account_id,name,currency,timezone_name,account_status,selected,synced_at FROM meta_ad_accounts WHERE user_id=? ORDER BY selected DESC,name")
    .bind(userId).all<Record<string,unknown>>();
}

export async function getSelectedMetaAdAccount(userId:string) {
  await ensureSchema();
  return database().prepare("SELECT external_account_id,name,currency,timezone_name,account_status,selected,synced_at FROM meta_ad_accounts WHERE user_id=? AND selected=1 LIMIT 1")
    .bind(userId).first<{external_account_id:string;name:string;currency:string;timezone_name:string|null;account_status:number;selected:number;synced_at:string}>();
}

export async function selectMetaAdAccount(userId:string,externalAccountId:string) {
  await ensureSchema();
  const exists=await database().prepare("SELECT external_account_id FROM meta_ad_accounts WHERE user_id=? AND external_account_id=?").bind(userId,externalAccountId).first();
  if (!exists) return false;
  await database().batch([
    database().prepare("UPDATE meta_ad_accounts SET selected=0 WHERE user_id=?").bind(userId),
    database().prepare("UPDATE meta_ad_accounts SET selected=1 WHERE user_id=? AND external_account_id=?").bind(userId,externalAccountId),
  ]);
  return true;
}

// Dos sincronizaciones a la vez (dos pestañas, o el celular y la computadora): cada una borra solo lo que
// quedó de antes de que ella empezara (synced_at<now) y nunca atrasa la marca de una fila que ya guardó otra
// más nueva. Sin esto, una borraba días de gasto recién guardados por la otra. Vale también para TikTok y Google.
export async function replaceMetaCampaignsAndInsights(userId:string,accountId:string,campaigns:MetaCampaignInput[],insights:MetaInsightInput[],fromDate:string,now=new Date().toISOString()) {
  await ensureSchema();
  // Se actualiza en el lugar y recién al final se borran los días que Meta ya no informa:
  // si el panel lee a mitad de la sincronización, nunca ve la inversión a medio cargar.
  const statements:Statement[]=[];
  for (const campaign of campaigns) statements.push(database().prepare("INSERT INTO meta_campaigns (user_id,external_account_id,external_campaign_id,name,status,effective_status,daily_budget,lifetime_budget,objective,bid_strategy,start_time,stop_time,adset_daily_budget,adset_lifetime_budget,active_adsets,synced_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(user_id,external_campaign_id) DO UPDATE SET external_account_id=excluded.external_account_id,name=excluded.name,status=excluded.status,effective_status=excluded.effective_status,daily_budget=excluded.daily_budget,lifetime_budget=excluded.lifetime_budget,objective=excluded.objective,bid_strategy=excluded.bid_strategy,start_time=excluded.start_time,stop_time=excluded.stop_time,adset_daily_budget=excluded.adset_daily_budget,adset_lifetime_budget=excluded.adset_lifetime_budget,active_adsets=excluded.active_adsets,synced_at=excluded.synced_at")
    .bind(userId,accountId,campaign.externalId,campaign.name,campaign.status,campaign.effectiveStatus,campaign.dailyBudget,campaign.lifetimeBudget,campaign.objective??null,campaign.bidStrategy??null,campaign.startTime??null,campaign.stopTime??null,campaign.adsetDailyBudget??0,campaign.adsetLifetimeBudget??0,campaign.activeAdsets??0,now));
  for (const insight of insights) statements.push(database().prepare("INSERT INTO meta_insights_daily (user_id,external_account_id,external_campaign_id,insight_date,spend,impressions,clicks,purchases,purchase_value,synced_at) VALUES (?,?,?,?,?,?,?,?,?,?) ON CONFLICT(user_id,external_account_id,external_campaign_id,insight_date) DO UPDATE SET spend=excluded.spend,impressions=excluded.impressions,clicks=excluded.clicks,purchases=excluded.purchases,purchase_value=excluded.purchase_value,synced_at=GREATEST(meta_insights_daily.synced_at,excluded.synced_at)")
    .bind(userId,accountId,insight.campaignId,insight.date,insight.spend,insight.impressions,insight.clicks,insight.purchases,insight.purchaseValue,now));
  await runInChunks(statements);
  await database().prepare("DELETE FROM meta_insights_daily WHERE user_id=? AND external_account_id=? AND insight_date>=? AND synced_at<?").bind(userId,accountId,fromDate,now).run();
}

export async function getMetaAnalyticsData(userId:string,days:number,offsetDays=0,range?:AnalyticsDateRange) {
  await ensureSchema();
  const window=analyticsWindow(days,offsetDays,range);
  const since=window.sinceDate;
  const until=window.untilDate;
  const recentFrom=new Date(Date.now()-40*86400000).toISOString().slice(0,10);
  const [accounts,selected,summary,campaigns,daily,sync,recent]=await Promise.all([
    getMetaAdAccounts(userId),
    getSelectedMetaAdAccount(userId),
    database().prepare("SELECT COALESCE(SUM(i.spend),0) AS spend,COALESCE(SUM(i.impressions),0) AS impressions,COALESCE(SUM(i.clicks),0) AS clicks,COALESCE(SUM(i.purchases),0) AS purchases,COALESCE(SUM(i.purchase_value),0) AS purchase_value FROM meta_insights_daily i JOIN meta_ad_accounts a ON a.user_id=i.user_id AND a.external_account_id=i.external_account_id AND a.selected=1 WHERE i.user_id=? AND i.insight_date>=? AND i.insight_date<?").bind(userId,since,until).first<Record<string,unknown>>(),
    database().prepare("SELECT c.external_campaign_id,c.name,c.status,c.effective_status,c.daily_budget,c.lifetime_budget,c.objective,c.bid_strategy,c.start_time,c.stop_time,c.adset_daily_budget,c.adset_lifetime_budget,c.active_adsets,COALESCE(SUM(i.spend),0) AS spend,COALESCE(SUM(i.impressions),0) AS impressions,COALESCE(SUM(i.clicks),0) AS clicks,COALESCE(SUM(i.purchases),0) AS purchases,COALESCE(SUM(i.purchase_value),0) AS purchase_value FROM meta_campaigns c JOIN meta_ad_accounts a ON a.user_id=c.user_id AND a.external_account_id=c.external_account_id AND a.selected=1 LEFT JOIN meta_insights_daily i ON i.user_id=c.user_id AND i.external_account_id=c.external_account_id AND i.external_campaign_id=c.external_campaign_id AND i.insight_date>=? AND i.insight_date<? WHERE c.user_id=? GROUP BY c.id ORDER BY spend DESC,c.name LIMIT 500").bind(since,until,userId).all<Record<string,unknown>>(),
    database().prepare("SELECT i.insight_date AS date,COALESCE(SUM(i.spend),0) AS spend,COALESCE(SUM(i.impressions),0) AS impressions,COALESCE(SUM(i.clicks),0) AS clicks,COALESCE(SUM(i.purchases),0) AS purchases,COALESCE(SUM(i.purchase_value),0) AS purchase_value FROM meta_insights_daily i JOIN meta_ad_accounts a ON a.user_id=i.user_id AND a.external_account_id=i.external_account_id AND a.selected=1 WHERE i.user_id=? AND i.insight_date>=? AND i.insight_date<? GROUP BY i.insight_date ORDER BY i.insight_date").bind(userId,since,until).all<Record<string,unknown>>(),
    getSyncStatus(userId,'meta'),
    // Gasto por campaña y día de las últimas semanas, aparte del período elegido: alimenta hoy, ayer, el mes y las rachas.
    database().prepare('SELECT i.external_campaign_id AS campaign,i.insight_date AS date,i.spend FROM meta_insights_daily i JOIN meta_ad_accounts a ON a.user_id=i.user_id AND a.external_account_id=i.external_account_id AND a.selected=1 WHERE i.user_id=? AND i.insight_date>=? ORDER BY i.insight_date').bind(userId,recentFrom).all<{campaign:string;date:string;spend:number}>(),
  ]);
  return {accounts:accounts.results,selected,summary:summary||{spend:0,impressions:0,clicks:0,purchases:0,purchase_value:0},campaigns:campaigns.results,daily:daily.results,sync,recent:recent.results.map(row=>({campaign:String(row.campaign),date:String(row.date),spend:Number(row.spend||0)}))};
}

// TikTok Ads: mismo modelo que Meta. Se guardan las cuentas que autorizó la tienda, se mide una
// (la elegida) y el gasto diario queda por campaña. Desconectar no borra lo importado.
const TIKTOK_ACCOUNT_FIELDS='external_account_id,name,currency,timezone_name,account_status,selected,history_synced_at,synced_at';

export async function upsertTiktokAdAccounts(userId:string,accounts:TiktokAdAccountInput[]) {
  await ensureSchema();
  const now=new Date().toISOString();
  const selected=await database().prepare("SELECT external_account_id FROM tiktok_ad_accounts WHERE user_id=? AND selected=1 LIMIT 1").bind(userId).first<{external_account_id:string}>();
  const defaultId=selected?.external_account_id||accounts[0]?.externalId||null;
  // Si TikTok no informó la moneda esta vez, se conserva la que ya sabíamos.
  const statements=accounts.map(account=>database().prepare("INSERT INTO tiktok_ad_accounts (user_id,external_account_id,name,currency,timezone_name,account_status,selected,synced_at) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(user_id,external_account_id) DO UPDATE SET name=excluded.name,currency=CASE WHEN excluded.currency<>'' THEN excluded.currency ELSE tiktok_ad_accounts.currency END,timezone_name=COALESCE(excluded.timezone_name,tiktok_ad_accounts.timezone_name),account_status=COALESCE(excluded.account_status,tiktok_ad_accounts.account_status),synced_at=excluded.synced_at")
    .bind(userId,account.externalId,account.name,account.currency,account.timezoneName,account.accountStatus,account.externalId===defaultId?1:0,now));
  await runInChunks(statements);
  if (defaultId) await selectTiktokAdAccount(userId,defaultId);
}

export async function getTiktokAdAccounts(userId:string) {
  await ensureSchema();
  return database().prepare(`SELECT ${TIKTOK_ACCOUNT_FIELDS} FROM tiktok_ad_accounts WHERE user_id=? ORDER BY selected DESC,name`)
    .bind(userId).all<TiktokAdAccount>();
}

export async function getSelectedTiktokAdAccount(userId:string) {
  await ensureSchema();
  return database().prepare(`SELECT ${TIKTOK_ACCOUNT_FIELDS} FROM tiktok_ad_accounts WHERE user_id=? AND selected=1 LIMIT 1`)
    .bind(userId).first<TiktokAdAccount>();
}

export async function selectTiktokAdAccount(userId:string,externalAccountId:string) {
  await ensureSchema();
  const exists=await database().prepare("SELECT external_account_id FROM tiktok_ad_accounts WHERE user_id=? AND external_account_id=?").bind(userId,externalAccountId).first();
  if (!exists) return false;
  await database().batch([
    database().prepare("UPDATE tiktok_ad_accounts SET selected=0 WHERE user_id=?").bind(userId),
    database().prepare("UPDATE tiktok_ad_accounts SET selected=1 WHERE user_id=? AND external_account_id=?").bind(userId,externalAccountId),
  ]);
  return true;
}

// La moneda que informa el reporte, para cuentas en las que TikTok no la dio al listarlas.
export async function setTiktokAccountCurrency(userId:string,externalAccountId:string,currency:string) {
  await ensureSchema();
  await database().prepare("UPDATE tiktok_ad_accounts SET currency=? WHERE user_id=? AND external_account_id=? AND currency=''").bind(currency,userId,externalAccountId).run();
}

// Igual que Meta: se actualiza en el lugar y recién al final se borran los días del tramo consultado
// que TikTok ya no informa, así el panel nunca ve la inversión a medio cargar.
export async function replaceTiktokInsights(userId:string,accountId:string,insights:TiktokInsightInput[],fromDate:string,fullHistory:boolean,now=new Date().toISOString()) {
  await ensureSchema();
  const statements:Statement[]=insights.map(insight=>database().prepare("INSERT INTO tiktok_insights_daily (user_id,external_account_id,external_campaign_id,campaign_name,insight_date,spend,impressions,clicks,purchases,purchase_value,synced_at) VALUES (?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(user_id,external_account_id,external_campaign_id,insight_date) DO UPDATE SET campaign_name=excluded.campaign_name,spend=excluded.spend,impressions=excluded.impressions,clicks=excluded.clicks,purchases=excluded.purchases,purchase_value=excluded.purchase_value,synced_at=GREATEST(tiktok_insights_daily.synced_at,excluded.synced_at)")
    .bind(userId,accountId,insight.campaignId,insight.campaignName,insight.date,insight.spend,insight.impressions,insight.clicks,insight.purchases,insight.purchaseValue,now));
  await runInChunks(statements);
  await database().prepare("DELETE FROM tiktok_insights_daily WHERE user_id=? AND external_account_id=? AND insight_date>=? AND synced_at<?").bind(userId,accountId,fromDate,now).run();
  if (fullHistory) await database().prepare("UPDATE tiktok_ad_accounts SET history_synced_at=? WHERE user_id=? AND external_account_id=?").bind(now,userId,accountId).run();
}

export async function getTiktokAdsData(userId:string,days:number,offsetDays=0,range?:AnalyticsDateRange) {
  await ensureSchema();
  const window=analyticsWindow(days,offsetDays,range);
  const since=window.sinceDate,until=window.untilDate;
  const join="JOIN tiktok_ad_accounts a ON a.user_id=i.user_id AND a.external_account_id=i.external_account_id AND a.selected=1";
  const [accounts,selected,summary,campaigns,daily,sync]=await Promise.all([
    getTiktokAdAccounts(userId),
    getSelectedTiktokAdAccount(userId),
    database().prepare(`SELECT COALESCE(SUM(i.spend),0) AS spend,COALESCE(SUM(i.impressions),0) AS impressions,COALESCE(SUM(i.clicks),0) AS clicks,COALESCE(SUM(i.purchases),0) AS purchases,COALESCE(SUM(i.purchase_value),0) AS purchase_value FROM tiktok_insights_daily i ${join} WHERE i.user_id=? AND i.insight_date>=? AND i.insight_date<?`).bind(userId,since,until).first<Record<string,unknown>>(),
    database().prepare(`SELECT i.external_campaign_id,MAX(i.campaign_name) AS name,COALESCE(SUM(i.spend),0) AS spend,COALESCE(SUM(i.impressions),0) AS impressions,COALESCE(SUM(i.clicks),0) AS clicks,COALESCE(SUM(i.purchases),0) AS purchases,COALESCE(SUM(i.purchase_value),0) AS purchase_value FROM tiktok_insights_daily i ${join} WHERE i.user_id=? AND i.insight_date>=? AND i.insight_date<? GROUP BY i.external_campaign_id ORDER BY spend DESC,name LIMIT 500`).bind(userId,since,until).all<Record<string,unknown>>(),
    database().prepare(`SELECT i.insight_date AS date,COALESCE(SUM(i.spend),0) AS spend,COALESCE(SUM(i.purchase_value),0) AS purchase_value FROM tiktok_insights_daily i ${join} WHERE i.user_id=? AND i.insight_date>=? AND i.insight_date<? GROUP BY i.insight_date ORDER BY i.insight_date`).bind(userId,since,until).all<Record<string,unknown>>(),
    getSyncStatus(userId,'tiktok'),
  ]);
  const totals=summary||{};
  return {
    accounts:accounts.results,selected:selected||null,sync,
    summary:{spend:Number(totals.spend||0),impressions:Number(totals.impressions||0),clicks:Number(totals.clicks||0),purchases:Number(totals.purchases||0),purchaseValue:Number(totals.purchase_value||0)},
    campaigns:campaigns.results.map(row=>({external_campaign_id:String(row.external_campaign_id),name:String(row.name||'Campaña sin nombre'),spend:Number(row.spend||0),impressions:Number(row.impressions||0),clicks:Number(row.clicks||0),purchases:Number(row.purchases||0),purchase_value:Number(row.purchase_value||0)})),
    daily:daily.results.map(row=>({date:String(row.date),spend:Number(row.spend||0),purchaseValue:Number(row.purchase_value||0)})),
  };
}

// Google Ads: mismo modelo que Meta y TikTok. Se guardan las cuentas que se pueden medir (con la
// cuenta de administrador por la que se llega, si hace falta), se mide una y el gasto diario queda
// por campaña. Desconectar no borra lo importado.
const GOOGLE_ADS_ACCOUNT_FIELDS='external_account_id,name,currency,timezone_name,account_status,login_customer_id,selected,history_synced_at,synced_at';

export async function upsertGoogleAdsAccounts(userId:string,accounts:GoogleAdsAccountInput[]) {
  await ensureSchema();
  const now=new Date().toISOString();
  const selected=await database().prepare("SELECT external_account_id FROM google_ads_accounts WHERE user_id=? AND selected=1 LIMIT 1").bind(userId).first<{external_account_id:string}>();
  const defaultId=selected?.external_account_id||accounts[0]?.externalId||null;
  const statements=accounts.map(account=>database().prepare("INSERT INTO google_ads_accounts (user_id,external_account_id,name,currency,timezone_name,account_status,login_customer_id,selected,synced_at) VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT(user_id,external_account_id) DO UPDATE SET name=excluded.name,currency=CASE WHEN excluded.currency<>'' THEN excluded.currency ELSE google_ads_accounts.currency END,timezone_name=COALESCE(excluded.timezone_name,google_ads_accounts.timezone_name),account_status=COALESCE(excluded.account_status,google_ads_accounts.account_status),login_customer_id=excluded.login_customer_id,synced_at=excluded.synced_at")
    .bind(userId,account.externalId,account.name,account.currency,account.timezoneName,account.accountStatus,account.loginCustomerId,account.externalId===defaultId?1:0,now));
  await runInChunks(statements);
  if (defaultId) await selectGoogleAdsAccount(userId,defaultId);
}

export async function getGoogleAdsAccounts(userId:string) {
  await ensureSchema();
  return database().prepare(`SELECT ${GOOGLE_ADS_ACCOUNT_FIELDS} FROM google_ads_accounts WHERE user_id=? ORDER BY selected DESC,name`)
    .bind(userId).all<GoogleAdsAccount>();
}

export async function getSelectedGoogleAdsAccount(userId:string) {
  await ensureSchema();
  return database().prepare(`SELECT ${GOOGLE_ADS_ACCOUNT_FIELDS} FROM google_ads_accounts WHERE user_id=? AND selected=1 LIMIT 1`)
    .bind(userId).first<GoogleAdsAccount>();
}

export async function selectGoogleAdsAccount(userId:string,externalAccountId:string) {
  await ensureSchema();
  const exists=await database().prepare("SELECT external_account_id FROM google_ads_accounts WHERE user_id=? AND external_account_id=?").bind(userId,externalAccountId).first();
  if (!exists) return false;
  await database().batch([
    database().prepare("UPDATE google_ads_accounts SET selected=0 WHERE user_id=?").bind(userId),
    database().prepare("UPDATE google_ads_accounts SET selected=1 WHERE user_id=? AND external_account_id=?").bind(userId,externalAccountId),
  ]);
  return true;
}

// Igual que TikTok: se actualiza en el lugar y recién al final se borran los días del tramo consultado
// que Google ya no informa, así el panel nunca ve la inversión a medio cargar.
export async function replaceGoogleAdsInsights(userId:string,accountId:string,insights:GoogleAdsInsightInput[],fromDate:string,fullHistory:boolean,now=new Date().toISOString()) {
  await ensureSchema();
  const statements:Statement[]=insights.map(insight=>database().prepare("INSERT INTO google_ads_insights_daily (user_id,external_account_id,external_campaign_id,campaign_name,campaign_status,insight_date,spend,impressions,clicks,conversions,conversions_value,synced_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(user_id,external_account_id,external_campaign_id,insight_date) DO UPDATE SET campaign_name=excluded.campaign_name,campaign_status=excluded.campaign_status,spend=excluded.spend,impressions=excluded.impressions,clicks=excluded.clicks,conversions=excluded.conversions,conversions_value=excluded.conversions_value,synced_at=GREATEST(google_ads_insights_daily.synced_at,excluded.synced_at)")
    .bind(userId,accountId,insight.campaignId,insight.campaignName,insight.campaignStatus,insight.date,insight.spend,insight.impressions,insight.clicks,insight.conversions,insight.conversionsValue,now));
  await runInChunks(statements);
  await database().prepare("DELETE FROM google_ads_insights_daily WHERE user_id=? AND external_account_id=? AND insight_date>=? AND synced_at<?").bind(userId,accountId,fromDate,now).run();
  if (fullHistory) await database().prepare("UPDATE google_ads_accounts SET history_synced_at=? WHERE user_id=? AND external_account_id=?").bind(now,userId,accountId).run();
}

export async function getGoogleAdsData(userId:string,days:number,offsetDays=0,range?:AnalyticsDateRange) {
  await ensureSchema();
  const window=analyticsWindow(days,offsetDays,range);
  const since=window.sinceDate,until=window.untilDate;
  const join="JOIN google_ads_accounts a ON a.user_id=i.user_id AND a.external_account_id=i.external_account_id AND a.selected=1";
  const [accounts,selected,summary,campaigns,daily,sync]=await Promise.all([
    getGoogleAdsAccounts(userId),
    getSelectedGoogleAdsAccount(userId),
    database().prepare(`SELECT COALESCE(SUM(i.spend),0) AS spend,COALESCE(SUM(i.impressions),0) AS impressions,COALESCE(SUM(i.clicks),0) AS clicks,COALESCE(SUM(i.conversions),0) AS conversions,COALESCE(SUM(i.conversions_value),0) AS conversions_value FROM google_ads_insights_daily i ${join} WHERE i.user_id=? AND i.insight_date>=? AND i.insight_date<?`).bind(userId,since,until).first<Record<string,unknown>>(),
    // El estado de la campaña es el del día más reciente que informó Google.
    database().prepare(`SELECT i.external_campaign_id,MAX(i.campaign_name) AS name,(array_agg(i.campaign_status ORDER BY i.insight_date DESC))[1] AS status,COALESCE(SUM(i.spend),0) AS spend,COALESCE(SUM(i.impressions),0) AS impressions,COALESCE(SUM(i.clicks),0) AS clicks,COALESCE(SUM(i.conversions),0) AS conversions,COALESCE(SUM(i.conversions_value),0) AS conversions_value FROM google_ads_insights_daily i ${join} WHERE i.user_id=? AND i.insight_date>=? AND i.insight_date<? GROUP BY i.external_campaign_id ORDER BY spend DESC,name LIMIT 500`).bind(userId,since,until).all<Record<string,unknown>>(),
    database().prepare(`SELECT i.insight_date AS date,COALESCE(SUM(i.spend),0) AS spend,COALESCE(SUM(i.conversions_value),0) AS conversions_value FROM google_ads_insights_daily i ${join} WHERE i.user_id=? AND i.insight_date>=? AND i.insight_date<? GROUP BY i.insight_date ORDER BY i.insight_date`).bind(userId,since,until).all<Record<string,unknown>>(),
    getSyncStatus(userId,'google_ads'),
  ]);
  const totals=summary||{};
  return {
    accounts:accounts.results,selected:selected||null,sync,
    summary:{spend:Number(totals.spend||0),impressions:Number(totals.impressions||0),clicks:Number(totals.clicks||0),conversions:Number(totals.conversions||0),conversionsValue:Number(totals.conversions_value||0)},
    campaigns:campaigns.results.map(row=>({external_campaign_id:String(row.external_campaign_id),name:String(row.name||'Campaña sin nombre'),status:row.status===null||row.status===undefined?null:String(row.status),spend:Number(row.spend||0),impressions:Number(row.impressions||0),clicks:Number(row.clicks||0),conversions:Number(row.conversions||0),conversions_value:Number(row.conversions_value||0)})),
    daily:daily.results.map(row=>({date:String(row.date),spend:Number(row.spend||0),conversionsValue:Number(row.conversions_value||0)})),
  };
}

export type ProductCostUpdate = {variantId:number;manualCost:number|null};

export async function getProductCostRows(userId:string) {
  await ensureSchema();
  return database().prepare(`SELECT p.id AS product_id,p.rentia_archived,pv.id AS variant_id,pv.provider,pv.external_variant_id,pv.sku,pv.price,pv.cost AS store_cost,pv.manual_cost,pv.manual_cost_updated_at,COALESCE(pv.manual_cost,NULLIF(pv.cost,0),sk.manual_cost,NULLIF(sk.cost,0),0) AS effective_cost,pv.stock,p.name AS product_name,p.image_url,CASE WHEN pv.manual_cost IS NOT NULL THEN 'manual' WHEN pv.cost>0 THEN 'tiendanube' WHEN sk.manual_cost IS NOT NULL OR sk.cost>0 THEN 'mismo_sku' ELSE 'sin_costo' END AS cost_source FROM product_variants pv JOIN products p ON p.user_id=pv.user_id AND p.provider=pv.provider AND p.external_product_id=pv.external_product_id LEFT JOIN LATERAL (${SKU_COST_LOOKUP('pv.provider',"NULLIF(pv.sku,'')",'pv.user_id')}) sk ON TRUE WHERE pv.user_id=? ORDER BY p.name,pv.id`)
    .bind(userId).all<Record<string,unknown>>();
}

// One statement per 1,000 variants (array parameters), all in one transaction.
export async function saveManualProductCosts(userId:string,updates:ProductCostUpdate[]) {
  await ensureSchema();
  const now=new Date().toISOString();
  const statements:Statement[]=[];
  for (let index=0;index<updates.length;index+=1000) {
    const chunk=updates.slice(index,index+1000);
    statements.push(database().prepare("UPDATE product_variants AS pv SET manual_cost=u.cost,manual_cost_updated_at=CASE WHEN u.cost IS NULL THEN NULL ELSE ? END FROM unnest(?::bigint[],?::double precision[]) AS u(id,cost) WHERE pv.id=u.id AND pv.user_id=?")
      .bind(now,chunk.map(update=>update.variantId),chunk.map(update=>update.manualCost),userId));
  }
  await database().batch(statements);
}

export async function setProductArchived(userId:string,productId:number,archived:boolean) {
  await ensureSchema();
  const result=await database().prepare('UPDATE products SET rentia_archived=? WHERE id=? AND user_id=? RETURNING id').bind(archived?1:0,productId,userId).first<{id:number}>();
  return Boolean(result);
}

export async function getProductAnalyticsData(userId:string,days:number,range?:AnalyticsDateRange,offset=0) {
  await ensureSchema();
  const {since,until}=analyticsWindow(days,offset,range);
  const [catalog,totals,settings,costRules]=await Promise.all([
    database().prepare(`SELECT p.id AS product_id,p.rentia_archived,pv.id AS variant_id,pv.provider,pv.external_product_id,pv.external_variant_id,pv.sku,pv.price,COALESCE(pv.manual_cost,NULLIF(pv.cost,0),sk.manual_cost,NULLIF(sk.cost,0),0) AS effective_cost,pv.stock,pv.stock_places,p.name AS product_name,p.image_url,p.categories,CASE WHEN pv.manual_cost IS NOT NULL THEN 'manual' WHEN pv.cost>0 THEN 'tiendanube' WHEN sk.manual_cost IS NOT NULL OR sk.cost>0 THEN 'mismo_sku' ELSE 'sin_costo' END AS cost_source FROM product_variants pv JOIN products p ON p.user_id=pv.user_id AND p.provider=pv.provider AND p.external_product_id=pv.external_product_id LEFT JOIN LATERAL (${SKU_COST_LOOKUP('pv.provider',"NULLIF(pv.sku,'')",'pv.user_id')}) sk ON TRUE WHERE pv.user_id=? ORDER BY p.name,pv.id`).bind(userId).all<Record<string,unknown>>(),
    database().prepare(PAID_TOTAL_SQL).bind(userId,since,until).first<{orders:number;revenue:number}>(),
    getSettings(userId),
    getCostRules(userId),
  ]);
  return {catalog:catalog.results,sales:iterateProductSales(userId,since,until),totalRevenue:Number(totals?.revenue||0),settings,costRules:costRules.results};
}

async function* iterateProductSales(userId:string,since:string,until:string) {
  let orderCursor=0,lineCursor=0;
  for (;;) {
    const batch=await database().prepare(PRODUCT_SALES_BATCH_SQL).bind(userId,since,until,orderCursor,orderCursor,lineCursor,5000).all<Record<string,unknown>>();
    if (!batch.results.length) return;
    for (const row of batch.results) yield row;
    const last=batch.results[batch.results.length-1];orderCursor=Number(last.order_cursor);lineCursor=Number(last.line_cursor);
    if (batch.results.length<5000) return;
  }
}

export type CostRuleInput={category:'commission'|'additional';name:string;matchValue:string|null;calculation:'hybrid'|'fixed_monthly'|'percentage_revenue';amount:number;percentage:number;startsAt:string|null;endsAt:string|null;dueDay?:number|null};

export async function getCostRules(userId:string) {
  await ensureSchema();
  return database().prepare("SELECT id,category,name,match_value,calculation,amount,percentage,starts_at,ends_at,enabled,due_day,created_at,updated_at FROM cost_rules WHERE user_id=? ORDER BY category,name,id")
    .bind(userId).all<Record<string,unknown>>();
}

export async function createCostRule(userId:string,input:CostRuleInput) {
  await ensureSchema();
  const now=new Date().toISOString();
  await database().prepare("INSERT INTO cost_rules (user_id,category,name,match_value,calculation,amount,percentage,starts_at,ends_at,enabled,due_day,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,1,?,?,?)")
    .bind(userId,input.category,input.name,input.matchValue,input.calculation,input.amount,input.percentage,input.startsAt,input.endsAt,input.dueDay??null,now,now).run();
}

export async function deleteCostRule(userId:string,id:number) {
  await ensureSchema();
  await database().prepare("DELETE FROM cost_rules WHERE user_id=? AND id=?").bind(userId,id).run();
}

export async function createAppSession(userId:string, tokenHash:string, expiresAt:string) {
  await ensureSchema();
  const now = new Date().toISOString();
  await database().prepare("DELETE FROM app_sessions WHERE expires_at < ?").bind(now).run();
  await database().prepare("INSERT INTO app_sessions (token_hash,user_id,expires_at,created_at) VALUES (?,?,?,?)")
    .bind(tokenHash,userId,expiresAt,now).run();
}

export async function getSessionUser(tokenHash:string) {
  await ensureSchema();
  return database().prepare("SELECT user_id FROM app_sessions WHERE token_hash = ? AND expires_at > ?")
    .bind(tokenHash,new Date().toISOString()).first<{user_id:string}>();
}

export async function deleteAppSession(tokenHash:string) {
  await ensureSchema();
  await database().prepare("DELETE FROM app_sessions WHERE token_hash = ?").bind(tokenHash).run();
}

// Límite mensual de órdenes por plan. Devuelve las órdenes que se pueden guardar y
// anota las que se omiten para recuperarlas cuando la tienda pase a un plan mayor.
export async function allowedOrderIds(userId:string,provider:string,orders:Array<{externalId:string;createdAt:string|null}>) {
  const all=new Set(orders.map(order=>order.externalId));
  if(!orders.length||!billingEnforced())return all;
  const limit=monthlyOrderLimit(await getOrCreateSubscription(userId));
  if(limit===null)return all;
  const existing=await database().prepare('SELECT external_order_id FROM orders WHERE user_id=? AND provider=? AND external_order_id = ANY(?::text[])')
    .bind(userId,provider,[...all]).all<{external_order_id:string}>();
  const allowed=new Set(existing.results.map(row=>row.external_order_id));
  const fresh=orders.filter(order=>!allowed.has(order.externalId)).sort((a,b)=>String(a.createdAt||'').localeCompare(String(b.createdAt||'')));
  const byMonth=new Map<string,typeof fresh>();
  for(const order of fresh){const key=monthKey(order.createdAt);byMonth.set(key,[...(byMonth.get(key)||[]),order]);}
  const now=new Date().toISOString();
  for(const [month,list] of byMonth) {
    const row=await database().prepare(`SELECT COUNT(*) AS total FROM orders WHERE user_id=? AND ${QUOTA_ORDER_SQL()} AND ${ARGENTINA_MONTH_SQL('source_created_at')}=?`).bind(userId,month).first<{total:number}>();
    let remaining=Math.max(0,limit-Number(row?.total||0));
    for(const order of list) {
      if(remaining>0){allowed.add(order.externalId);remaining--;continue;}
      await database().prepare('INSERT INTO skipped_orders (user_id,provider,external_order_id,source_created_at,skipped_at) VALUES (?,?,?,?,?) ON CONFLICT (user_id,provider,external_order_id) DO NOTHING')
        .bind(userId,provider,order.externalId,order.createdAt,now).run();
    }
  }
  const recovered=[...allowed].filter(id=>!existing.results.some(row=>row.external_order_id===id));
  if(recovered.length)await database().prepare('DELETE FROM skipped_orders WHERE user_id=? AND provider=? AND external_order_id = ANY(?::text[])').bind(userId,provider,recovered).run();
  return allowed;
}

export async function getOrderQuota(userId:string,now=new Date()) {
  const subscription=await getOrCreateSubscription(userId);
  const limit=monthlyOrderLimit(subscription,now.getTime());
  const month=argentinaMonth(now.toISOString());
  const [used,skipped,pending]=await Promise.all([
    database().prepare(`SELECT COUNT(*) AS total FROM orders WHERE user_id=? AND ${QUOTA_ORDER_SQL()} AND ${ARGENTINA_MONTH_SQL('source_created_at')}=?`).bind(userId,month).first<{total:number}>(),
    database().prepare(`SELECT COUNT(*) AS total FROM skipped_orders WHERE user_id=? AND ${ARGENTINA_MONTH_SQL('source_created_at')}=?`).bind(userId,month).first<{total:number}>(),
    database().prepare('SELECT COUNT(*) AS total FROM skipped_orders WHERE user_id=?').bind(userId).first<{total:number}>(),
  ]);
  return {enforced:billingEnforced(),month,limit,used:Number(used?.total||0),skippedThisMonth:Number(skipped?.total||0),skippedTotal:Number(pending?.total||0)};
}

export async function getSkippedOrders(userId:string,provider:string,limit=50) {
  const rows=await database().prepare('SELECT external_order_id FROM skipped_orders WHERE user_id=? AND provider=? ORDER BY source_created_at LIMIT ?').bind(userId,provider,limit).all<{external_order_id:string}>();
  return rows.results.map(row=>row.external_order_id);
}

// Omitidas que ya entran en el plan actual (su mes tiene lugar). Vacío si el cobro no está activo.
export async function recoverableSkippedOrders(userId:string,provider:string,max=30) {
  if(!billingEnforced())return [] as string[];
  const limit=monthlyOrderLimit(await getOrCreateSubscription(userId));
  const rows=limit===null
    ?await database().prepare('SELECT external_order_id FROM skipped_orders WHERE user_id=? AND provider=? ORDER BY source_created_at LIMIT ?').bind(userId,provider,max).all<{external_order_id:string}>()
    :await database().prepare(`SELECT s.external_order_id FROM skipped_orders s WHERE s.user_id=? AND s.provider=? AND (SELECT COUNT(*) FROM orders o WHERE o.user_id=s.user_id AND ${QUOTA_ORDER_SQL('o.')} AND ${ARGENTINA_MONTH_SQL('o.source_created_at')}=${ARGENTINA_MONTH_SQL('s.source_created_at')})<? ORDER BY s.source_created_at LIMIT ?`).bind(userId,provider,limit,max).all<{external_order_id:string}>();
  return rows.results.map(row=>row.external_order_id);
}

export async function forgetSkippedOrder(userId:string,provider:string,externalOrderId:string) {
  await database().prepare('DELETE FROM skipped_orders WHERE user_id=? AND provider=? AND external_order_id=?').bind(userId,provider,externalOrderId).run();
}

// Baja pedida por el cliente. Con un plan pago activo, deja de renovarse y sigue hasta el
// final del período ya pagado (o hasta accessUntil, en la baja de un plan anual con devolución).
// Sin plan pago, se borra la preferencia guardada. Los cambios pendientes o agendados se borran
// (la ruta ya los canceló en Mercado Pago).
export async function cancelSubscription(userId:string,actorId:string,options:{accessUntil?:string|null}={}) {
  const subscription=await getOrCreateSubscription(userId);
  if(!subscription)return null;
  const now=new Date().toISOString();
  const clear='pending_plan_id=NULL,pending_billing_cycle=NULL,pending_subscription_id=NULL,pending_amount=NULL,pending_starts_at=NULL,scheduled_plan_id=NULL,scheduled_billing_cycle=NULL,scheduled_subscription_id=NULL,scheduled_amount=NULL,scheduled_at=NULL';
  if(subscription.status==='active') {
    await database().prepare(`UPDATE subscriptions SET cancel_at_period_end=TRUE,canceled_at=?,canceled_by=?,current_period_end=COALESCE(?,current_period_end),${clear},updated_at=? WHERE user_id=?`).bind(now,actorId,options.accessUntil??null,now,userId).run();
  } else {
    await database().prepare(`UPDATE subscriptions SET requested_plan_id=NULL,canceled_at=?,canceled_by=?,${subscription.status==='past_due'?`${clear},`:''}updated_at=? WHERE user_id=?`).bind(now,actorId,now,userId).run();
  }
  return database().prepare('SELECT * FROM subscriptions WHERE user_id=?').bind(userId).first<SubscriptionRecord>();
}

// Huella de todo lo que entra en el cálculo del resumen. El panel la consulta cada 30 s
// y solo vuelve a calcular la ganancia cuando cambia: una consulta liviana en lugar de
// recorrer todas las órdenes del período. Incluye la hora porque la ventana avanza sola.
const DASHBOARD_VERSION_SQL=`SELECT concat_ws('|',
  (SELECT COUNT(*)::text||':'||COALESCE(MAX(synced_at),'')||':'||COALESCE(MAX(source_commission_checked_at),'')||':'||COALESCE(MAX(meli_post_sale_checked_at),'')||':'||COUNT(mp_commission_cost)::text||':'||COALESCE(SUM(mp_commission_cost),0)::text FROM orders WHERE user_id=?),
  (SELECT COUNT(*)::text||':'||COALESCE(MAX(synced_at),'')||':'||COALESCE(MAX(manual_cost_updated_at),'') FROM product_variants WHERE user_id=?),
  (SELECT COUNT(*)::text||':'||COALESCE(MAX(synced_at),'') FROM products WHERE user_id=?),
  (SELECT COALESCE(MAX(updated_at),'') FROM store_settings WHERE user_id=?),
  (SELECT COUNT(*)::text||':'||COALESCE(MAX(updated_at),'') FROM cost_rules WHERE user_id=?),
  (SELECT COUNT(*)::text||':'||COALESCE(MAX(updated_at),'') FROM external_revenue WHERE user_id=?),
  (SELECT COUNT(*)::text||':'||COALESCE(MAX(updated_at),'') FROM physical_stores WHERE user_id=?),
  (SELECT COALESCE(MAX(updated_at),'') FROM exchange_rate_settings WHERE user_id=?),
  (SELECT COUNT(*)::text||':'||COALESCE(MAX(updated_at),'') FROM order_item_cost_overrides WHERE user_id=?),
  (SELECT COUNT(*)::text||':'||COALESCE(MAX(synced_at),'') FROM meta_insights_daily WHERE user_id=?),
  (SELECT COALESCE(string_agg(external_account_id||':'||selected::text||':'||included::text||':'||COALESCE(synced_at,''),',' ORDER BY external_account_id),'') FROM meta_ad_accounts WHERE user_id=?),
  (SELECT COUNT(*)::text||':'||COALESCE(MAX(imported_at),'') FROM meli_billing_entries WHERE user_id=?),
  (SELECT COALESCE(string_agg(advertiser_id||':'||selected::text||':'||COALESCE(last_completed_at,''),',' ORDER BY advertiser_id),'') FROM meli_ads_accounts WHERE user_id=?),
  (SELECT COUNT(*)::text||':'||COALESCE(MAX(synced_at),'') FROM tiktok_insights_daily WHERE user_id=?),
  (SELECT COALESCE(string_agg(external_account_id||':'||selected::text||':'||currency||':'||COALESCE(synced_at,''),',' ORDER BY external_account_id),'') FROM tiktok_ad_accounts WHERE user_id=?),
  (SELECT COUNT(*)::text||':'||COALESCE(MAX(synced_at),'') FROM google_ads_insights_daily WHERE user_id=?),
  (SELECT COALESCE(string_agg(external_account_id||':'||selected::text||':'||currency||':'||COALESCE(synced_at,''),',' ORDER BY external_account_id),'') FROM google_ads_accounts WHERE user_id=?),
  (SELECT COUNT(*)::text FROM meli_ads_daily WHERE user_id=?),
  (SELECT COALESCE(string_agg(provider||':'||COALESCE(status,'')||':'||COALESCE(last_completed_at,'')||':'||COALESCE(last_error,'')||':'||COALESCE(webhook_status,''),',' ORDER BY provider),'') FROM sync_status WHERE user_id=?),
  (SELECT COUNT(*)::text||':'||COALESCE(MAX(updated_at),'') FROM integrations WHERE user_id=?),
  (SELECT COUNT(*)::text||':'||COALESCE(MAX(updated_at),'') FROM manual_ad_spend WHERE user_id=?),
  (SELECT COALESCE(MAX(usd_rate||':'||updated_at),'') FROM ad_spend_settings WHERE user_id=?)
) AS version`;

export async function getDashboardVersion(userId:string,now=new Date()) {
  const row=await database().prepare(DASHBOARD_VERSION_SQL).bind(...Array.from({length:22},()=>userId)).first<{version:string}>();
  return `${now.toISOString().slice(0,13)}|${row?.version||''}`;
}

// Errores inesperados agrupados por origen, ruta y mensaje. Nunca debe romper el pedido
// que lo reporta. Cada origen tiene su cupo de tipos distintos (servidor 5000, navegador 1000): lleno
// el cupo, solo suma a los ya conocidos. Así los reportes del navegador nunca tapan los del servidor.
export const ERROR_REPORT_CAPS={server:5000,client:1000};
export type ErrorReportInput={source:'client'|'server';message:string;detail?:string|null;path?:string|null;userId?:string|null};
export async function recordError(input:ErrorReportInput) {
  const message=(input.message||'Error').slice(0,500),path=(input.path||'').slice(0,200),detail=input.detail?input.detail.slice(0,4000):null;
  const fingerprint=`${input.source}:${path}:${message}`,now=new Date().toISOString();
  const stored=await database().prepare('SELECT COUNT(*) AS total FROM error_reports WHERE source=?').bind(input.source).first<{total:number}>();
  if(Number(stored?.total||0)>=(ERROR_REPORT_CAPS[input.source]??ERROR_REPORT_CAPS.client)) {
    await database().prepare('UPDATE error_reports SET count=count+1,last_seen_at=? WHERE fingerprint=?').bind(now,fingerprint).run();
    return;
  }
  await database().prepare('INSERT INTO error_reports (fingerprint,source,path,message,detail,user_id,count,first_seen_at,last_seen_at) VALUES (?,?,?,?,?,?,1,?,?) ON CONFLICT(fingerprint) DO UPDATE SET count=error_reports.count+1,last_seen_at=excluded.last_seen_at,detail=COALESCE(excluded.detail,error_reports.detail),user_id=COALESCE(excluded.user_id,error_reports.user_id)')
    .bind(fingerprint,input.source,path,message,detail,input.userId??null,now,now).run();
}

export async function getRecentErrors(limit=50) {
  return database().prepare('SELECT source,path,message,detail,count,first_seen_at,last_seen_at FROM error_reports ORDER BY last_seen_at DESC LIMIT ?').bind(limit).all<Record<string,unknown>>();
}

// Umbrales de alertas de cada tienda; sin fila guardada se usan los valores por defecto.
export async function getAlertSettings(userId:string):Promise<AlertSettings> {
  const row=await database().prepare('SELECT margin_min,margin_drop,sales_drop,stock_days,campaign_min_spend,alert_email,weekly_email FROM alert_settings WHERE user_id=?').bind(userId).first<Record<string,unknown>>();
  if(!row)return {...defaultAlertSettings};
  return {marginMin:Number(row.margin_min),marginDrop:Number(row.margin_drop),salesDrop:Number(row.sales_drop),stockDays:Number(row.stock_days),campaignMinSpend:Number(row.campaign_min_spend),alertEmail:Boolean(row.alert_email),weeklyEmail:Boolean(row.weekly_email)};
}

// Tiendas que pidieron el mail de cosas urgentes.
export async function alertEmailUsers() {
  return (await database().prepare('SELECT user_id FROM alert_settings WHERE alert_email=TRUE ORDER BY user_id').all<{user_id:string}>()).results.map(row=>row.user_id);
}

export async function saveAlertSettings(userId:string,settings:AlertSettings) {
  await database().prepare('INSERT INTO alert_settings (user_id,margin_min,margin_drop,sales_drop,stock_days,campaign_min_spend,alert_email,weekly_email,updated_at) VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET margin_min=excluded.margin_min,margin_drop=excluded.margin_drop,sales_drop=excluded.sales_drop,stock_days=excluded.stock_days,campaign_min_spend=excluded.campaign_min_spend,alert_email=excluded.alert_email,weekly_email=excluded.weekly_email,updated_at=excluded.updated_at')
    .bind(userId,settings.marginMin,settings.marginDrop,settings.salesDrop,settings.stockDays,settings.campaignMinSpend,settings.alertEmail,settings.weeklyEmail,new Date().toISOString()).run();
  return getAlertSettings(userId);
}

// Alertas vistas u ocultadas por persona, con qué tan grave estaba cada una al marcarla (ver
// lib/alert-marks). Se guardan 60 días.
export async function getAlertReads(userId:string,viewerId:string) {
  const rows=await database().prepare('SELECT alert_key,state FROM alert_reads WHERE user_id=? AND viewer_id=?').bind(userId,viewerId).all<{alert_key:string;state:AlertMark}>();
  return Object.fromEntries(rows.results.map(row=>[row.alert_key,row.state])) as Record<string,AlertMark>;
}

export async function deleteAlertReads(userId:string,viewerId:string,keys:string[]) {
  await database().batch(keys.map(key=>{const own=markPrefix(key);return own
    ?database().prepare('DELETE FROM alert_reads WHERE user_id=? AND viewer_id=? AND starts_with(alert_key,?)').bind(userId,viewerId,own)
    :database().prepare('DELETE FROM alert_reads WHERE user_id=? AND viewer_id=? AND alert_key=?').bind(userId,viewerId,key);}));
  return getAlertReads(userId,viewerId);
}

// Cada persona guarda como mucho ALERT_READS_PER_VIEWER marcas: las más viejas se borran.
export const ALERT_READS_PER_VIEWER=300;
export async function saveAlertReads(userId:string,viewerId:string,keys:string[],state:AlertMark) {
  const now=new Date().toISOString(),day=argentinaDay(now),cutoff=new Date(Date.now()-60*24*60*60*1000).toISOString();
  // Una alerta ocultada (o guardada hasta una fecha que no llegó) no vuelve a "vista" si después se marcan todas como vistas. De cada cosa queda una
  // sola marca: la nueva reemplaza a la que tenía otro nivel.
  const statements=[database().prepare('DELETE FROM alert_reads WHERE user_id=? AND viewer_id=? AND updated_at<?').bind(userId,viewerId,cutoff),
    ...keys.flatMap(key=>{const own=markPrefix(key);return own?[database().prepare('DELETE FROM alert_reads WHERE user_id=? AND viewer_id=? AND starts_with(alert_key,?) AND alert_key<>?').bind(userId,viewerId,own,key)]:[];}),
    ...keys.map(key=>database().prepare(`INSERT INTO alert_reads (user_id,viewer_id,alert_key,state,updated_at) VALUES (?,?,?,?,?) ON CONFLICT(user_id,viewer_id,alert_key) DO UPDATE SET state=CASE WHEN excluded.state='seen' AND (alert_reads.state='dismissed' OR split_part(alert_reads.state,':',2)>?) THEN alert_reads.state ELSE excluded.state END,updated_at=excluded.updated_at`).bind(userId,viewerId,key,state,now,day)),
    database().prepare('DELETE FROM alert_reads WHERE user_id=? AND viewer_id=? AND alert_key IN (SELECT alert_key FROM alert_reads WHERE user_id=? AND viewer_id=? ORDER BY updated_at DESC,alert_key OFFSET ?)').bind(userId,viewerId,userId,viewerId,ALERT_READS_PER_VIEWER)];
  await database().batch(statements);
  return getAlertReads(userId,viewerId);
}

// Ventas pagadas por día de todo el historial, para récords, rachas e hitos al compartir.
export async function getSalesHistory(userId:string) {
  const [days,units]=await Promise.all([
    database().prepare(`SELECT ${ARGENTINA_DAY_SQL('source_created_at')} AS date,COUNT(*) AS orders,COALESCE(SUM(total),0) AS revenue FROM orders WHERE user_id=? AND payment_status='paid' AND status!='cancelled' GROUP BY 1 ORDER BY 1`).bind(userId).all<{date:string;orders:number;revenue:number}>(),
    database().prepare("SELECT COALESCE(SUM(oi.quantity),0) AS units FROM order_items oi JOIN orders o ON o.user_id=oi.user_id AND o.provider=oi.provider AND o.external_order_id=oi.external_order_id WHERE oi.user_id=? AND o.payment_status='paid' AND o.status!='cancelled'").bind(userId).first<{units:number}>(),
  ]);
  return {days:days.results.map(row=>({date:row.date,orders:Number(row.orders),revenue:Number(row.revenue)})),units:Number(units?.units||0)};
}

export async function getProductImageUrl(userId:string,provider:string,externalProductId:string) {
  const row=await database().prepare('SELECT image_url FROM products WHERE user_id=? AND provider=? AND external_product_id=?').bind(userId,provider,externalProductId).first<{image_url:string|null}>();
  return row?.image_url||null;
}

// Eventos comerciales (Hot Sale, Cyber Monday, lanzamientos) de cada tienda.
export type SalesEventRow={id:number;name:string;start:string;end:string};
export async function listSalesEvents(userId:string):Promise<SalesEventRow[]> {
  const rows=await database().prepare('SELECT id,name,start_date,end_date FROM sales_events WHERE user_id=? ORDER BY start_date DESC,id DESC LIMIT 100').bind(userId).all<{id:number;name:string;start_date:string;end_date:string}>();
  return rows.results.map(row=>({id:Number(row.id),name:row.name,start:row.start_date,end:row.end_date}));
}

export async function createSalesEvent(userId:string,event:{name:string;start:string;end:string}) {
  const row=await database().prepare('INSERT INTO sales_events (user_id,name,start_date,end_date,created_at) VALUES (?,?,?,?,?) RETURNING id').bind(userId,event.name,event.start,event.end,new Date().toISOString()).first<{id:number}>();
  return {id:Number(row?.id),...event};
}

export async function deleteSalesEvent(userId:string,id:number) {
  const row=await database().prepare('DELETE FROM sales_events WHERE id=? AND user_id=? RETURNING id').bind(id,userId).first<{id:number}>();
  return Boolean(row);
}

// Locales físicos: un canal de venta con costos estimados en porcentaje de la venta.
export type PhysicalStore={id:number;name:string;kind:string;costPercent:number;feePercent:number;taxPercent:number};
export type PhysicalStoreInput=Omit<PhysicalStore,'id'|'kind'>&{kind?:string};
const storeRow=(row:Record<string,unknown>):PhysicalStore=>({id:Number(row.id),name:String(row.name),kind:String(row.kind||'local'),costPercent:Number(row.cost_percent),feePercent:Number(row.fee_percent),taxPercent:Number(row.tax_percent)});

export async function listPhysicalStores(userId:string) {
  const rows=await database().prepare('SELECT id,name,kind,cost_percent,fee_percent,tax_percent FROM physical_stores WHERE user_id=? ORDER BY id').bind(userId).all<Record<string,unknown>>();
  return rows.results.map(storeRow);
}

export async function createPhysicalStore(userId:string,input:PhysicalStoreInput) {
  const now=new Date().toISOString();
  const row=await database().prepare('INSERT INTO physical_stores (user_id,name,kind,cost_percent,fee_percent,tax_percent,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(user_id,name) DO NOTHING RETURNING id,name,kind,cost_percent,fee_percent,tax_percent')
    .bind(userId,input.name,input.kind||'local',input.costPercent,input.feePercent,input.taxPercent,now,now).first<Record<string,unknown>>();
  return row?storeRow(row):null;
}

export async function updatePhysicalStore(userId:string,id:number,input:PhysicalStoreInput) {
  const row=await database().prepare('UPDATE physical_stores SET name=?,kind=?,cost_percent=?,fee_percent=?,tax_percent=?,updated_at=? WHERE id=? AND user_id=? RETURNING id,name,kind,cost_percent,fee_percent,tax_percent')
    .bind(input.name,input.kind||'local',input.costPercent,input.feePercent,input.taxPercent,new Date().toISOString(),id,userId).first<Record<string,unknown>>();
  return row?storeRow(row):null;
}

// Borra el local y, por la clave foránea, todas sus ventas cargadas.
export async function deletePhysicalStore(userId:string,id:number) {
  const row=await database().prepare('DELETE FROM physical_stores WHERE id=? AND user_id=? RETURNING id').bind(id,userId).first<{id:number}>();
  return Boolean(row);
}

export async function physicalStoreExists(userId:string,id:number) {
  return Boolean(await database().prepare('SELECT id FROM physical_stores WHERE id=? AND user_id=?').bind(id,userId).first<{id:number}>());
}

// Cuántos días tiene cargados cada local y la facturación externa sin local.
export async function externalRevenueCounts(userId:string) {
  const rows=await database().prepare('SELECT COALESCE(store_id,0) AS store_id,COUNT(*) AS days,MIN(revenue_date) AS first_date,MAX(revenue_date) AS last_date FROM external_revenue WHERE user_id=? GROUP BY COALESCE(store_id,0)').bind(userId).all<Record<string,unknown>>();
  return rows.results.map(row=>({storeId:Number(row.store_id)||null,days:Number(row.days),firstDate:String(row.first_date||''),lastDate:String(row.last_date||'')}));
}

// Pasa la facturación externa sin local a un local (solo si el local todavía no tiene ventas).
export async function adoptExternalRevenue(userId:string,storeId:number) {
  const busy=await database().prepare('SELECT 1 AS found FROM external_revenue WHERE user_id=? AND store_id=? LIMIT 1').bind(userId,storeId).first<{found:number}>();
  if(busy)return false;
  await database().prepare('UPDATE external_revenue SET store_id=?,updated_at=? WHERE user_id=? AND store_id IS NULL').bind(storeId,new Date().toISOString(),userId).run();
  return true;
}

// Importación desde Excel o CSV: reemplaza solo los días que trae el archivo, todo junto.
export async function importStoreSales(userId:string,storeId:number,days:Array<{date:string;orders:number;revenue:number;productCost:number|null}>) {
  const now=new Date().toISOString();
  const statements:Statement[]=[];
  for(let start=0;start<days.length;start+=500) {
    const chunk=days.slice(start,start+500);
    statements.push(database().prepare(`DELETE FROM external_revenue WHERE user_id=? AND store_id=? AND revenue_date IN (${chunk.map(()=>'?').join(',')})`).bind(userId,storeId,...chunk.map(day=>day.date)));
    statements.push(database().prepare(`INSERT INTO external_revenue (user_id,store_id,revenue_date,order_count,revenue,product_cost,currency,updated_at) VALUES ${chunk.map(()=>"(?,?,?,?,?,?,'ARS',?)").join(',')}`)
      .bind(...chunk.flatMap(day=>[userId,storeId,day.date,day.orders,day.revenue,day.productCost,now])));
  }
  await database().batch(statements);
}

// Regla de nombres de campañas (null si la tienda no definió ninguna).
export async function getNamingRule(userId:string):Promise<{separator:string;segments:string[]}|null> {
  const row=await database().prepare('SELECT separator,segments_json FROM ad_naming_rules WHERE user_id=?').bind(userId).first<{separator:string;segments_json:string}>();
  if(!row)return null;
  try {return {separator:row.separator,segments:JSON.parse(row.segments_json) as string[]};} catch {return null;}
}

export async function saveNamingRule(userId:string,rule:{separator:string;segments:string[]}|null) {
  if(!rule){await database().prepare('DELETE FROM ad_naming_rules WHERE user_id=?').bind(userId).run();return null;}
  await database().prepare('INSERT INTO ad_naming_rules (user_id,separator,segments_json,updated_at) VALUES (?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET separator=excluded.separator,segments_json=excluded.segments_json,updated_at=excluded.updated_at')
    .bind(userId,rule.separator,JSON.stringify(rule.segments),new Date().toISOString()).run();
  return getNamingRule(userId);
}

// Órdenes pagas del período con lo necesario para el perfil de clientes. La primera compra
// de cada cliente se busca en todo el historial importado.
export async function getCustomerOrders(userId:string,since:string,until:string) {
  const rows=await database().prepare(`SELECT o.provider,o.customer_key,o.ship_province,o.ship_city,o.shipping_method,o.payment_method,o.payment_type,o.payment_installments,o.source_created_at,o.total,o.storefront,
    (SELECT MIN(f.source_created_at) FROM orders f WHERE f.user_id=o.user_id AND f.customer_key=o.customer_key AND f.payment_status='paid' AND f.status!='cancelled') AS first_order_at
    FROM orders o WHERE o.user_id=? AND o.source_created_at>=? AND o.source_created_at<? AND o.payment_status='paid' AND o.status!='cancelled' ORDER BY o.source_created_at LIMIT 100000`)
    .bind(userId,since,until).all<Record<string,unknown>>();
  const str=(value:unknown)=>value===null||value===undefined||value===''?null:String(value);
  return rows.results.map(row=>({provider:String(row.provider),customerKey:str(row.customer_key),firstOrderAt:str(row.first_order_at),province:str(row.ship_province),city:str(row.ship_city),shippingMethod:str(row.shipping_method),paymentMethod:str(row.payment_method),paymentType:str(row.payment_type),installments:row.payment_installments===null||row.payment_installments===undefined?null:Number(row.payment_installments),createdAt:String(row.source_created_at),total:Number(row.total||0),storefront:str(row.storefront)}));
}

// Carritos abandonados (sin datos de contacto). Un carrito ya guardado se actualiza si cambia.
export async function upsertAbandonedCarts(userId:string,provider:string,carts:Array<{externalId:string;createdAt:string;completedAt:string|null;total:number;currency:string;units:number;items:unknown[];reached?:string|null;shippingOption?:string|null;shippingCost?:number|null;contactEncrypted?:string|null;contactIv?:string|null}>) {
  if(!carts.length)return;
  const now=new Date().toISOString();
  const statements:Statement[]=carts.map(cart=>database().prepare('INSERT INTO abandoned_checkouts (user_id,provider,external_id,created_at,completed_at,total,currency,units,items_json,synced_at,reached,shipping_option,shipping_cost,contact_encrypted,contact_iv) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(user_id,provider,external_id) DO UPDATE SET completed_at=excluded.completed_at,total=excluded.total,units=excluded.units,items_json=excluded.items_json,synced_at=excluded.synced_at,reached=COALESCE(excluded.reached,abandoned_checkouts.reached),shipping_option=excluded.shipping_option,shipping_cost=excluded.shipping_cost,contact_encrypted=CASE WHEN excluded.contact_encrypted IS NOT NULL THEN excluded.contact_encrypted ELSE abandoned_checkouts.contact_encrypted END,contact_iv=CASE WHEN excluded.contact_encrypted IS NOT NULL THEN excluded.contact_iv ELSE abandoned_checkouts.contact_iv END')
    .bind(userId,provider,cart.externalId,cart.createdAt,cart.completedAt,cart.total,cart.currency,cart.units,JSON.stringify(cart.items),now,cart.reached??null,cart.shippingOption??null,cart.shippingCost??null,cart.contactEncrypted??null,cart.contactIv??null));
  await runInChunks(statements);
}

export async function getAbandonedCarts(userId:string,since:string,until:string,ordersSince=since) {
  const [carts,orders]=await Promise.all([
    database().prepare('SELECT external_id,created_at,completed_at,total,currency,units,items_json,contact_encrypted,contact_iv,contacted_at,first_contacted_at,contact_count,contacted_by,contacted_via,reached,shipping_option,shipping_cost FROM abandoned_checkouts WHERE user_id=? AND created_at>=? AND created_at<? ORDER BY created_at LIMIT 50000').bind(userId,since,until).all<Record<string,unknown>>(),
    database().prepare("SELECT COUNT(*) AS total FROM orders WHERE user_id=? AND provider IN ('tiendanube','shopify') AND source_created_at>=? AND source_created_at<? AND payment_status='paid' AND status!='cancelled'").bind(userId,ordersSince,until).first<{total:number}>(),
  ]);
  const parse=(value:unknown)=>{try{const items=JSON.parse(String(value)) as unknown;return Array.isArray(items)?items:[];}catch{return [];}};
  return {carts:carts.results.map(row=>({externalId:String(row.external_id),createdAt:String(row.created_at),completedAt:row.completed_at?String(row.completed_at):null,total:Number(row.total||0),currency:String(row.currency||'ARS'),units:Number(row.units||0),items:parse(row.items_json),contactEncrypted:row.contact_encrypted?String(row.contact_encrypted):null,contactIv:row.contact_iv?String(row.contact_iv):null,contactedAt:row.contacted_at?String(row.contacted_at):null,firstContactedAt:row.first_contacted_at?String(row.first_contacted_at):null,contactCount:Number(row.contact_count||0),reached:(row.reached?String(row.reached):null) as 'datos'|'envio'|'pago'|null,shippingOption:row.shipping_option?String(row.shipping_option):null,shippingCost:row.shipping_cost===null||row.shipping_cost===undefined?null:Number(row.shipping_cost),contactedBy:row.contacted_by?String(row.contacted_by):null,contactedVia:row.contacted_via?String(row.contacted_via):null})),paidOrders:Number(orders?.total||0)};
}

export async function abandonedCartsSyncedAt(userId:string) {
  const row=await database().prepare("SELECT MAX(synced_at) AS synced_at FROM abandoned_checkouts WHERE user_id=?").bind(userId).first<{synced_at:string|null}>();
  return row?.synced_at||null;
}

// El contacto de un carrito se borra a los 90 días, como hace Tiendanube; el resumen queda.
export async function purgeOldCartContacts(userId:string,now=Date.now()) {
  const cutoff=new Date(now-90*24*60*60*1000).toISOString();
  await database().prepare('UPDATE abandoned_checkouts SET contact_encrypted=NULL,contact_iv=NULL WHERE user_id=? AND created_at<? AND contact_encrypted IS NOT NULL').bind(userId,cutoff).run();
}

// Todas las órdenes pagas con cliente identificado, para el valor de vida (LTV).
export async function getLifetimeOrders(userId:string) {
  const rows=await database().prepare("SELECT customer_key,source_created_at,total FROM orders WHERE user_id=? AND customer_key IS NOT NULL AND payment_status='paid' AND status!='cancelled' ORDER BY source_created_at LIMIT 300000")
    .bind(userId).all<{customer_key:string;source_created_at:string;total:number}>();
  return rows.results.map(row=>({customerKey:String(row.customer_key),createdAt:String(row.source_created_at),total:Number(row.total||0)}));
}

// --- Cobro de la suscripción con Mercado Pago ---
// La persona eligió un plan y fue a Mercado Pago a cargar la tarjeta: queda pendiente.
// Con Shopify es igual: queda pendiente hasta que la tienda aprueba el cobro en Shopify.
// El plan, el ciclo y el monto quedan atados a esa suscripción del proveedor (checkout_*): al
// aprobarse se activa ese plan y no otro. Con un plan pago en curso (por ejemplo dado de baja)
// no se toca la baja: si el pago nuevo no se aprueba, el plan vence igual.
export async function savePendingCheckout(userId:string,input:{planId:string;cycle:string;preapprovalId:string;amount:number;termsVersion:string;provider?:'mercadopago'|'shopify'}) {
  const now=new Date().toISOString();
  await database().prepare("UPDATE subscriptions SET requested_plan_id=?,billing_cycle=CASE WHEN status IN ('active','past_due') THEN billing_cycle ELSE ? END,provider=?,provider_subscription_id=?,provider_amount=?,provider_status='pending',checkout_plan_id=?,checkout_billing_cycle=?,checkout_subscription_id=?,checkout_amount=?,checkout_list_amount=NULL,terms_version=?,terms_accepted_at=?,cancel_at_period_end=CASE WHEN status IN ('active','past_due') THEN cancel_at_period_end ELSE FALSE END,canceled_at=CASE WHEN status IN ('active','past_due') THEN canceled_at ELSE NULL END,canceled_by=CASE WHEN status IN ('active','past_due') THEN canceled_by ELSE NULL END,updated_at=? WHERE user_id=?")
    .bind(input.planId,input.cycle,input.provider||'mercadopago',input.preapprovalId,input.amount,input.planId,input.cycle,input.preapprovalId,input.amount,input.termsVersion,now,now,userId).run();
}

// Cambio de plan de quien ya tiene uno pago: queda pendiente hasta que el proveedor lo aprueba.
// startsAt: fecha del primer cobro de una bajada (se agenda para el final del período pagado).
export async function savePendingPlanChange(userId:string,input:{planId:string;cycle:string;subscriptionId:string;amount:number;termsVersion:string;startsAt?:string|null}) {
  const now=new Date().toISOString();
  await database().prepare('UPDATE subscriptions SET pending_plan_id=?,pending_billing_cycle=?,pending_subscription_id=?,pending_amount=?,pending_starts_at=?,terms_version=?,terms_accepted_at=?,updated_at=? WHERE user_id=?')
    .bind(input.planId,input.cycle,input.subscriptionId,input.amount,input.startsAt??null,input.termsVersion,now,now,userId).run();
}

export async function findSubscriptionByPendingChange(subscriptionId:string,provider:'mercadopago'|'shopify') {
  return database().prepare('SELECT * FROM subscriptions WHERE provider=? AND pending_subscription_id=?').bind(provider,subscriptionId).first<SubscriptionRecord>();
}

// El proveedor aprobó el cambio: el plan nuevo reemplaza al anterior. Devuelve el id de la
// suscripción anterior en el proveedor (para darla de baja en Mercado Pago).
// listAmount: precio completo del plan nuevo cuando el primer cobro lleva el descuento de una subida.
export async function applyPlanChange(userId:string,input:{subscriptionId:string;nextPaymentDate:string|null;amount?:number|null;sandbox?:boolean;listAmount?:number|null}) {
  const before=await database().prepare('SELECT * FROM subscriptions WHERE user_id=? AND pending_subscription_id=?').bind(userId,input.subscriptionId).first<SubscriptionRecord>();
  if(!before)return null;
  const now=new Date().toISOString();
  await database().prepare(`UPDATE subscriptions SET status='active',plan_id=pending_plan_id,billing_cycle=COALESCE(pending_billing_cycle,billing_cycle),provider_subscription_id=pending_subscription_id,provider_amount=COALESCE(?,pending_amount,provider_amount),provider_status='authorized',current_period_end=COALESCE(?,current_period_end),past_due_since=NULL,cancel_at_period_end=FALSE,canceled_at=NULL,canceled_by=NULL,requested_plan_id=NULL,checkout_plan_id=pending_plan_id,checkout_billing_cycle=COALESCE(pending_billing_cycle,billing_cycle),checkout_subscription_id=pending_subscription_id,checkout_amount=pending_amount,checkout_list_amount=?,test_charge_sandbox=${input.sandbox===true?'TRUE':'FALSE'},pending_plan_id=NULL,pending_billing_cycle=NULL,pending_subscription_id=NULL,pending_amount=NULL,pending_starts_at=NULL,updated_at=? WHERE user_id=? AND pending_subscription_id=?`)
    .bind(input.amount??null,input.nextPaymentDate,input.listAmount??null,now,userId,input.subscriptionId).run();
  const after=await database().prepare('SELECT * FROM subscriptions WHERE user_id=?').bind(userId).first<SubscriptionRecord>();
  return {previousSubscriptionId:before.provider_subscription_id,previousPlanId:before.plan_id,previousProviderStatus:before.provider_status??null,subscription:after};
}

export async function clearPendingPlanChange(userId:string,subscriptionId?:string|null) {
  const now=new Date().toISOString();
  if(subscriptionId)await database().prepare('UPDATE subscriptions SET pending_plan_id=NULL,pending_billing_cycle=NULL,pending_subscription_id=NULL,pending_amount=NULL,pending_starts_at=NULL,updated_at=? WHERE user_id=? AND pending_subscription_id=?').bind(now,userId,subscriptionId).run();
  else await database().prepare('UPDATE subscriptions SET pending_plan_id=NULL,pending_billing_cycle=NULL,pending_subscription_id=NULL,pending_amount=NULL,pending_starts_at=NULL,updated_at=? WHERE user_id=?').bind(now,userId).run();
}

export async function findSubscriptionByPreapproval(preapprovalId:string,provider:'mercadopago'|'shopify'='mercadopago') {
  return database().prepare('SELECT * FROM subscriptions WHERE provider=? AND provider_subscription_id=?').bind(provider,preapprovalId).first<SubscriptionRecord>();
}

// Aplica el estado que informa Mercado Pago. "authorized" activa el plan que se pagó (el atado a
// esa suscripción al ir a pagar, nunca la preferencia guardada); "paused" (un cobro falló) deja el
// plan unos días con pago pendiente; "cancelled" termina el plan al final del período pagado.
// sandbox: el plan sale de un cobro de prueba de Shopify (ver getOrCreateSubscription).
export async function applyPreapprovalStatus(userId:string,input:{status:string;nextPaymentDate:string|null;amount?:number|null;sandbox?:boolean}) {
  const now=new Date().toISOString();
  if(input.status==='authorized') {
    // Un pago nuevo aprobado (estaba pendiente) reemplaza una baja anterior; una renovación no la toca.
    const fresh="provider_status='pending' AND checkout_subscription_id=provider_subscription_id";
    await database().prepare(`UPDATE subscriptions SET status='active',plan_id=CASE WHEN checkout_subscription_id=provider_subscription_id AND checkout_plan_id IS NOT NULL THEN checkout_plan_id ELSE plan_id END,billing_cycle=CASE WHEN checkout_subscription_id=provider_subscription_id AND checkout_billing_cycle IS NOT NULL THEN checkout_billing_cycle ELSE billing_cycle END,cancel_at_period_end=CASE WHEN ${fresh} THEN FALSE ELSE cancel_at_period_end END,canceled_at=CASE WHEN ${fresh} THEN NULL ELSE canceled_at END,canceled_by=CASE WHEN ${fresh} THEN NULL ELSE canceled_by END,test_charge_sandbox=${input.sandbox===true?'TRUE':'FALSE'},requested_plan_id=NULL,provider_status='authorized',current_period_start=COALESCE(current_period_start,?),current_period_end=COALESCE(?,current_period_end),past_due_since=NULL,provider_amount=COALESCE(?,provider_amount),updated_at=? WHERE user_id=?`)
      .bind(now,input.nextPaymentDate,input.amount??null,now,userId).run();
  } else if(input.status==='paused') {
    await database().prepare("UPDATE subscriptions SET status=CASE WHEN status='active' THEN 'past_due' ELSE status END,provider_status='paused',past_due_since=COALESCE(past_due_since,?),updated_at=? WHERE user_id=?").bind(now,now,userId).run();
  } else if(input.status==='cancelled') {
    await database().prepare("UPDATE subscriptions SET provider_status='cancelled',cancel_at_period_end=CASE WHEN status IN ('active','past_due') THEN TRUE ELSE cancel_at_period_end END,requested_plan_id=CASE WHEN status IN ('active','past_due') THEN requested_plan_id ELSE NULL END,canceled_at=COALESCE(canceled_at,?),updated_at=? WHERE user_id=?").bind(now,now,userId).run();
  } else {
    await database().prepare('UPDATE subscriptions SET provider_status=?,updated_at=? WHERE user_id=?').bind(input.status,now,userId).run();
  }
  return database().prepare('SELECT * FROM subscriptions WHERE user_id=?').bind(userId).first<SubscriptionRecord>();
}

// mpPaymentId: id del pago en /v1/payments (el que se usa para devolver plata).
export async function recordSubscriptionPayment(userId:string,payment:{id:string;preapprovalId:string;amount:number;currency:string;status:string;date:string;mpPaymentId?:string|null}) {
  await database().prepare('INSERT INTO subscription_payments (user_id,provider,provider_payment_id,preapproval_id,amount,currency,status,paid_at,created_at,mp_payment_id) VALUES (?,?,?,?,?,?,?,?,?,?) ON CONFLICT(provider,provider_payment_id) DO UPDATE SET status=excluded.status,amount=excluded.amount,paid_at=excluded.paid_at,mp_payment_id=COALESCE(excluded.mp_payment_id,subscription_payments.mp_payment_id)')
    .bind(userId,'mercadopago',payment.id,payment.preapprovalId,payment.amount,payment.currency,payment.status,payment.date,new Date().toISOString(),payment.mpPaymentId??null).run();
}

export async function listSubscriptionPayments(userId:string) {
  const rows=await database().prepare('SELECT provider_payment_id,amount,currency,status,paid_at FROM subscription_payments WHERE user_id=? ORDER BY paid_at DESC LIMIT 24').bind(userId).all<{provider_payment_id:string;amount:number;currency:string;status:string;paid_at:string}>();
  return rows.results.map(row=>({id:row.provider_payment_id,amount:Number(row.amount),currency:row.currency,status:row.status,paidAt:row.paid_at}));
}

// Suscripciones de Mercado Pago que la tarea diaria vuelve a leer: las vigentes, los pagos nuevos sin
// confirmar y los cambios de plan pendientes.
export async function subscriptionsToCheck() {
  const rows=await database().prepare("SELECT user_id,provider_subscription_id AS id FROM subscriptions WHERE provider='mercadopago' AND provider_subscription_id IS NOT NULL AND provider_status IN ('pending','authorized','paused') UNION SELECT user_id,pending_subscription_id AS id FROM subscriptions WHERE provider='mercadopago' AND pending_subscription_id IS NOT NULL").all<{user_id:string;id:string}>();
  return rows.results;
}

// Suscripciones vigentes en Mercado Pago, para actualizar el monto en pesos con el dólar del día.
export async function subscriptionsToReprice() {
  const rows=await database().prepare("SELECT user_id,plan_id,requested_plan_id,billing_cycle,provider_subscription_id,provider_amount,current_period_end,checkout_subscription_id,checkout_amount,checkout_list_amount FROM subscriptions WHERE provider='mercadopago' AND provider_subscription_id IS NOT NULL AND provider_status IN ('authorized','paused')").all<{user_id:string;plan_id:string;requested_plan_id:string|null;billing_cycle:string;provider_subscription_id:string;provider_amount:number|null;current_period_end:string|null;checkout_subscription_id:string|null;checkout_amount:number|null;checkout_list_amount:number|null}>();
  return rows.results;
}

export async function saveProviderAmount(userId:string,amount:number) {
  await database().prepare('UPDATE subscriptions SET provider_amount=?,updated_at=? WHERE user_id=?').bind(amount,new Date().toISOString(),userId).run();
}

// Fin de la gracia o del período pagado: pasa a Gratis sin borrar datos. También vence un plan
// cuyo cobro ya no está vigente en el proveedor (dado de baja, rechazado o nunca aprobado) aunque
// no tenga marcada la baja.
// Una bajada agendada y autorizada no vence: primero se aplica el plan nuevo.
export async function expireLapsedSubscriptions(graceDays:number,now=new Date()) {
  await applyDueScheduledChanges(now);
  const iso=now.toISOString(),graceStart=new Date(now.getTime()-graceDays*24*60*60*1000).toISOString();
  const result=await database().prepare("UPDATE subscriptions SET status='free',plan_id='free',cancel_at_period_end=FALSE,past_due_since=NULL,updated_at=? WHERE (status='past_due' AND past_due_since<?) OR (scheduled_subscription_id IS NULL AND status IN ('active','past_due') AND cancel_at_period_end=TRUE AND current_period_end IS NOT NULL AND current_period_end<?) OR (scheduled_subscription_id IS NULL AND status='active' AND provider IN ('mercadopago','shopify') AND COALESCE(provider_status,'') NOT IN ('authorized','paused') AND current_period_end IS NOT NULL AND current_period_end<?) RETURNING user_id")
    .bind(iso,graceStart,iso,iso).all<{user_id:string}>();
  return result.results.map(row=>row.user_id);
}

// --- Pedidos de privacidad de Tiendanube (LGPD) ---
// La tienda puede haber desinstalado la app: se busca la conexión aunque esté desconectada.
export async function findStoreOwner(provider:string,storeId:string) {
  await ensureSchema();
  return database().prepare('SELECT user_id,status FROM integrations WHERE provider=? AND external_store_id=? ORDER BY updated_at DESC LIMIT 1')
    .bind(provider,storeId).first<{user_id:string;status:string}>();
}

const placeholders=(values:unknown[])=>values.map(()=>'?').join(',');

// La tienda desinstaló la app: se borran las credenciales y los datos de sus compradores (código de
// cliente, ciudad y contacto de carritos) y los avisos guardados de esa tienda. Las ventas quedan: son de
// la tienda, que tiene cuenta en Rentia.
export async function redactStoreCustomerData(userId:string,provider:string,storeId:string) {
  await ensureSchema();
  const orders=await database().prepare('UPDATE orders SET customer_key=NULL,ship_city=NULL WHERE user_id=? AND provider=? AND (customer_key IS NOT NULL OR ship_city IS NOT NULL)').bind(userId,provider).run();
  const carts=await database().prepare('UPDATE abandoned_checkouts SET contact_encrypted=NULL,contact_iv=NULL WHERE user_id=? AND provider=? AND contact_encrypted IS NOT NULL').bind(userId,provider).run();
  const events=await database().prepare('DELETE FROM webhook_events WHERE provider=? AND external_store_id=?').bind(provider,storeId).run();
  await database().prepare("DELETE FROM integrations WHERE user_id=? AND provider=? AND external_store_id=? AND status<>'connected'").bind(userId,provider,storeId).run();
  return {orders:orders.meta.changes,carts:carts.meta.changes,events:events.meta.changes};
}

// Órdenes de un comprador: por su código anónimo o por los números de orden que manda Tiendanube.
function customerOrdersWhere(keys:string[],orderIds:string[]) {
  const parts:string[]=[],binds:string[]=[];
  if(keys.length){parts.push(`customer_key IN (${placeholders(keys)})`);binds.push(...keys);}
  if(orderIds.length){parts.push(`external_order_id IN (${placeholders(orderIds)})`);binds.push(...orderIds);}
  return {sql:parts.join(' OR '),binds};
}

export async function redactCustomerOrders(userId:string,provider:string,keys:string[],orderIds:string[]) {
  await ensureSchema();
  const where=customerOrdersWhere(keys,orderIds);
  if(!where.sql)return 0;
  const result=await database().prepare(`UPDATE orders SET customer_key=NULL,ship_city=NULL WHERE user_id=? AND provider=? AND (${where.sql})`).bind(userId,provider,...where.binds).run();
  return result.meta.changes;
}

export async function listCartContacts(userId:string,provider:string) {
  await ensureSchema();
  const rows=await database().prepare('SELECT external_id,contact_encrypted,contact_iv FROM abandoned_checkouts WHERE user_id=? AND provider=? AND contact_encrypted IS NOT NULL LIMIT 50000')
    .bind(userId,provider).all<{external_id:string;contact_encrypted:string;contact_iv:string}>();
  return rows.results;
}

export async function clearCartContacts(userId:string,provider:string,externalIds:string[]) {
  await ensureSchema();
  if(!externalIds.length)return 0;
  const result=await database().prepare(`UPDATE abandoned_checkouts SET contact_encrypted=NULL,contact_iv=NULL WHERE user_id=? AND provider=? AND external_id IN (${placeholders(externalIds)})`).bind(userId,provider,...externalIds).run();
  return result.meta.changes;
}

// Qué tiene Rentia de un comprador, para responder un pedido de datos.
export async function countCustomerData(userId:string,provider:string,keys:string[],orderIds:string[],checkoutIds:string[]) {
  await ensureSchema();
  const where=customerOrdersWhere(keys,orderIds);
  const orders=where.sql?await database().prepare(`SELECT COUNT(*) AS total FROM orders WHERE user_id=? AND provider=? AND (${where.sql})`).bind(userId,provider,...where.binds).first<{total:number|string}>():null;
  const carts=checkoutIds.length?await database().prepare(`SELECT COUNT(*) AS total FROM abandoned_checkouts WHERE user_id=? AND provider=? AND external_id IN (${placeholders(checkoutIds)})`).bind(userId,provider,...checkoutIds).first<{total:number|string}>():null;
  return {orders:Number(orders?.total||0),carts:Number(carts?.total||0)};
}

export async function recordPrivacyRequest(request:{provider:string;storeId:string;userId:string|null;kind:string;externalId:string|null;result:Record<string,unknown>}) {
  await ensureSchema();
  await database().prepare('INSERT INTO privacy_requests (provider,store_id,user_id,kind,external_id,result_json,received_at) VALUES (?,?,?,?,?,?,?)')
    .bind(request.provider,request.storeId,request.userId,request.kind,request.externalId,JSON.stringify(request.result),new Date().toISOString()).run();
}

export async function listPrivacyRequests(userId:string) {
  await ensureSchema();
  const rows=await database().prepare('SELECT kind,external_id,result_json,received_at FROM privacy_requests WHERE user_id=? ORDER BY received_at DESC LIMIT 100').bind(userId).all<{kind:string;external_id:string|null;result_json:string;received_at:string}>();
  return rows.results;
}

// --- Instalaciones desde la tienda de apps de Tiendanube, en espera de una cuenta de Rentia ---
export type PendingInstall={token_hash:string;provider:string;store_id:string;store_name:string|null;encrypted_access_token:string;token_iv:string;scopes:string|null;expires_at:string};

export async function savePendingInstall(input:{tokenHash:string;provider:string;storeId:string;storeName:string|null;encryptedToken:string;iv:string;scopes:string;expiresAt:string}) {
  await ensureSchema();
  const now=new Date().toISOString();
  // Una sola espera por tienda: la última instalación reemplaza a las anteriores.
  await database().prepare('DELETE FROM pending_installs WHERE expires_at<? OR (provider=? AND store_id=?)').bind(now,input.provider,input.storeId).run();
  await database().prepare('INSERT INTO pending_installs (token_hash,provider,store_id,store_name,encrypted_access_token,token_iv,scopes,expires_at,created_at) VALUES (?,?,?,?,?,?,?,?,?)')
    .bind(input.tokenHash,input.provider,input.storeId,input.storeName,input.encryptedToken,input.iv,input.scopes,input.expiresAt,now).run();
}

export async function getPendingInstall(tokenHash:string) {
  await ensureSchema();
  return database().prepare('SELECT token_hash,provider,store_id,store_name,encrypted_access_token,token_iv,scopes,expires_at FROM pending_installs WHERE token_hash=? AND expires_at>?')
    .bind(tokenHash,new Date().toISOString()).first<PendingInstall>();
}

// Se usa una sola vez: se borra al tomarla.
export async function takePendingInstall(tokenHash:string) {
  await ensureSchema();
  return database().prepare('DELETE FROM pending_installs WHERE token_hash=? AND expires_at>? RETURNING token_hash,provider,store_id,store_name,encrypted_access_token,token_iv,scopes,expires_at')
    .bind(tokenHash,new Date().toISOString()).first<PendingInstall>();
}

// Plan sin cargo para una tienda (propia o regalada): no pasa por Mercado Pago ni vence.
// Se usa a mano desde el servidor; no hay pantalla para darlo.
export async function grantComplimentaryPlan(userId:string,planId:string) {
  await ensureSchema();
  const now=new Date().toISOString();
  await database().prepare("UPDATE subscriptions SET provider='complimentary',provider_status='complimentary',provider_subscription_id=NULL,provider_amount=NULL,plan_id=?,requested_plan_id=NULL,status='active',cancel_at_period_end=FALSE,canceled_at=NULL,canceled_by=NULL,past_due_since=NULL,current_period_end=NULL,current_period_start=COALESCE(current_period_start,?),updated_at=? WHERE user_id=?")
    .bind(planId,now,now,userId).run();
  return database().prepare('SELECT * FROM subscriptions WHERE user_id=?').bind(userId).first<SubscriptionRecord>();
}

// --- Mails: registro para no mandar dos veces el mismo aviso ---
export async function claimEmail(userId:string,kind:string,ref:string) {
  await ensureSchema();
  const row=await database().prepare('INSERT INTO email_log (user_id,kind,ref,created_at) VALUES (?,?,?,?) ON CONFLICT(user_id,kind,ref) DO NOTHING RETURNING id')
    .bind(userId,kind,ref,new Date().toISOString()).first<{id:number|string}>();
  return row?Number(row.id):null;
}

export async function finishEmail(id:number,result:{status:'sent'|'skipped'|'failed';providerId?:string|null;error?:string|null}) {
  await database().prepare('UPDATE email_log SET status=?,provider_id=?,error=?,sent_at=? WHERE id=?')
    .bind(result.status,result.providerId??null,result.error??null,result.status==='sent'?new Date().toISOString():null,id).run();
}

// Si el envío falló por algo pasajero (sin clave, red), se libera para reintentar en otra pasada.
export async function releaseEmail(id:number) {
  await database().prepare("DELETE FROM email_log WHERE id=? AND status='pending'").bind(id).run();
}

export async function trialsEndingSoon(now=new Date(),days=3) {
  await ensureSchema();
  const rows=await database().prepare("SELECT user_id,trial_ends_at FROM subscriptions WHERE status='trialing' AND trial_ends_at>? AND trial_ends_at<=?")
    .bind(now.toISOString(),new Date(now.getTime()+days*86400000).toISOString()).all<{user_id:string;trial_ends_at:string}>();
  return rows.results;
}

// Pruebas que terminaron hace poco sin haber pagado nunca (la cuenta pasa sola a Gratis).
export async function trialsRecentlyEnded(now=new Date(),days=3) {
  await ensureSchema();
  const rows=await database().prepare("SELECT user_id,trial_ends_at FROM subscriptions WHERE status IN ('trialing','free') AND current_period_end IS NULL AND (provider IS NULL OR provider<>'complimentary') AND trial_ends_at<=? AND trial_ends_at>?")
    .bind(now.toISOString(),new Date(now.getTime()-days*86400000).toISOString()).all<{user_id:string;trial_ends_at:string}>();
  return rows.results;
}

export async function listEmailLog(userId:string) {
  await ensureSchema();
  const rows=await database().prepare('SELECT kind,ref,status,error,created_at,sent_at FROM email_log WHERE user_id=? ORDER BY created_at DESC LIMIT 50').bind(userId).all<{kind:string;ref:string;status:string;error:string|null;created_at:string;sent_at:string|null}>();
  return rows.results;
}

// --- Botón de arrepentimiento ---
export async function countRecentWithdrawals(ipHash:string,sinceIso:string) {
  await ensureSchema();
  const row=await database().prepare('SELECT COUNT(*) AS total FROM withdrawal_requests WHERE ip_hash=? AND created_at>=?').bind(ipHash,sinceIso).first<{total:number|string}>();
  return Number(row?.total||0);
}

export async function createWithdrawalRequest(input:{code:string;name:string;email:string;store:string|null;reason:string|null;ipHash:string|null}) {
  await ensureSchema();
  // Si el email es el de una cuenta, queda asociado para encontrar la suscripción enseguida.
  const account=await database().prepare('SELECT user_id FROM accounts WHERE lower(email)=lower(?) LIMIT 1').bind(input.email).first<{user_id:string}>();
  await database().prepare('INSERT INTO withdrawal_requests (code,name,email,store,reason,user_id,ip_hash,created_at) VALUES (?,?,?,?,?,?,?,?)')
    .bind(input.code,input.name,input.email,input.store,input.reason,account?.user_id??null,input.ipHash,new Date().toISOString()).run();
  return {userId:account?.user_id??null};
}

// Último cobro aprobado de una suscripción, para comparar el próximo débito.
export async function lastApprovedPayment(userId:string,preapprovalId:string) {
  const row=await database().prepare("SELECT provider_payment_id,amount,mp_payment_id,paid_at FROM subscription_payments WHERE user_id=? AND preapproval_id=? AND status='approved' ORDER BY paid_at DESC LIMIT 1").bind(userId,preapprovalId).first<{provider_payment_id:string;amount:number|string;mp_payment_id:string|null;paid_at:string}>();
  return row?{id:row.provider_payment_id,amount:Number(row.amount),mpPaymentId:row.mp_payment_id??null,paidAt:row.paid_at}:null;
}

// Tiendas que pidieron el resumen semanal por mail.
export async function weeklyEmailUsers() {
  await ensureSchema();
  const rows=await database().prepare('SELECT user_id FROM alert_settings WHERE weekly_email=TRUE').all<{user_id:string}>();
  return rows.results.map(row=>row.user_id);
}

// --- Administración (solo dueños de Rentia) ---
export async function listAccountsForAdmin(search:string) {
  await ensureSchema();
  const like=`%${search.trim().toLowerCase()}%`;
  const rows=await database().prepare("SELECT a.user_id,a.email,a.owner_name,a.store_name,a.created_at,s.plan_id,s.status,s.provider,s.trial_ends_at,s.current_period_end,s.cancel_at_period_end,(CASE WHEN s.provider IN ('mercadopago','shopify') AND (s.provider_status IN ('authorized','paused') OR s.scheduled_subscription_id IS NOT NULL) THEN 1 ELSE 0 END) AS has_charge,a.is_test,l.clerk_organization_id AS organization_id,(SELECT string_agg(DISTINCT i.provider,',') FROM integrations i WHERE i.user_id=a.user_id AND i.status='connected') AS channels FROM accounts a LEFT JOIN subscriptions s ON s.user_id=a.user_id LEFT JOIN store_identity_links l ON l.store_user_id=a.user_id WHERE a.email NOT LIKE '%.invalid' AND (?='%%' OR lower(a.email) LIKE ? OR lower(a.store_name) LIKE ? OR lower(COALESCE(a.owner_name,'')) LIKE ?) ORDER BY a.created_at DESC LIMIT 200")
    .bind(like,like,like,like).all<{user_id:string;email:string;owner_name:string|null;store_name:string|null;created_at:string;plan_id:string|null;status:string|null;provider:string|null;trial_ends_at:string|null;current_period_end:string|null;cancel_at_period_end:boolean|number|null;has_charge:number|string;is_test:boolean|number|null;organization_id:string|null;channels:string|null}>();
  return rows.results;
}

// Marca (o desmarca) una cuenta como de prueba: no cuenta como cliente en la administración.
export async function setTestAccount(userId:string,test:boolean) {
  await ensureSchema();
  await database().prepare(`UPDATE accounts SET is_test=${test?'TRUE':'FALSE'},updated_at=? WHERE user_id=?`).bind(new Date().toISOString(),userId).run();
}

// Quita un plan sin cargo: la tienda pasa a Gratis (sus datos se conservan).
export async function revokeComplimentaryPlan(userId:string) {
  await ensureSchema();
  const now=new Date().toISOString();
  await database().prepare("UPDATE subscriptions SET provider=NULL,provider_status=NULL,plan_id='free',status='free',requested_plan_id=NULL,updated_at=? WHERE user_id=? AND provider='complimentary'").bind(now,userId).run();
  return database().prepare('SELECT * FROM subscriptions WHERE user_id=?').bind(userId).first<SubscriptionRecord>();
}

// Datos del negocio del onboarding (rubro, órdenes por mes, condición fiscal, objetivo).
export async function saveBusinessProfile(userId:string,profile:{category:string|null;categoryDetail?:string|null;monthlyOrders:string|null;taxCondition:string|null;goal:string|null;cuit?:string|null}) {
  await ensureSchema();
  await database().prepare('UPDATE accounts SET business_category=COALESCE(?,business_category),business_category_detail=COALESCE(?,business_category_detail),monthly_orders=COALESCE(?,monthly_orders),tax_condition=COALESCE(?,tax_condition),main_goal=COALESCE(?,main_goal),cuit=COALESCE(?,cuit),updated_at=? WHERE user_id=?')
    .bind(profile.category,profile.categoryDetail??null,profile.monthlyOrders,profile.taxCondition,profile.goal,profile.cuit??null,new Date().toISOString(),userId).run();
}

// Ventas directas (WhatsApp, Instagram, en persona…): se guardan como órdenes pagas de
// provider 'directa_<canal>', con los productos del catálogo de la tienda. Descuentan el stock
// de Rentia al cargarse y lo devuelven al borrarse. No cuentan para el límite de órdenes del plan.
export type DirectSaleInput={date:string;provider:string;paymentLabel:string;commission:number;shipping:number;note:string|null;items:Array<{variantId:number;quantity:number;unitPrice:number}>;amount:number|null;productCost:number|null};
const DIRECT_SQL="left(provider,8)='directa_'";

export async function createDirectSale(userId:string,input:DirectSaleInput,now=new Date()) {
  const variants=input.items.length?(await database().prepare(`SELECT pv.id,pv.provider,pv.external_product_id,pv.external_variant_id,pv.sku,pv.stock,COALESCE(pv.manual_cost,NULLIF(pv.cost,0),0) AS cost,p.name FROM product_variants pv JOIN products p ON p.user_id=pv.user_id AND p.provider=pv.provider AND p.external_product_id=pv.external_product_id WHERE pv.user_id=? AND pv.id IN (${input.items.map(()=>'?').join(',')})`).bind(userId,...input.items.map(item=>item.variantId)).all<{id:number;provider:string;external_product_id:string;external_variant_id:string;sku:string|null;stock:number|null;cost:number;name:string}>()).results:[];
  const byId=new Map(variants.map(row=>[Number(row.id),row]));
  if(input.items.some(item=>!byId.has(item.variantId)))return null;
  const lines=input.items.length
    ?input.items.map((item,index)=>{const variant=byId.get(item.variantId)!;return {line:String(index+1),sourceProvider:variant.provider,productId:variant.external_product_id,variantId:variant.external_variant_id,name:variant.name,sku:variant.sku,quantity:item.quantity,unitPrice:item.unitPrice,unitCost:Number(variant.cost||0),stockVariant:variant.stock===null?null:Number(variant.id)};})
    :[{line:'1',sourceProvider:null,productId:null,variantId:null,name:'Venta sin detalle de productos',sku:null,quantity:1,unitPrice:Number(input.amount||0),unitCost:Number(input.productCost||0),stockVariant:null}];
  const total=Math.round(lines.reduce((sum,line)=>sum+line.quantity*line.unitPrice,0)*100)/100;
  if(!(total>0))return null;
  const count=await database().prepare(`SELECT COUNT(*) AS total FROM orders WHERE user_id=? AND ${DIRECT_SQL}`).bind(userId).first<{total:number}>();
  const orderNumber=`V-${Number(count?.total||0)+1}`,externalId=`d-${crypto.randomUUID()}`,stamp=now.toISOString();
  // Hoy: la hora real. Otro día: el mediodía de Argentina de ese día.
  const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Argentina/Buenos_Aires',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
  const createdAt=input.date===today?stamp:`${input.date}T15:00:00.000Z`;
  const statements:Statement[]=[
    database().prepare("INSERT INTO orders (user_id,provider,external_order_id,order_number,currency,status,payment_status,payment_method,shipping_status,source_shipping_cost,manual_commission_cost,total,subtotal,discount,source_created_at,source_updated_at,synced_at,sale_note) VALUES (?,?,?,?,'ARS','closed','paid',?,NULL,?,?,?,?,0,?,?,?,?)")
      .bind(userId,input.provider,externalId,orderNumber,input.paymentLabel,input.shipping,input.commission,total,total,createdAt,stamp,stamp,input.note),
    ...lines.map(line=>database().prepare('INSERT INTO order_items (user_id,provider,external_order_id,external_line_id,external_product_id,external_variant_id,name,sku,quantity,unit_price,unit_cost,source_provider) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)')
      .bind(userId,input.provider,externalId,line.line,line.productId,line.variantId,line.name,line.sku,line.quantity,line.unitPrice,line.unitCost,line.sourceProvider)),
    // Descuenta el stock de Rentia (sin bajar de cero). Las variantes sin control de stock no cambian.
    ...lines.filter(line=>line.stockVariant!==null).map(line=>database().prepare('UPDATE product_variants SET stock=GREATEST(stock-?,0) WHERE user_id=? AND id=? AND stock IS NOT NULL').bind(line.quantity,userId,line.stockVariant)),
  ];
  await database().batch(statements);
  return {id:externalId,orderNumber,total,createdAt};
}

export async function listDirectSales(userId:string,limit=30) {
  const orders=(await database().prepare(`SELECT external_order_id,order_number,provider,payment_method,total,source_shipping_cost,manual_commission_cost,source_created_at,sale_note FROM orders WHERE user_id=? AND ${DIRECT_SQL} ORDER BY source_created_at DESC,id DESC LIMIT ?`).bind(userId,limit).all<{external_order_id:string;order_number:string;provider:string;payment_method:string|null;total:number;source_shipping_cost:number|null;manual_commission_cost:number|null;source_created_at:string;sale_note:string|null}>()).results;
  if(!orders.length)return [];
  const items=(await database().prepare(`SELECT external_order_id,name,quantity,unit_price FROM order_items WHERE user_id=? AND ${DIRECT_SQL} AND external_order_id IN (${orders.map(()=>'?').join(',')}) ORDER BY id`).bind(userId,...orders.map(row=>row.external_order_id)).all<{external_order_id:string;name:string;quantity:number;unit_price:number}>()).results;
  return orders.map(order=>({...order,total:Number(order.total),items:items.filter(item=>item.external_order_id===order.external_order_id).map(item=>({name:item.name,quantity:Number(item.quantity),unitPrice:Number(item.unit_price)}))}));
}

// Borra una venta directa y devuelve al stock de Rentia lo que había descontado.
export async function deleteDirectSale(userId:string,externalOrderId:string) {
  const order=await database().prepare(`SELECT provider FROM orders WHERE user_id=? AND external_order_id=? AND ${DIRECT_SQL}`).bind(userId,externalOrderId).first<{provider:string}>();
  if(!order)return false;
  const items=(await database().prepare('SELECT source_provider,external_variant_id,quantity FROM order_items WHERE user_id=? AND provider=? AND external_order_id=?').bind(userId,order.provider,externalOrderId).all<{source_provider:string|null;external_variant_id:string|null;quantity:number}>()).results;
  await database().batch([
    ...items.filter(item=>item.source_provider&&item.external_variant_id).map(item=>database().prepare('UPDATE product_variants SET stock=stock+? WHERE user_id=? AND provider=? AND external_variant_id=? AND stock IS NOT NULL').bind(Number(item.quantity),userId,item.source_provider,item.external_variant_id)),
    database().prepare('DELETE FROM order_item_cost_overrides WHERE user_id=? AND provider=? AND external_order_id=?').bind(userId,order.provider,externalOrderId),
    database().prepare('DELETE FROM order_items WHERE user_id=? AND provider=? AND external_order_id=?').bind(userId,order.provider,externalOrderId),
    database().prepare('DELETE FROM orders WHERE user_id=? AND provider=? AND external_order_id=?').bind(userId,order.provider,externalOrderId),
  ]);
  return true;
}

// Ventas pagas de la tienda en un período (días de Argentina) con las UTM con las que llegó el
// cliente, para confirmar desde la tienda qué anuncio trajo cada venta.
export async function getOrdersWithLandingUtm(userId:string,sinceDay:string,untilDay:string) {
  const next=new Date(`${untilDay}T12:00:00Z`);next.setUTCDate(next.getUTCDate()+1);
  const rows=await database().prepare("SELECT landing_utm,total FROM orders WHERE user_id=? AND provider='tiendanube' AND payment_status='paid' AND status!='cancelled' AND source_created_at>=? AND source_created_at<? AND landing_utm<>''").bind(userId,argentinaDayStart(sinceDay),argentinaDayStart(next.toISOString().slice(0,10))).all<{landing_utm:string;total:number}>();
  return rows.results.map(row=>({utm:row.landing_utm,total:Number(row.total||0)}));
}

// Importaciones: los pagos van en una lista (JSONB) dentro de cada importación.
// El cliente de la base pasa los true/false como 1/0: por eso received se escribe con ?::int<>0.
const IMPORT_COLUMNS='id,name,variant_id,units,arrival_date,received,payments,applied_cost,applied_at';
const importRow=(row:Record<string,unknown>):ImportRecord=>({id:Number(row.id),name:String(row.name),variantId:row.variant_id==null?null:Number(row.variant_id),units:Number(row.units),arrivalDate:row.arrival_date==null?null:String(row.arrival_date),received:Boolean(row.received),payments:(typeof row.payments==='string'?JSON.parse(row.payments):row.payments||[]) as ImportPayment[],appliedCost:row.applied_cost==null?null:Number(row.applied_cost),appliedAt:row.applied_at==null?null:String(row.applied_at)});

export async function listImports(userId:string) {
  const rows=await database().prepare(`SELECT ${IMPORT_COLUMNS} FROM imports WHERE user_id=? ORDER BY received, COALESCE(arrival_date,'9999-12-31'), id DESC`).bind(userId).all<Record<string,unknown>>();
  return rows.results.map(importRow);
}

export async function countImports(userId:string) {
  const row=await database().prepare('SELECT COUNT(*) AS total FROM imports WHERE user_id=?').bind(userId).first<{total:number|string}>();
  return Number(row?.total||0);
}

export async function createImport(userId:string,input:ImportInput) {
  const now=new Date().toISOString();
  const row=await database().prepare(`INSERT INTO imports (user_id,name,variant_id,units,arrival_date,received,payments,created_at,updated_at) VALUES (?,?,?,?,?,(?::int<>0),?::jsonb,?,?) RETURNING ${IMPORT_COLUMNS}`)
    .bind(userId,input.name,input.variantId,input.units,input.arrivalDate,input.received,JSON.stringify(input.payments),now,now).first<Record<string,unknown>>();
  return row?importRow(row):null;
}

export async function updateImport(userId:string,id:number,input:ImportInput) {
  const row=await database().prepare(`UPDATE imports SET name=?,variant_id=?,units=?,arrival_date=?,received=(?::int<>0),payments=?::jsonb,updated_at=? WHERE id=? AND user_id=? RETURNING ${IMPORT_COLUMNS}`)
    .bind(input.name,input.variantId,input.units,input.arrivalDate,input.received,JSON.stringify(input.payments),new Date().toISOString(),id,userId).first<Record<string,unknown>>();
  return row?importRow(row):null;
}

export async function deleteImport(userId:string,id:number) {
  return Boolean(await database().prepare('DELETE FROM imports WHERE id=? AND user_id=? RETURNING id').bind(id,userId).first<{id:number}>());
}

// Anota que el costo por unidad de la importación se usó como costo del producto (el costo se guarda aparte).
export async function markImportApplied(userId:string,id:number,cost:number) {
  const now=new Date().toISOString();
  const row=await database().prepare(`UPDATE imports SET applied_cost=?,applied_at=?,updated_at=? WHERE id=? AND user_id=? RETURNING ${IMPORT_COLUMNS}`).bind(cost,now,now,id,userId).first<Record<string,unknown>>();
  return row?importRow(row):null;
}

export async function variantBelongsToUser(userId:string,variantId:number) {
  return Boolean(await database().prepare('SELECT id FROM product_variants WHERE id=? AND user_id=?').bind(variantId,userId).first<{id:number}>());
}

// Plata disponible: el saldo de cada cuenta, cargado a mano.
const ACCOUNT_COLUMNS='id,name,kind,currency,balance,updated_at';
const accountRow=(row:Record<string,unknown>):CashAccount=>({id:Number(row.id),name:String(row.name),kind:String(row.kind) as CashAccount['kind'],currency:String(row.currency) as CashAccount['currency'],balance:Number(row.balance),updatedAt:String(row.updated_at)});
export type CashAccountInput=Pick<CashAccount,'name'|'kind'|'currency'|'balance'>;

export async function listCashAccounts(userId:string) {
  const rows=await database().prepare(`SELECT ${ACCOUNT_COLUMNS} FROM cash_accounts WHERE user_id=? ORDER BY id`).bind(userId).all<Record<string,unknown>>();
  return rows.results.map(accountRow);
}

export async function createCashAccount(userId:string,input:CashAccountInput) {
  const now=new Date().toISOString();
  const row=await database().prepare(`INSERT INTO cash_accounts (user_id,name,kind,currency,balance,created_at,updated_at) VALUES (?,?,?,?,?,?,?) ON CONFLICT(user_id,name) DO NOTHING RETURNING ${ACCOUNT_COLUMNS}`)
    .bind(userId,input.name,input.kind,input.currency,input.balance,now,now).first<Record<string,unknown>>();
  return row?accountRow(row):null;
}

export async function updateCashAccount(userId:string,id:number,input:CashAccountInput) {
  const row=await database().prepare(`UPDATE cash_accounts SET name=?,kind=?,currency=?,balance=?,updated_at=? WHERE id=? AND user_id=? RETURNING ${ACCOUNT_COLUMNS}`)
    .bind(input.name,input.kind,input.currency,input.balance,new Date().toISOString(),id,userId).first<Record<string,unknown>>();
  return row?accountRow(row):null;
}

export async function deleteCashAccount(userId:string,id:number) {
  return Boolean(await database().prepare('DELETE FROM cash_accounts WHERE id=? AND user_id=? RETURNING id').bind(id,userId).first<{id:number}>());
}
