import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {createTestDatabase} from './helpers/postgres.mjs';

// Cobro: solo se activa el plan que se pagó, una baja no se deshace guardando una preferencia ni
// abriendo otro pago, y un cobro de prueba de Shopify no regala un plan pago a una cuenta con ventas reales.
Object.assign(process.env,{SHOPIFY_CLIENT_ID:'fixture-client',SHOPIFY_CLIENT_SECRET:'fixture-secret',TOKEN_ENCRYPTION_KEY:Buffer.alloc(32,7).toString('base64'),RENTIA_PUBLIC_ORIGIN:'https://rentia.example.invalid'});
for(const name of ['RENTIA_BILLING_TESTERS','SHOPIFY_TEST_CHARGE_SHOPS','SHOPIFY_BILLING_TEST','MERCADOPAGO_ACCESS_TOKEN','RENTIA_BILLING_OPEN','MERCADOPAGO_TEST'])delete process.env[name];
registerHooks({resolve(specifier,context,next){
  if(/\/lib\/session$/.test(specifier))return {url:'data:text/javascript,export async function getRentiaUser(){return {id:"u",role:"owner",email:"o@example.invalid",clerkUserId:"user_1"};}export function canManageRentia(){return true;}',shortCircuit:true};
  if(/\/lib\/reverification$/.test(specifier))return {url:'data:text/javascript,export async function requireRecentVerification(){return null;}',shortCircuit:true};
  if(specifier==='next/server')return next('next/server.js',context);
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
}});
const {setDatabase}=await import('../db/client.ts');
const database=await import('../db/database.ts');
const shopify=await import('../lib/shopify.ts');
const billing=await import('../lib/shopify-billing.ts');
const endpoint=await import('../app/api/subscription/route.ts');
const post=body=>endpoint.POST(new Request('https://rentia.example.invalid/api/subscription',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)}));
const future=days=>new Date(Date.now()+days*864e5).toISOString();
const row=async pg=>(await pg.query("SELECT * FROM subscriptions WHERE user_id='u'")).rows[0];

// Quien paga con Mercado Pago vende por Tiendanube o Mercado Libre: sin ninguna tienda conectada no se ofrece cobro.
async function setup({tiendanube=true}={}) {
  const {pg,driver}=await createTestDatabase();setDatabase(driver);
  await pg.query("INSERT INTO accounts (user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES ('u','o@example.invalid','Owner','Store',$1,$1,$1)",[new Date().toISOString()]);
  await database.getOrCreateSubscription('u');
  if(tiendanube)await database.saveIntegration({userId:'u',provider:'tiendanube',storeId:'123',encryptedToken:'x',iv:'y',scopes:''});
  return pg;
}
// Starter pagado con Mercado Pago y vigente.
async function payStarter(pg) {
  await database.savePendingCheckout('u',{planId:'starter',cycle:'monthly',preapprovalId:'pre-1',amount:21000,termsVersion:'t'});
  await database.applyPreapprovalStatus('u',{status:'authorized',nextPaymentDate:future(10),amount:21000});
  assert.deepEqual([(await row(pg)).status,(await row(pg)).plan_id],['active','starter']);
}

test('F9: the plan activated is the one bound to the checkout, never a preference rewritten afterwards',async()=>{
  const pg=await setup();
  await database.savePendingCheckout('u',{planId:'starter',cycle:'monthly',preapprovalId:'pre-1',amount:21000,termsVersion:'t'});
  await database.saveRequestedPlan('u','enterprise','annual','t');
  let subscription=await database.applyPreapprovalStatus('u',{status:'authorized',nextPaymentDate:future(30),amount:21000});
  assert.deepEqual([subscription.status,subscription.plan_id,subscription.billing_cycle],['active','starter','monthly'],'Starter was paid: Starter is activated');
  // Ya paga Starter: otra preferencia y una nueva lectura del pago no lo pasan a Enterprise.
  await database.saveRequestedPlan('u','enterprise','monthly','t');
  subscription=await database.applyPreapprovalStatus('u',{status:'authorized',nextPaymentDate:future(30),amount:21000});
  assert.equal(subscription.plan_id,'starter');
  await pg.close();
});

