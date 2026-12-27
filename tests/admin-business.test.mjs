import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {createTestDatabase} from './helpers/postgres.mjs';

// Administración, etapa 2: resumen del negocio, cobros, ficha con notas, alargar la prueba y regalar un
// plan sin que se siga cobrando.
Object.assign(process.env,{MERCADOPAGO_ACCESS_TOKEN:'TEST-fixture'});
globalThis.__clerkUser=null;
registerHooks({resolve(specifier,context,next){
  if(specifier==='@clerk/nextjs/server')return {url:'data:text/javascript,export async function currentUser(){return globalThis.__clerkUser;}export async function clerkClient(){return {};}export async function auth(){return {};}',shortCircuit:true};
  if(specifier==='next/server')return next('next/server.js',context);
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
}});
const {setDatabase}=await import('../db/client.ts');
const database=await import('../db/database.ts');
const billingDb=await import('../db/billing.ts');
const admin=await import('../db/admin.ts');
const {businessSummary,recentMonths}=await import('../lib/admin-summary.ts');
const {giftPlan}=await import('../lib/gift-plan.ts');
const {syncPreapproval}=await import('../lib/billing-checkout.ts');
const accountsRoute=await import('../app/api/admin/accounts/route.ts');
const summaryRoute=await import('../app/api/admin/summary/route.ts');
const storeRoute=await import('../app/api/admin/store/route.ts');
const DAY=864e5;
const iso=ms=>new Date(ms).toISOString();

async function withMercadoPago(work,{fails=[]}={}) {
  const cancelled=[];const original=globalThis.fetch;
  globalThis.fetch=async(url,init={})=>{
    const id=/\/preapproval\/([^/?]+)$/.exec(String(url))?.[1];
    if(!id)throw new Error(`unexpected ${url}`);
    if(init.method==='PUT'){if(fails.includes(id))return Response.json({message:'no'},{status:500});cancelled.push(id);}
    return Response.json({id,status:'cancelled',external_reference:'u',auto_recurring:{transaction_amount:24825}});
  };
  try{return await work(cancelled);}finally{globalThis.fetch=original;}
}
async function setup() {
  const {pg,driver}=await createTestDatabase();setDatabase(driver);
  await pg.query("INSERT INTO accounts (user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES ('u','ana@tienda.com','Ana','Casa Norte',$1,$1,$1)",[iso(Date.now())]);
  await database.getOrCreateSubscription('u');
  return pg;
}
async function pay() {
  await database.savePendingCheckout('u',{planId:'growth',cycle:'monthly',preapprovalId:'pre-1',amount:24825,termsVersion:'t'});
  await database.applyPreapprovalStatus('u',{status:'authorized',nextPaymentDate:iso(Date.now()+29*DAY),amount:24825});
}

test('giving a free plan cancels every charge first, and a late notice does not undo it',async()=>{
  const pg=await setup();await pay();
  await database.savePendingPlanChange('u',{planId:'starter',cycle:'monthly',subscriptionId:'pre-2',amount:9000,termsVersion:'t',startsAt:iso(Date.now()+29*DAY)});
  await billingDb.schedulePlanChange('u',{subscriptionId:'pre-2',amount:9000});
  assert.equal(Number((await database.listAccountsForAdmin(''))[0].has_charge),1,'a scheduled downgrade still charges');
  await withMercadoPago(async cancelled=>{
    const result=await giftPlan('u','pro');
    assert.deepEqual(cancelled,['pre-2'],'the first debit was already cancelled when the downgrade was scheduled');
    assert.equal(result.canceled,true);
    await syncPreapproval('pre-2');
  });
  const row=await database.getOrCreateSubscription('u');
  assert.deepEqual([row.plan_id,row.provider,row.status,row.scheduled_subscription_id,row.pending_subscription_id],['pro','complimentary','active',null,null]);
  assert.equal(Number((await database.listAccountsForAdmin(''))[0].has_charge),0);
  await pg.close();
});

