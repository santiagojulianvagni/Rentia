import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {createTestDatabase} from './helpers/postgres.mjs';

// 26/12/2026: Mercado Pago cobró, sus avisos se rechazaron por una clave vieja y el plan no se activó.
// El plan y el cobro se leen también directo de Mercado Pago, sin depender del aviso.
registerHooks({resolve(specifier,context,next){
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
}});
process.env.MERCADOPAGO_ACCESS_TOKEN='token-de-prueba';
const {setDatabase}=await import('../db/client.ts');
const database=await import('../db/database.ts');
const {dailyBillingMaintenance,refreshPreapproval}=await import('../lib/billing-checkout.ts');

let state;
const json=body=>new Response(JSON.stringify(body),{status:200,headers:{'content-type':'application/json'}});
globalThis.fetch=async(url)=>{
  const {pathname,searchParams,host}=new URL(String(url));
  if(host!=='api.mercadopago.com')return new Response('{}',{status:503});
  if(pathname==='/authorized_payments/search'){
    if(state.paymentsFail)return new Response('{"message":"x"}',{status:500});
    const id=searchParams.get('preapproval_id');
    return json({results:[
      {id:7001,preapproval_id:id,transaction_amount:24825,currency_id:'ARS',status:'processed',debit_date:'2026-12-27T00:18:12.000Z',payment:{id:9001,status:'approved'}},
      {id:7002,preapproval_id:id,transaction_amount:24825,currency_id:'ARS',status:'scheduled',debit_date:'2027-01-27T00:18:12.000Z'},
      {id:7003,preapproval_id:'otra',transaction_amount:1,currency_id:'ARS',status:'processed',payment:{id:9003,status:'approved'}},
    ]});
  }
  return json({id:pathname.split('/').pop(),status:state.status,external_reference:'s',next_payment_date:'2027-01-27T00:18:12.000Z',auto_recurring:{transaction_amount:24825}});
};
async function setup() {
  const {pg,driver}=await createTestDatabase();setDatabase(driver);
  for(const id of ['s','t'])await pg.query(`INSERT INTO accounts (user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES ('${id}','${id}@example.invalid','Owner','Store','2026-12-26','2026-12-26','2026-12-26')`);
  await database.getOrCreateSubscription('s');await database.getOrCreateSubscription('t');
  await database.savePendingCheckout('s',{planId:'starter',cycle:'monthly',preapprovalId:'pre1',amount:24825,termsVersion:'x'});
  return pg;
}

test('a missed notice: the plan activates and the charge is recorded once, ready to refund',async()=>{
  state={status:'authorized'};const pg=await setup();
  await refreshPreapproval('pre1','s');await refreshPreapproval('pre1','s');
  const subscription=await database.getOrCreateSubscription('s');
  assert.deepEqual([subscription.status,subscription.plan_id,subscription.provider_status],['active','starter','authorized']);
  assert.deepEqual((await database.listSubscriptionPayments('s')).map(item=>[item.id,item.amount,item.status]),[['7001',24825,'approved']]);
  assert.equal((await database.lastApprovedPayment('s','pre1')).mpPaymentId,'9001');
  await assert.rejects(refreshPreapproval('pre1','t'),/not_owned/,'another account cannot claim it');
  await pg.close();
});

test('the daily job confirms a pending payment and notices a rejected renewal',async()=>{
  state={status:'authorized'};const pg=await setup();
  assert.equal((await dailyBillingMaintenance()).checked,1);
  assert.equal((await database.getOrCreateSubscription('s')).status,'active');
  state={status:'paused'};await dailyBillingMaintenance();
  assert.equal((await database.getOrCreateSubscription('s')).status,'past_due');
  await pg.close();
});

test('not paid yet: nothing is activated; if the charges cannot be read the plan still activates',async()=>{
  state={status:'pending'};const pg=await setup();
  await refreshPreapproval('pre1','s');
  assert.notEqual((await database.getOrCreateSubscription('s')).status,'active');
  state={status:'authorized',paymentsFail:true};await refreshPreapproval('pre1','s');
  assert.equal((await database.getOrCreateSubscription('s')).status,'active');
  await pg.close();
});