test('F35: the plain plan-save branch is refused while a checkout is pending or a paid plan is active',async()=>{
  const pg=await setup();
  await database.savePendingCheckout('u',{planId:'starter',cycle:'monthly',preapprovalId:'pre-1',amount:21000,termsVersion:'t'});
  let response=await post({planId:'enterprise',billingCycle:'monthly',acceptTerms:true});
  assert.equal(response.status,409);assert.equal((await response.json()).error,'checkout_required');
  await database.applyPreapprovalStatus('u',{status:'authorized',nextPaymentDate:future(10),amount:21000});
  response=await post({planId:'scale',billingCycle:'annual',acceptTerms:true});
  assert.equal(response.status,409);
  const saved=await row(pg);
  assert.deepEqual([saved.plan_id,saved.requested_plan_id,saved.billing_cycle],['starter',null,'monthly']);
  await pg.close();
  // Sin plan pago, guardar la preferencia sigue andando.
  const fresh=await setup();
  assert.equal((await post({planId:'growth',billingCycle:'monthly',acceptTerms:true})).status,200);
  assert.equal((await row(fresh)).requested_plan_id,'growth');
  await fresh.close();
});

test('F10: a preference saved after cancelling keeps the cancellation, and a cancelled plan expires even without the flag',async()=>{
  const pg=await setup();
  await payStarter(pg);
  await database.applyPreapprovalStatus('u',{status:'cancelled',nextPaymentDate:null});
  await database.saveRequestedPlan('u','starter','monthly','t');
  assert.equal((await row(pg)).cancel_at_period_end,true,'the cancellation stays');
  // Datos viejos con la marca borrada: igual vence al terminar el período, por el estado en el proveedor.
  await pg.query("UPDATE subscriptions SET cancel_at_period_end=FALSE");
  assert.deepEqual(await database.expireLapsedSubscriptions(7,new Date(Date.now()+5*864e5)),[],'still inside the paid period');
  assert.deepEqual(await database.expireLapsedSubscriptions(7,new Date(Date.now()+11*864e5)),['u']);
  // Lo mismo al leer la suscripción.
  await pg.query("UPDATE subscriptions SET status='active',plan_id='starter',cancel_at_period_end=FALSE,current_period_end=$1",[future(-1)]);
  const subscription=await database.getOrCreateSubscription('u');
  assert.deepEqual([subscription.status,subscription.plan_id],['free','free']);
  await pg.close();
});

test('F21: an abandoned checkout after cancelling does not keep the paid plan forever; an approved one replaces the cancellation',async()=>{
  const pg=await setup();
  await payStarter(pg);
  await database.applyPreapprovalStatus('u',{status:'cancelled',nextPaymentDate:null});
  await database.savePendingCheckout('u',{planId:'pro',cycle:'monthly',preapprovalId:'pre-2',amount:140000,termsVersion:'t'});
  let saved=await row(pg);
  assert.deepEqual([saved.status,saved.plan_id,saved.cancel_at_period_end],['active','starter',true]);
  assert.deepEqual(await database.expireLapsedSubscriptions(7,new Date(Date.now()+11*864e5)),['u']);
  await pg.close();

  const again=await setup();
  await payStarter(again);
  await database.applyPreapprovalStatus('u',{status:'cancelled',nextPaymentDate:null});
  await database.savePendingCheckout('u',{planId:'pro',cycle:'monthly',preapprovalId:'pre-2',amount:140000,termsVersion:'t'});
  await database.applyPreapprovalStatus('u',{status:'authorized',nextPaymentDate:future(40),amount:140000});
  saved=await row(again);
  assert.deepEqual([saved.status,saved.plan_id,saved.provider_status,saved.cancel_at_period_end],['active','pro','authorized',false],'paying again resumes the plan');
  await again.close();
});