test('if the charge cannot be cancelled the plan is not given',async()=>{
  const pg=await setup();await pay();
  await withMercadoPago(()=>assert.rejects(giftPlan('u','pro'),/provider_cancel_failed/),{fails:['pre-1']});
  const row=await database.getOrCreateSubscription('u');
  assert.deepEqual([row.plan_id,row.provider,row.provider_status],['growth','mercadopago','authorized']);
  await withMercadoPago(async cancelled=>{assert.equal((await giftPlan('u','pro')).canceled,true);assert.deepEqual(cancelled,['pre-1']);});
  await pg.close();
});

test('a trial is extended from its end, or from today once it is over; never over a plan',async()=>{
  const pg=await setup();
  const before=Date.parse((await database.getOrCreateSubscription('u')).trial_ends_at);
  assert.equal(Date.parse((await admin.extendTrial('u',7)).trial_ends_at),before+7*DAY);
  await pg.query("UPDATE subscriptions SET trial_ends_at=$1",[iso(Date.now()-20*DAY)]);
  assert.equal((await database.getOrCreateSubscription('u')).status,'free');
  const now=new Date();const again=await admin.extendTrial('u',14,now);
  assert.equal(again.status,'trialing');assert.equal(Date.parse(again.trial_ends_at),now.getTime()+14*DAY);
  await pay();await assert.rejects(admin.extendTrial('u',7),/trial_not_available/);
  await database.grantComplimentaryPlan('u','pro');await assert.rejects(admin.extendTrial('u',7),/trial_not_available/);
  await pg.close();
});

test('notes and the test mark stay inside the administration',async()=>{
  const pg=await setup();
  await admin.saveAdminNote('u','  Habló por WhatsApp  ','owner@rentia');await database.setTestAccount('u',true);
  assert.equal((await admin.getStoreDetail('u')).note,'Habló por WhatsApp');
  const account=await database.getAccount('u');
  assert.equal('is_test' in account,false);assert.doesNotMatch(JSON.stringify(account),/WhatsApp/);
  await admin.saveAdminNote('u',' ','owner@rentia');assert.equal((await admin.getStoreDetail('u')).note,'');
  await pg.close();
});

