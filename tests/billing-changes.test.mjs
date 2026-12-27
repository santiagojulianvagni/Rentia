import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {createTestDatabase} from './helpers/postgres.mjs';

// Cambios de plan con Mercado Pago: una subida rige ya y su primer cobro descuenta lo que queda del
// período; una bajada queda agendada para el vencimiento. Baja anual: meses usados a precio mensual y
// devolución pendiente de aprobación. Devoluciones y arrepentimiento desde el panel del dueño.
Object.assign(process.env,{RENTIA_PUBLIC_ORIGIN:'https://rentia.example.invalid',MERCADOPAGO_ACCESS_TOKEN:'TEST-fixture',RENTIA_BILLING_OPEN:'1'});
for(const name of ['RENTIA_BILLING_TESTERS','MERCADOPAGO_TEST','RESEND_API_KEY'])delete process.env[name];
globalThis.__clerkUser=null;
registerHooks({resolve(specifier,context,next){
  if(/\/lib\/session$/.test(specifier))return {url:'data:text/javascript,export async function getRentiaUser(){return {id:"u",role:"owner",email:"o@example.invalid",clerkUserId:"user_1"};}export function canManageRentia(){return true;}',shortCircuit:true};
  if(/\/lib\/reverification$/.test(specifier))return {url:'data:text/javascript,export async function requireRecentVerification(){return null;}',shortCircuit:true};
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
const changes=await import('../lib/billing-changes.ts');
const checkout=await import('../lib/billing-checkout.ts');
const refunds=await import('../lib/billing-refunds.ts');
const endpoint=await import('../app/api/subscription/route.ts');
const admin=await import('../app/api/admin/billing/route.ts');
const post=body=>endpoint.POST(new Request('https://rentia.example.invalid/api/subscription',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)}));
const DAY=864e5;
const iso=ms=>new Date(ms).toISOString();
const row=async pg=>(await pg.query("SELECT * FROM subscriptions WHERE user_id='u'")).rows[0];

// Mercado Pago y el dólar oficial simulados (dólar a $1000).
function fakeMercadoPago() {
  const mp={remote:{},created:[],puts:[],refunds:[],refundFails:false,nextId:1,payments:{},failPut:new Set(),emails:[]};
  mp.fetch=async(url,init={})=>{
    const href=String(url);
    if(href.includes('api.resend.com')){mp.emails.push(JSON.parse(init.body));return Response.json({id:'em-'+mp.emails.length});}
    if(href.includes('dolarapi.com/v1/dolares'))return Response.json([{casa:'oficial',venta:1000,compra:950}]);
    if(href.includes('dolarapi.com'))return Response.json({venta:1100});
    if(href.endsWith('/preapproval')&&init.method==='POST'){const body=JSON.parse(init.body);const id=`pre-new-${mp.nextId++}`;mp.created.push({id,body});return Response.json({id,init_point:'https://mp.example.invalid/checkout'});}
    const refund=/\/v1\/payments\/([^/]+)\/refunds$/.exec(href);
    if(refund){mp.refunds.push({paymentId:decodeURIComponent(refund[1]),key:new Headers(init.headers).get('x-idempotency-key'),body:JSON.parse(init.body||'{}')});return mp.refundFails?Response.json({message:'refund_not_allowed'},{status:400}):Response.json({id:99,status:'approved'});}
    const payment=/\/authorized_payments\/([^/]+)$/.exec(href);
    if(payment)return Response.json(mp.payments[decodeURIComponent(payment[1])]);
    const id=decodeURIComponent(href.split('/preapproval/')[1]||'');
    if(init.method==='PUT'&&mp.failPut.has(id))return Response.json({message:'error'},{status:500});
    if(init.method==='PUT'){const body=JSON.parse(init.body);mp.puts.push([id,body.status||body.auto_recurring?.transaction_amount]);if(mp.remote[id]){if(body.status)mp.remote[id].status=body.status;if(body.auto_recurring)mp.remote[id].amount=body.auto_recurring.transaction_amount;}return Response.json({id});}
    const item=mp.remote[id];
    if(!item)throw new Error(`unexpected ${href}`);
    return Response.json({id,status:item.status,external_reference:'u',auto_recurring:{transaction_amount:item.amount},next_payment_date:item.next??null});
  };
  return mp;
}
async function withMercadoPago(work) {
  const mp=fakeMercadoPago();const original=globalThis.fetch;globalThis.fetch=mp.fetch;
  try{return await work(mp);}finally{globalThis.fetch=original;}
}

async function setup() {
  const {pg,driver}=await createTestDatabase();setDatabase(driver);
  await pg.query("INSERT INTO accounts (user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES ('u','o@example.invalid','Owner','Store',$1,$1,$1)",[iso(Date.now()-60*DAY)]);
  await database.getOrCreateSubscription('u');
  return pg;
}
// Plan pago y vigente con Mercado Pago, con su cobro aprobado (id real del pago incluido).
async function payPlan(pg,{planId,cycle='monthly',amount,periodEnd,preapproval='pre-1'}) {
  await database.savePendingCheckout('u',{planId,cycle,preapprovalId:preapproval,amount,termsVersion:'t'});
  await database.applyPreapprovalStatus('u',{status:'authorized',nextPaymentDate:periodEnd,amount});
  await database.recordSubscriptionPayment('u',{id:`ap-${preapproval}`,preapprovalId:preapproval,amount,currency:'ARS',status:'approved',date:iso(Date.now()-DAY),mpPaymentId:`mp-${preapproval}`});
  assert.deepEqual([(await row(pg)).status,(await row(pg)).plan_id],['active',planId]);
}

test('upgrade credit: Starter paid with half the month left, upgrade to Growth 39 → first charge 39 − 7.5 (at $1000)',()=>{
  const end='2027-02-01T00:00:00.000Z';
  const start=changes.periodStartOf(end,'monthly').getTime();
  const now=new Date(start+(Date.parse(end)-start)/2);
  const credit=changes.upgradeCredit({paidArs:15000,periodEnd:end,cycle:'monthly',now});
  assert.equal(credit,7500,'half of what was paid');
  assert.equal(changes.firstChargeArs(39000,credit),31500);
  assert.equal(changes.firstChargeArs(15000,14990),15,'Mercado Pago minimum');
  assert.equal(changes.upgradeCredit({paidArs:15000,periodEnd:iso(Date.now()-DAY),cycle:'monthly'}),0,'nothing left of an ended period');
  // Subida o bajada.
  assert.equal(changes.changeKind({planId:'starter',cycle:'monthly'},{planId:'growth',cycle:'monthly'}),'upgrade');
  assert.equal(changes.changeKind({planId:'growth',cycle:'monthly'},{planId:'growth',cycle:'annual'}),'upgrade');
  assert.equal(changes.changeKind({planId:'starter',cycle:'monthly'},{planId:'pro',cycle:'annual'}),'upgrade');
  assert.equal(changes.changeKind({planId:'growth',cycle:'monthly'},{planId:'starter',cycle:'monthly'}),'downgrade');
  assert.equal(changes.changeKind({planId:'growth',cycle:'annual'},{planId:'pro',cycle:'monthly'}),'downgrade','annual to monthly always waits');
  assert.equal(changes.changeKind({planId:'pro',cycle:'monthly'},{planId:'starter',cycle:'annual'}),'downgrade');
});

test('upgrade applies as soon as Mercado Pago authorizes, with the discounted first charge, and the old debit is cancelled',async()=>{
  const pg=await setup();
  const end=Date.now()+15*DAY;
  await payPlan(pg,{planId:'starter',amount:15000,periodEnd:iso(end)});
  await withMercadoPago(async mp=>{
    const quote=await (await post({action:'quote',planId:'growth',billingCycle:'monthly'})).json();
    assert.equal(quote.change.kind,'upgrade');
    const response=await post({action:'checkout',planId:'growth',billingCycle:'monthly',acceptTerms:true});
    assert.equal(response.status,200);
    const [created]=mp.created;
    const start=changes.periodStartOf(iso(end),'monthly').getTime();
    const expected=39000-Math.round(15000*(end-Date.now())/(end-start));
    assert.ok(Math.abs(created.body.auto_recurring.transaction_amount-expected)<=2,'first charge = new plan − credit');
    assert.equal(created.body.auto_recurring.start_date,undefined,'charged right away');
    let saved=await row(pg);
    assert.deepEqual([saved.plan_id,saved.pending_plan_id,Number(saved.pending_amount),saved.pending_starts_at],['starter','growth',created.body.auto_recurring.transaction_amount,null],'the pending amount is the discounted first charge');

    const first=created.body.auto_recurring.transaction_amount;
    mp.remote['pre-1']={status:'authorized',amount:15000};
    const next=iso(Date.now()+30*DAY);
    mp.remote[created.id]={status:'authorized',amount:first,next};
    await checkout.syncPreapproval(created.id,'u');
    saved=await row(pg);
    assert.deepEqual([saved.plan_id,saved.status,saved.provider_subscription_id,Number(saved.provider_amount),saved.current_period_end],['growth','active',created.id,first,next],'current_period_end is the new next payment date');
    assert.deepEqual(mp.puts,[['pre-1','cancelled']],'the old debit is cancelled');

    // Hasta que se registra el primer cobro no se toca el monto; después vuelve al precio completo.
    await checkout.dailyBillingMaintenance();
    assert.equal(mp.puts.length,1);
    await database.recordSubscriptionPayment('u',{id:'ap-2',preapprovalId:created.id,amount:first,currency:'ARS',status:'approved',date:iso(Date.now()),mpPaymentId:'mp-2'});
    await checkout.dailyBillingMaintenance();
    assert.deepEqual(mp.puts.at(-1),[created.id,39000]);
    assert.equal(Number((await row(pg)).provider_amount),39000);
  });
  await pg.close();
});

test('downgrade is scheduled for the end of the paid period: plan unchanged, old debit cancelled, repriced with the scheduled plan, applied at the end and never expired to Gratis',async()=>{
  const pg=await setup();
  const end=iso(Date.now()+10*DAY);
  await payPlan(pg,{planId:'growth',amount:39000,periodEnd:end});
  await withMercadoPago(async mp=>{
    const quote=await (await post({action:'quote',planId:'starter',billingCycle:'monthly'})).json();
    assert.deepEqual([quote.change.kind,quote.change.startsAt,quote.change.price],['downgrade',end,15000]);
    assert.equal((await post({action:'checkout',planId:'starter',billingCycle:'monthly',acceptTerms:true})).status,200);
    const [created]=mp.created;
    assert.deepEqual([created.body.auto_recurring.start_date,created.body.auto_recurring.transaction_amount],[end,15000]);
    mp.remote['pre-1']={status:'authorized',amount:39000};
    mp.remote[created.id]={status:'authorized',amount:15000,next:end};
    await checkout.syncPreapproval(created.id,'u');
    let saved=await row(pg);
    assert.deepEqual([saved.plan_id,saved.status,saved.provider_subscription_id,saved.scheduled_plan_id,saved.scheduled_subscription_id,saved.pending_subscription_id,saved.cancel_at_period_end],['growth','active','pre-1','starter',created.id,null,false]);
    assert.deepEqual(mp.puts,[['pre-1','cancelled']],'the old debit does not renew');
    // El aviso de la baja del débito anterior no es una baja de la cuenta.
    await checkout.syncPreapproval('pre-1');
    assert.equal((await row(pg)).cancel_at_period_end,false);
    // Panel: el cambio agendado se ve.
    const view=await (await endpoint.GET(new Request('https://rentia.example.invalid/api/subscription'))).json();
    assert.deepEqual([view.subscription.planId,view.subscription.scheduledPlanId],['growth','starter']);

    // Ajuste diario: el débito agendado usa el precio de Starter, nunca el de Growth.
    await pg.query("UPDATE subscriptions SET scheduled_amount=14000");
    await checkout.dailyBillingMaintenance();
    assert.deepEqual(mp.puts.slice(1),[[created.id,15000]]);
    assert.equal(Number((await row(pg)).scheduled_amount),15000);

    // Termina el período: no pasa a Gratis, rige Starter.
    assert.deepEqual(await database.expireLapsedSubscriptions(7,new Date(Date.parse(end)+DAY)),[]);
    saved=await row(pg);
    assert.deepEqual([saved.plan_id,saved.status,saved.provider_subscription_id,saved.provider_status,saved.scheduled_plan_id,Number(saved.provider_amount)],['starter','active',created.id,'authorized',null,15000]);
    assert.equal(saved.current_period_end,changes.addMonths(end,1).toISOString());
  });
  await pg.close();

  // Lo mismo al leer la cuenta, y el primer cobro del débito agendado se encuentra y se guarda.
  const again=await setup();
  await payPlan(again,{planId:'growth',amount:39000,periodEnd:iso(Date.now()+10*DAY)});
  await database.savePendingPlanChange('u',{planId:'starter',cycle:'monthly',subscriptionId:'pre-2',amount:15000,termsVersion:'t',startsAt:iso(Date.now()+10*DAY)});
  await billingDb.schedulePlanChange('u',{subscriptionId:'pre-2'});
  await again.query("UPDATE subscriptions SET current_period_end=$1",[iso(Date.now()-1000)]);
  await withMercadoPago(async mp=>{
    mp.remote['pre-2']={status:'authorized',amount:15000,next:iso(Date.now()+30*DAY)};
    mp.payments['pay-2']={id:'pay-2',preapproval_id:'pre-2',transaction_amount:15000,currency_id:'ARS',payment:{id:777,status:'approved'},debit_date:iso(Date.now())};
    await checkout.syncAuthorizedPayment('pay-2');
  });
  const saved=await database.getOrCreateSubscription('u');
  assert.deepEqual([saved.plan_id,saved.status,saved.provider_subscription_id],['starter','active','pre-2']);
  assert.equal((await again.query("SELECT mp_payment_id FROM subscription_payments WHERE provider_payment_id='pay-2'")).rows[0].mp_payment_id,'777');
  await again.close();
});

test('cancelling cancels and clears the scheduled change and a pending change in Mercado Pago',async()=>{
  const pg=await setup();
  await payPlan(pg,{planId:'growth',amount:39000,periodEnd:iso(Date.now()+10*DAY)});
  await database.savePendingPlanChange('u',{planId:'starter',cycle:'monthly',subscriptionId:'pre-2',amount:15000,termsVersion:'t',startsAt:iso(Date.now()+10*DAY)});
  await billingDb.schedulePlanChange('u',{subscriptionId:'pre-2'});
  await database.savePendingPlanChange('u',{planId:'pro',cycle:'monthly',subscriptionId:'pre-3',amount:99000,termsVersion:'t'});
  await withMercadoPago(async mp=>{
    const response=await post({action:'cancel',confirmation:'DAR DE BAJA'});
    assert.equal(response.status,200);
    assert.deepEqual(mp.puts.map(([id])=>id).sort(),['pre-2','pre-3'],'the old debit was already cancelled');
  });
  const saved=await row(pg);
  assert.deepEqual([saved.status,saved.plan_id,saved.cancel_at_period_end,saved.scheduled_subscription_id,saved.scheduled_plan_id,saved.pending_subscription_id],['active','growth',true,null,null,null]);
  await pg.close();

  // Deshacer una bajada agendada: se cancela su débito y se borra.
  const again=await setup();
  await payPlan(again,{planId:'growth',amount:39000,periodEnd:iso(Date.now()+10*DAY)});
  await database.savePendingPlanChange('u',{planId:'starter',cycle:'monthly',subscriptionId:'pre-2',amount:15000,termsVersion:'t',startsAt:iso(Date.now()+10*DAY)});
  await billingDb.schedulePlanChange('u',{subscriptionId:'pre-2'});
  await withMercadoPago(async mp=>{
    const response=await post({action:'undo_change'});
    assert.equal(response.status,200);
    assert.deepEqual(mp.puts,[['pre-2','cancelled']]);
  });
  const undone=await row(again);
  assert.deepEqual([undone.plan_id,undone.scheduled_subscription_id],['growth',null]);
  await again.close();
});

test('annual cancellation: months used at the monthly price, refund pending owner approval and access until the end of the current month',async()=>{
  // Growth anual (USD 390, $390.000) dado de baja a los 3,5 meses: 4 meses usados, se devuelve 6/10.
  const now=new Date('2027-04-16T12:00:00.000Z');
  const quote=changes.annualCancelQuote({paid:390000,periodEnd:'2028-01-01T00:00:00.000Z',now});
  assert.deepEqual([quote.monthsUsed,quote.refund,quote.accessUntil],[4,234000,'2027-05-01T00:00:00.000Z']);
  assert.equal(changes.annualCancelQuote({paid:390000,periodEnd:'2028-01-01T00:00:00.000Z',now:new Date('2027-01-01T00:00:00.000Z')}).monthsUsed,1,'the first month counts as used');
  assert.equal(changes.annualCancelQuote({paid:390000,periodEnd:'2028-01-01T00:00:00.000Z',now:new Date('2027-11-20T00:00:00.000Z')}).refund,0);

  const pg=await setup();
  const start=Date.now()-106*DAY;
  const end=changes.addMonths(iso(start),12).toISOString();
  await payPlan(pg,{planId:'growth',cycle:'annual',amount:390000,periodEnd:end});
  await withMercadoPago(async mp=>{
    const preview=await (await post({action:'quote'})).json();
    assert.deepEqual([preview.cancel.monthsUsed,preview.cancel.refund,preview.cancel.currency],[4,234000,'ARS']);
    const response=await post({action:'cancel',confirmation:'DAR DE BAJA'});
    assert.equal(response.status,200);
    assert.match((await response.json()).message,/234\.000/);
    assert.deepEqual(mp.puts,[['pre-1','cancelled']]);
    assert.equal(mp.refunds.length,0,'no money moves without the owner');
  });
  const saved=await row(pg);
  assert.equal(saved.cancel_at_period_end,true);
  assert.equal(saved.current_period_end,changes.addMonths(changes.periodStartOf(end,'annual'),4).toISOString(),'access until the end of month 4');
  const [refund]=(await pg.query('SELECT * FROM billing_refunds')).rows;
  assert.deepEqual([refund.provider,refund.reason,refund.status,Number(refund.paid_amount),Number(refund.refund_amount),Number(refund.months_used),refund.mp_payment_id,refund.currency],['mercadopago','annual_cancel','pending',390000,234000,4,'mp-pre-1','ARS']);
  await pg.close();
});

test('owner refund action: calls the refunds endpoint with an idempotency key and marks it done, or failed with the error',async()=>{
  const pg=await setup();
  await pg.query("INSERT INTO billing_refunds (user_id,provider,reason,subscription_id,mp_payment_id,paid_amount,refund_amount,currency,months_used,status,created_at) VALUES ('u','mercadopago','annual_cancel','pre-1','mp-1',390000,234000,'ARS',4,'pending',$1),('u','mercadopago','annual_cancel','pre-1','mp-2',390000,156000,'ARS',6,'pending',$1)",[iso(Date.now())]);
  const [a,b]=(await billingDb.listOpenBillingRefunds()).map(item=>item.id);
  await withMercadoPago(async mp=>{
    let result=await refunds.executeRefund(a,'owner@rentia');
    assert.deepEqual(mp.refunds,[{paymentId:'mp-1',key:`rentia-refund-${a}`,body:{amount:234000}}]);
    assert.deepEqual([result.status,result.resolved_by,Boolean(result.resolved_at)],['done','owner@rentia',true]);
    mp.refundFails=true;
    result=await refunds.executeRefund(b,'owner@rentia');
    assert.equal(result.status,'failed');assert.match(result.error,/refund_not_allowed/);
    assert.deepEqual((await billingDb.listOpenBillingRefunds()).map(item=>item.id),[b],'a failed refund stays open');
    result=await refunds.markRefundManual(b,'owner@rentia');
    assert.deepEqual([result.status,Boolean(result.resolved_at)],['manual',true]);
    await assert.rejects(refunds.executeRefund(a,'owner@rentia'),/already_resolved/);
  });
  // La API solo responde a los dueños.
  globalThis.__clerkUser={primaryEmailAddressId:'e1',emailAddresses:[{id:'e1',emailAddress:'someone@example.invalid',verification:{status:'verified'}}]};
  assert.equal((await admin.GET()).status,403);
  assert.equal((await admin.POST(new Request('https://rentia.example.invalid/api/admin/billing',{method:'POST',headers:{origin:'https://rentia.example.invalid','content-type':'application/json'},body:JSON.stringify({action:'refund',id:a})}))).status,403);
  globalThis.__clerkUser=null;
  await pg.close();
});

test('resolving a withdrawal cancels the plan now, refunds the last charge in full and marks it resolved',async()=>{
  const pg=await setup();
  await payPlan(pg,{planId:'growth',amount:39000,periodEnd:iso(Date.now()+25*DAY)});
  await database.createWithdrawalRequest({code:'ARR-TEST1234',name:'Owner',email:'o@example.invalid',store:'Store',reason:null,ipHash:null});
  const [withdrawal]=await billingDb.listOpenWithdrawals();
  assert.equal(withdrawal.user_id,'u');
  await withMercadoPago(async mp=>{
    const result=await refunds.resolveWithdrawalRequest(withdrawal.id,'owner@rentia');
    assert.deepEqual(mp.puts,[['pre-1','cancelled']]);
    assert.deepEqual(mp.refunds,[{paymentId:'mp-pre-1',key:`rentia-refund-${result.refund.id}`,body:{}}],'full refund');
    assert.deepEqual([result.refund.reason,result.refund.status,result.refund.refund_amount,result.withdrawal.status,Boolean(result.withdrawal.resolved_at)],['withdrawal','done',39000,'resolved',true]);
  });
  const saved=await row(pg);
  assert.deepEqual([saved.status,saved.plan_id,saved.provider_status],['free','free','cancelled']);
  assert.deepEqual(await billingDb.listOpenWithdrawals(),[]);
  await pg.close();
});

test('withdrawal with Shopify billing never refunds an old Mercado Pago charge; the Shopify period is refunded by hand',async()=>{
  const pg=await setup();
  // Pagó con Mercado Pago hace meses y hoy paga por Shopify.
  await database.recordSubscriptionPayment('u',{id:'ap-old',preapprovalId:'pre-old',amount:39000,currency:'ARS',status:'approved',date:iso(Date.now()-90*DAY),mpPaymentId:'mp-old'});
  await pg.query("UPDATE subscriptions SET provider='shopify',status='active',plan_id='growth',billing_cycle='monthly',provider_subscription_id='gid://shopify/AppSubscription/1',provider_status='cancelled',provider_amount=39,current_period_end=$1",[iso(Date.now()+27*DAY)]);
  await database.createWithdrawalRequest({code:'ARR-SHOP0001',name:'Owner',email:'o@example.invalid',store:'Store',reason:null,ipHash:null});
  const [withdrawal]=await billingDb.listOpenWithdrawals();
  const preview=await refunds.withdrawalRefunds(withdrawal);
  assert.deepEqual(preview.items.map(item=>[item.provider,item.amount,item.currency]),[['shopify',39,'USD']]);
  await withMercadoPago(async mp=>{
    const result=await refunds.resolveWithdrawalRequest(withdrawal.id,'owner@rentia');
    assert.deepEqual(mp.refunds,[],'no Mercado Pago refund');
    assert.deepEqual(result.refunds.map(item=>[item.provider,item.status,item.refund_amount,item.mp_payment_id]),[['shopify','manual',39,null]]);
  });
  assert.equal((await row(pg)).plan_id,'free');
  await pg.close();
});

test('withdrawal on a renewal or an old charge refunds nothing from here, and a request can be closed without changes',async()=>{
  const pg=await setup();
  await payPlan(pg,{planId:'growth',amount:39000,periodEnd:iso(Date.now()+29*DAY)});
  // El débito tiene un cobro de hace 40 días: el de ayer es una renovación.
  await database.recordSubscriptionPayment('u',{id:'ap-first',preapprovalId:'pre-1',amount:38000,currency:'ARS',status:'approved',date:iso(Date.now()-40*DAY),mpPaymentId:'mp-first'});
  await database.createWithdrawalRequest({code:'ARR-OLD00001',name:'Owner',email:'o@example.invalid',store:null,reason:null,ipHash:null});
  const [withdrawal]=await billingDb.listOpenWithdrawals();
  const preview=await refunds.withdrawalRefunds(withdrawal);
  assert.deepEqual([preview.items.length,preview.older?.amount],[0,39000]);
  const closed=await refunds.closeWithdrawalRequest(withdrawal.id);
  assert.deepEqual([closed.withdrawal.status,Boolean(closed.withdrawal.resolved_at),closed.refund],['closed',true,null]);
  assert.deepEqual([(await row(pg)).status,(await row(pg)).plan_id],['active','growth'],'the plan is untouched');
  await assert.rejects(refunds.resolveWithdrawalRequest(withdrawal.id,'owner@rentia'),/already_resolved/);
  await pg.close();
});

test('the panel offers the 10-day refund only when there is a charge to refund and no open request',async()=>{
  const pg=await setup();
  assert.equal(await refunds.withdrawalState(await row(pg)),null,'nothing was charged');
  await payPlan(pg,{planId:'growth',amount:39000,periodEnd:iso(Date.now()+29*DAY)});
  assert.equal(await refunds.withdrawalState(await row(pg)),'available');
  await database.cancelSubscription('u','user_1');
  assert.equal(await refunds.withdrawalState(await row(pg)),'available','still available after cancelling');
  await database.createWithdrawalRequest({code:'ARR-PANEL001',name:'Owner',email:'o@example.invalid',store:null,reason:null,ipHash:null});
  assert.equal(await refunds.withdrawalState(await row(pg)),'requested');
  // Con un cobro anterior al plazo, el último es una renovación: no se ofrece.
  await database.recordSubscriptionPayment('u',{id:'ap-first',preapprovalId:'pre-1',amount:38000,currency:'ARS',status:'approved',date:iso(Date.now()-40*DAY),mpPaymentId:'mp-first'});
  assert.equal(await refunds.withdrawalState(await row(pg)),null);
  await pg.close();
});

test('withdrawal after an annual cancellation refunds the payment in full once and voids the open annual refund',async()=>{
  const pg=await setup();
  await payPlan(pg,{planId:'growth',cycle:'annual',amount:390000,periodEnd:changes.addMonths(iso(Date.now()-5*DAY),12).toISOString()});
  await withMercadoPago(async mp=>{
    assert.equal((await post({action:'cancel',confirmation:'DAR DE BAJA'})).status,200);
    const [annual]=await billingDb.listOpenBillingRefunds();
    assert.deepEqual([annual.reason,annual.refund_amount],['annual_cancel',351000]);
    await database.createWithdrawalRequest({code:'ARR-ANNUAL01',name:'Owner',email:'o@example.invalid',store:null,reason:null,ipHash:null});
    const [withdrawal]=await billingDb.listOpenWithdrawals();
    const result=await refunds.resolveWithdrawalRequest(withdrawal.id,'owner@rentia');
    assert.deepEqual(mp.refunds.map(item=>[item.paymentId,item.body]),[['mp-pre-1',{}]],'one full refund');
    assert.deepEqual([result.refund.reason,result.refund.status,result.refund.refund_amount],['withdrawal','done',390000]);
    assert.deepEqual(await billingDb.listOpenBillingRefunds(),[],'the annual refund is voided');
    assert.equal((await billingDb.getBillingRefund(annual.id)).status,'cancelled');
  });
  await pg.close();
});

test('annual refund stays available after the debit stops renewing, once per payment, even with two cancels at once; then no upgrade credit',async()=>{
  const pg=await setup();
  const end=changes.addMonths(iso(Date.now()-106*DAY),12).toISOString();
  await payPlan(pg,{planId:'growth',cycle:'annual',amount:390000,periodEnd:end});
  await database.savePendingPlanChange('u',{planId:'starter',cycle:'monthly',subscriptionId:'pre-2',amount:15000,termsVersion:'t',startsAt:end});
  await billingDb.schedulePlanChange('u',{subscriptionId:'pre-2'});
  await withMercadoPago(async()=>{
    assert.equal((await post({action:'undo_change'})).status,200);
    assert.equal((await row(pg)).cancel_at_period_end,true);
    const view=await (await endpoint.GET(new Request('https://rentia.example.invalid/api/subscription'))).json();
    assert.equal(view.annualRefund,true,'the panel still offers the cancellation with refund');
    assert.equal((await (await post({action:'quote'})).json()).cancel.refund,234000);
    const responses=await Promise.all([post({action:'cancel',confirmation:'DAR DE BAJA'}),post({action:'cancel',confirmation:'DAR DE BAJA'})]);
    assert.deepEqual(responses.map(response=>response.status),[200,200]);
  });
  const rows=(await pg.query('SELECT reason,refund_amount FROM billing_refunds')).rows;
  assert.deepEqual(rows.map(item=>[item.reason,Number(item.refund_amount)]),[['annual_cancel',234000]],'a single refund row');
  await withMercadoPago(async()=>{
    assert.equal((await (await endpoint.GET(new Request('https://rentia.example.invalid/api/subscription'))).json()).annualRefund,false);
    assert.equal((await (await post({action:'quote'})).json()).cancel,null);
    const quote=await (await post({action:'quote',planId:'pro',billingCycle:'annual'})).json();
    assert.deepEqual([quote.change.kind,quote.change.credit],['upgrade',0],'no credit on a refunded payment');
  });
  await pg.close();
});

test('no upgrade credit for a period that was never charged',async()=>{
  const pg=await setup();
  await database.savePendingCheckout('u',{planId:'starter',cycle:'monthly',preapprovalId:'pre-1',amount:15000,termsVersion:'t'});
  await database.applyPreapprovalStatus('u',{status:'authorized',nextPaymentDate:iso(Date.now()+20*DAY),amount:15000});
  await withMercadoPago(async()=>{
    let quote=await (await post({action:'quote',planId:'growth',billingCycle:'monthly'})).json();
    assert.deepEqual([quote.change.credit,quote.change.firstCharge],[0,39000],'no approved charge on the current debit');
    // Un cobro de un período anterior tampoco cuenta.
    await database.recordSubscriptionPayment('u',{id:'ap-prev',preapprovalId:'pre-1',amount:15000,currency:'ARS',status:'approved',date:iso(Date.now()-45*DAY),mpPaymentId:'mp-prev'});
    quote=await (await post({action:'quote',planId:'growth',billingCycle:'monthly'})).json();
    assert.equal(quote.change.credit,0);
    await database.recordSubscriptionPayment('u',{id:'ap-now',preapprovalId:'pre-1',amount:15000,currency:'ARS',status:'approved',date:iso(Date.now()-10*DAY),mpPaymentId:'mp-now'});
    quote=await (await post({action:'quote',planId:'growth',billingCycle:'monthly'})).json();
    assert.ok(quote.change.credit>0,'a charge of the current period counts');
  });
  await pg.close();
});

test('a new plan change is not applied while the scheduled downgrade debit cannot be cancelled',async()=>{
  const pg=await setup();
  const end=iso(Date.now()+10*DAY);
  await payPlan(pg,{planId:'growth',amount:39000,periodEnd:end});
  await database.savePendingPlanChange('u',{planId:'starter',cycle:'monthly',subscriptionId:'pre-2',amount:15000,termsVersion:'t',startsAt:end});
  await billingDb.schedulePlanChange('u',{subscriptionId:'pre-2'});
  await database.savePendingPlanChange('u',{planId:'pro',cycle:'monthly',subscriptionId:'pre-3',amount:99000,termsVersion:'t'});
  await withMercadoPago(async mp=>{
    mp.remote['pre-3']={status:'authorized',amount:99000,next:iso(Date.now()+30*DAY)};
    mp.failPut.add('pre-2');
    assert.equal(await checkout.syncPreapproval('pre-3','u'),null);
    let saved=await row(pg);
    assert.deepEqual([saved.plan_id,saved.scheduled_subscription_id,saved.pending_subscription_id],['growth','pre-2','pre-3'],'nothing changed');
    mp.failPut.clear();
    await checkout.syncPreapproval('pre-3','u');
    saved=await row(pg);
    assert.deepEqual([saved.plan_id,saved.provider_subscription_id,saved.scheduled_subscription_id],['pro','pre-3',null]);
  });
  await pg.close();
});

test('a downgrade authorized after the current plan renewed is scheduled; a renewal drops a stale unauthorized downgrade',async()=>{
  const pg=await setup();
  await payPlan(pg,{planId:'growth',amount:39000,periodEnd:iso(Date.now()+29*DAY)});
  await database.savePendingPlanChange('u',{planId:'starter',cycle:'monthly',subscriptionId:'pre-2',amount:15000,termsVersion:'t',startsAt:iso(Date.now()-3600000)});
  await withMercadoPago(async mp=>{
    mp.remote['pre-1']={status:'authorized',amount:39000};
    mp.remote['pre-2']={status:'authorized',amount:15000,next:iso(Date.now()+29*DAY)};
    await checkout.syncPreapproval('pre-2','u');
    const saved=await row(pg);
    assert.deepEqual([saved.plan_id,saved.provider_subscription_id,saved.scheduled_subscription_id],['growth','pre-1','pre-2'],'the paid period is kept');
  });
  await pg.close();

  const again=await setup();
  await payPlan(again,{planId:'growth',amount:39000,periodEnd:iso(Date.now()+DAY)});
  await database.savePendingPlanChange('u',{planId:'starter',cycle:'monthly',subscriptionId:'pre-2',amount:15000,termsVersion:'t',startsAt:iso(Date.now()+DAY)});
  await withMercadoPago(async mp=>{
    mp.remote['pre-1']={status:'authorized',amount:39000,next:iso(Date.now()+31*DAY)};
    mp.payments['pay-r']={id:'pay-r',preapproval_id:'pre-1',transaction_amount:39000,currency_id:'ARS',payment:{id:555,status:'approved'},debit_date:iso(Date.now())};
    await checkout.syncAuthorizedPayment('pay-r');
    assert.deepEqual(mp.puts,[['pre-2','cancelled']]);
  });
  assert.equal((await row(again)).pending_subscription_id,null);
  await again.close();
});

test('after an upgrade, returning to the full price is not a price increase; a real rise still emails',async()=>{
  const pg=await setup();
  await pg.query("UPDATE accounts SET email='o@example.com' WHERE user_id='u'");
  process.env.RESEND_API_KEY='re_test';
  try {
    await payPlan(pg,{planId:'starter',amount:15000,periodEnd:iso(Date.now()+15*DAY)});
    await withMercadoPago(async mp=>{
      assert.equal((await post({action:'checkout',planId:'growth',billingCycle:'monthly',acceptTerms:true})).status,200);
      const [created]=mp.created;const first=created.body.auto_recurring.transaction_amount;
      mp.remote['pre-1']={status:'authorized',amount:15000};
      mp.remote[created.id]={status:'authorized',amount:first,next:iso(Date.now()+30*DAY)};
      await checkout.syncPreapproval(created.id,'u');
      assert.equal(Number((await row(pg)).checkout_list_amount),39000);
      await database.recordSubscriptionPayment('u',{id:'ap-2',preapprovalId:created.id,amount:first,currency:'ARS',status:'approved',date:iso(Date.now()),mpPaymentId:'mp-2'});
      const priceMails=()=>mp.emails.filter(mail=>/dólar/i.test(mail.subject||''));
      await checkout.dailyBillingMaintenance();
      assert.equal(Number((await row(pg)).provider_amount),39000);
      // Al día siguiente vuelve a ajustarse (el dólar se movió): sigue sin ser una suba.
      await pg.query('UPDATE subscriptions SET provider_amount=36000');mp.remote[created.id].amount=36000;
      await checkout.dailyBillingMaintenance();
      assert.equal(priceMails().length,0,'no false price-increase email');
      assert.equal((await pg.query("SELECT count(*)::int AS n FROM email_log WHERE kind='price_increase'")).rows[0].n,0);
      // Una suba real (más de 10 % sobre el precio completo de entonces) sí avisa.
      await pg.query('UPDATE subscriptions SET provider_amount=30000,checkout_list_amount=30000');mp.remote[created.id].amount=30000;
      await checkout.dailyBillingMaintenance();
      assert.equal((await pg.query("SELECT count(*)::int AS n FROM email_log WHERE kind='price_increase'")).rows[0].n,1);
    });
  } finally { delete process.env.RESEND_API_KEY; }
  await pg.close();
});

test('uninstalling the Shopify app on an annual plan is an annual cancellation with its refund (by hand)',async()=>{
  const pg=await setup();
  const end=changes.addMonths(iso(Date.now()-40*DAY),12).toISOString();
  await pg.query("UPDATE subscriptions SET provider='shopify',status='active',plan_id='growth',billing_cycle='annual',provider_subscription_id='gid://shopify/AppSubscription/9',provider_status='authorized',provider_amount=390,current_period_end=$1",[end]);
  const shopifyBilling=await import('../lib/shopify-billing.ts');
  await shopifyBilling.shopifyUninstalledBilling('u');
  const saved=await row(pg);
  assert.deepEqual([saved.provider_status,saved.cancel_at_period_end],['cancelled',true]);
  assert.equal(saved.current_period_end,changes.addMonths(changes.periodStartOf(end,'annual'),2).toISOString(),'access until the end of month 2');
  const rows=(await pg.query('SELECT provider,reason,status,refund_amount,currency FROM billing_refunds')).rows;
  assert.deepEqual(rows.map(item=>[item.provider,item.reason,item.status,Number(item.refund_amount),item.currency]),[['shopify','annual_cancel','manual',312,'USD']]);
  // Un segundo aviso de desinstalación no crea otra devolución.
  await pg.query("UPDATE subscriptions SET provider_status='authorized'");
  await shopifyBilling.shopifyUninstalledBilling('u');
  assert.equal((await pg.query('SELECT count(*)::int AS n FROM billing_refunds')).rows[0].n,1);
  await pg.close();
});