test('F21: checkout on a cancelled Mercado Pago plan goes through the plan change, leaving the cancellation in place until approved',async()=>{
  const pg=await setup();
  await payStarter(pg);
  await database.applyPreapprovalStatus('u',{status:'cancelled',nextPaymentDate:null});
  const original=globalThis.fetch;
  Object.assign(process.env,{MERCADOPAGO_ACCESS_TOKEN:'TEST-fixture',RENTIA_BILLING_OPEN:'1'});
  globalThis.fetch=async(url,init={})=>{
    const href=String(url);
    if(href.includes('dolarapi.com/v1/dolares'))return Response.json([{casa:'oficial',venta:1000,compra:950}]);
    if(href.includes('dolarapi.com'))return Response.json({venta:1100});
    if(href.endsWith('/preapproval')&&init.method==='POST')return Response.json({id:'pre-2',init_point:'https://mp.example.invalid/checkout'});
    throw new Error(`unexpected ${href}`);
  };
  try {
    const response=await post({action:'checkout',planId:'pro',billingCycle:'monthly',acceptTerms:true});
    assert.equal(response.status,200);
    const saved=await row(pg);
    assert.deepEqual([saved.plan_id,saved.provider_subscription_id,saved.cancel_at_period_end,saved.pending_plan_id,saved.pending_subscription_id],['starter','pre-1',true,'pro','pre-2']);
  } finally {
    globalThis.fetch=original;
    delete process.env.MERCADOPAGO_ACCESS_TOKEN;delete process.env.RENTIA_BILLING_OPEN;
    await pg.close();
  }
});

test('Mercado Pago: an approved amount below the bound checkout amount does not activate the plan',async()=>{
  const pg=await setup();
  await database.savePendingCheckout('u',{planId:'pro',cycle:'monthly',preapprovalId:'pre-9',amount:140000,termsVersion:'t'});
  const original=globalThis.fetch;process.env.MERCADOPAGO_ACCESS_TOKEN='TEST-fixture';
  globalThis.fetch=async()=>Response.json({id:'pre-9',status:'authorized',external_reference:'u',auto_recurring:{transaction_amount:21000},next_payment_date:future(30)});
  try {
    const {syncPreapproval}=await import('../lib/billing-checkout.ts');
    await syncPreapproval('pre-9','u');
    assert.notEqual((await row(pg)).status,'active');
  } finally {
    globalThis.fetch=original;delete process.env.MERCADOPAGO_ACCESS_TOKEN;
    await pg.close();
  }
});

// Shopify simulada: el cobro, si es de prueba, si la tienda es de desarrollo y el precio del cobro.
const CHARGE='gid://shopify/AppSubscription/1';
function shopifyFixture({test=true,devStore=true,price=99}={}) {
  return async(url,init={})=>{
    const {query}=JSON.parse(init.body||'{}');
    if(/RentiaChargeStatus/.test(query))return Response.json({data:{node:{id:CHARGE,status:'ACTIVE',currentPeriodEnd:future(30),test}}});
    if(/RentiaDevStore/.test(query))return Response.json({data:{shop:{plan:{partnerDevelopment:devStore}}}});
    if(/RentiaChargePrice/.test(query))return Response.json({data:{node:{lineItems:[{plan:{pricingDetails:{price:{amount:String(price)}}}}]}}});
    throw new Error(`unexpected ${String(url)}`);
  };
}
async function shopifySetup({otherStore=false,shop='dev-store.myshopify.com'}={}) {
  const pg=await setup({tiendanube:false});
  await shopify.saveShopifyConnection('u',shop,{access:'shpat_fixture',refresh:null,expiresAt:null,refreshExpiresAt:null},'read_orders');
  if(otherStore)await database.saveIntegration({userId:'u',provider:'tiendanube',storeId:'123',encryptedToken:'x',iv:'y',scopes:''});
  await database.savePendingCheckout('u',{planId:'pro',cycle:'monthly',preapprovalId:CHARGE,amount:99,termsVersion:'t',provider:'shopify'});
  return pg;
}
async function withShopify(fixture,work) {
  const original=globalThis.fetch;globalThis.fetch=fixture;
  try{return await work();}finally{globalThis.fetch=original;}
}

test('F16: a Shopify test charge does not activate a paid plan on an account that also sells through another store',async()=>{
  const pg=await shopifySetup({otherStore:true});
  const result=await withShopify(shopifyFixture(),()=>billing.syncShopifyCharge('u',CHARGE));
  assert.equal(result?.testChargeRefused,true);
  const saved=await row(pg);
  assert.notEqual(saved.status,'active');assert.equal(saved.plan_id,'free');
  await pg.close();
});