test('the summary counts only customers, and a refunded charge once',()=>{
  const now=new Date('2026-12-26T15:00:00Z');
  const store=(id,extra={})=>({user_id:id,email:`${id}@tienda.com`,store_name:id,created_at:'2026-12-02T12:00:00Z',is_test:null,plan_id:'free',status:'free',billing_cycle:'monthly',provider:null,provider_status:null,trial_ends_at:null,current_period_end:null,cancel_at_period_end:false,canceled_at:null,scheduled_subscription_id:null,test_charge_sandbox:false,...extra});
  const paid={status:'active',provider:'mercadopago',provider_status:'authorized',current_period_end:'2027-01-10T00:00:00Z'};
  const charge=(id,extra={})=>({id,user_id:'a',amount:10000,currency:'ARS',status:'approved',paid_at:'2026-12-05T12:00:00Z',email:'a@tienda.com',store_name:'a',is_test:null,refunded:0,...extra});
  const result=businessSummary({now,rate:1500,stores:[
    store('a',{...paid,plan_id:'starter'}),
    store('b',{...paid,plan_id:'growth',billing_cycle:'annual',provider:'shopify',created_at:'2026-11-30T23:30:00-03:00'}),
    store('downgrade',{...paid,plan_id:'pro',provider_status:'cancelled',scheduled_subscription_id:'x'}),
    store('gone',{...paid,plan_id:'pro',provider_status:'cancelled',cancel_at_period_end:true,canceled_at:'2026-12-20T12:00:00Z'}),
    store('abandoned',{provider:'mercadopago',provider_status:'cancelled',canceled_at:'2026-12-20T12:00:00Z'}),
    store('sandbox',{...paid,plan_id:'pro',provider:'shopify',test_charge_sandbox:true}),
    store('mine',{...paid,plan_id:'pro',is_test:true}),
    store('late',{status:'past_due',provider:'mercadopago',plan_id:'starter'}),
    store('soon',{status:'trialing',trial_ends_at:'2026-12-29T12:00:00Z'}),
    store('later',{status:'trialing',trial_ends_at:'2027-01-08T12:00:00Z'}),
  ],payments:[charge('1'),charge('2',{refunded:10000}),charge('3',{status:'refunded'}),charge('4',{status:'refunded',refunded:10000}),charge('5',{status:'rejected'}),charge('6',{is_test:true}),charge('7',{paid_at:'2026-12-01T01:00:00Z'})],
  refunds:[{amount:20000,currency:'ARS',resolved_at:'2026-12-06T12:00:00Z',email:'a@tienda.com',is_test:null},{amount:99,currency:'USD',resolved_at:'2026-12-06T12:00:00Z',email:'a@tienda.com',is_test:null},{amount:5000,currency:'ARS',resolved_at:'2026-12-06T12:00:00Z',email:'a@tienda.com',is_test:true}]});
  assert.equal(result.incomeUsd,15+32.5+99);assert.equal(result.incomeArs,Math.round(146.5*1500));assert.equal(result.paying,3);
  const [december,november]=result.months;
  assert.deepEqual([december.month,december.signups,december.cancellations,december.collected,december.refunded],['2026-12',8,1,40000,30000]);
  assert.deepEqual([november.month,november.signups,november.collected],['2026-11',1,10000],'months follow the Argentine calendar');
  assert.deepEqual(result.trialsEnding.map(item=>item.user_id),['soon']);assert.deepEqual(result.rejected.map(item=>item.user_id),['late']);
  assert.deepEqual(recentMonths(new Date('2026-02-10T12:00:00Z'),4),['2026-02','2026-01','2025-12','2025-11']);
});

test('the queries behind the summary and the card match the schema, and only owners get them',async()=>{
  const pg=await setup();await pay();
  await database.recordSubscriptionPayment('u',{id:'ap-1',preapprovalId:'pre-1',amount:24825,currency:'ARS',status:'approved',date:iso(Date.now()-DAY),mpPaymentId:'mp-1'});
  const refund=await billingDb.createBillingRefund({userId:'u',provider:'mercadopago',reason:'withdrawal',subscriptionId:'pre-1',mpPaymentId:'mp-1',paidAmount:24825,refundAmount:24825,currency:'ARS',status:'pending'});
  assert.equal((await admin.listSummaryPayments(iso(Date.now()-5*DAY)))[0].refunded,0,'a refund still open is not counted');
  await billingDb.resolveBillingRefund(refund.id,{status:'done',actor:'x'});
  assert.equal((await admin.listSummaryPayments(iso(Date.now()-5*DAY)))[0].refunded,24825);
  assert.equal((await admin.listSummaryRefunds(iso(Date.now()-5*DAY)))[0].amount,24825);
  assert.equal((await admin.getStoreDetail('u')).payments[0].refunded,24825);
  const summary=businessSummary({stores:await admin.listSummaryStores(),payments:await admin.listSummaryPayments(iso(Date.now()-5*DAY)),refunds:[],rate:null});
  assert.equal(summary.paying,1);assert.equal(summary.incomeUsd,39);assert.equal(summary.incomeArs,null);
  const origin='https://rentia.example.invalid';
  assert.equal((await summaryRoute.GET()).status,403);
  assert.equal((await storeRoute.GET(new Request(`${origin}/api/admin/store?id=u`))).status,403);
  for(const body of [{action:'note',note:'x'},{action:'extend_trial',days:7},{action:'grant',planId:'pro'}])
    assert.equal((await accountsRoute.POST(new Request(`${origin}/api/admin/accounts`,{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({userId:'u',...body})}))).status,403);
  await pg.close();
});