test('F16: a test charge on a real development store with only Shopify connected works (App Store review) but stops counting once another store connects',async()=>{
  const pg=await shopifySetup();
  await withShopify(shopifyFixture(),()=>billing.syncShopifyCharge('u',CHARGE));
  let subscription=await database.getOrCreateSubscription('u');
  assert.deepEqual([subscription.status,subscription.plan_id],['active','pro']);
  await database.saveIntegration({userId:'u',provider:'mercadolibre',storeId:'77',encryptedToken:'x',iv:'y',scopes:''});
  subscription=await database.getOrCreateSubscription('u');
  assert.equal(subscription.plan_id,'free','the test-charge plan no longer covers real sales');
  await pg.close();
});

test('F16: test charges outside a real development store are refused, unless the shop is allow-listed',async()=>{
  let pg=await shopifySetup();
  await withShopify(shopifyFixture({devStore:false}),()=>billing.syncShopifyCharge('u',CHARGE));
  assert.notEqual((await row(pg)).status,'active');
  await pg.close();

  process.env.SHOPIFY_TEST_CHARGE_SHOPS='otra, dev-store';
  try {
    pg=await shopifySetup({otherStore:true});
    await withShopify(shopifyFixture({devStore:false}),()=>billing.syncShopifyCharge('u',CHARGE));
    const subscription=await database.getOrCreateSubscription('u');
    assert.deepEqual([subscription.status,subscription.plan_id],['active','pro'],'allow-listed review/test store gets the full plan');
    await pg.close();
  } finally { delete process.env.SHOPIFY_TEST_CHARGE_SHOPS; }
});

test('Shopify: a real charge whose price does not cover the bound plan is not activated; a matching one is',async()=>{
  let pg=await shopifySetup();
  await withShopify(shopifyFixture({test:false,price:15}),()=>billing.syncShopifyCharge('u',CHARGE));
  assert.notEqual((await row(pg)).status,'active');
  await pg.close();
  pg=await shopifySetup({otherStore:true});
  await withShopify(shopifyFixture({test:false,price:99}),()=>billing.syncShopifyCharge('u',CHARGE));
  const subscription=await database.getOrCreateSubscription('u');
  assert.deepEqual([subscription.status,subscription.plan_id,subscription.test_charge_sandbox],['active','pro',false]);
  await pg.close();
});

// Shopify App Store (revisión del 22/12/2026): ninguna cuenta que no venda por Tiendanube o Mercado Libre
// puede ver un cobro por fuera de Shopify.
const get=()=>endpoint.GET(new Request('https://rentia.example.invalid/api/subscription'));
test('App Store: an account with no store gets no checkout at all, and never a Mercado Pago one',async()=>{
  const pg=await setup({tiendanube:false});
  const body=await (await get()).json();
  assert.equal(body.billingProvider,'none');
  assert.equal(body.checkoutEnabled,false);
  assert.deepEqual(body.plans.map(plan=>plan.id),['free','starter','growth','pro'],'solo los planes de la ficha de Shopify');
  const refused=await post({action:'checkout',planId:'starter',billingCycle:'monthly',acceptTerms:true,payerEmail:'app.tester@shopify.example'});
  assert.equal(refused.status,403);
  assert.equal((await pg.query("SELECT COUNT(*)::int AS n FROM subscriptions WHERE user_id='u' AND provider='mercadopago'")).rows[0].n,0);
  await pg.close();
});

test('App Store: an account that came through Shopify keeps Shopify billing after its connection is erased',async()=>{
  const pg=await setup({tiendanube:false});
  await shopify.saveShopifyConnection('u','dev-store.myshopify.com',{access:'shpat_fixture',refresh:null,expiresAt:null,refreshExpiresAt:null},'read_orders');
  // Shopify pide borrar los datos de la tienda 48 h después de desinstalar: la conexión desaparece.
  await pg.query("UPDATE integrations SET status='disconnected' WHERE user_id='u'");
  await database.redactStoreCustomerData('u','shopify','dev-store.myshopify.com');
  assert.equal((await pg.query("SELECT COUNT(*)::int AS n FROM integrations WHERE user_id='u'")).rows[0].n,0);
  assert.equal((await (await get()).json()).billingProvider,'shopify');
  await pg.close();
});
