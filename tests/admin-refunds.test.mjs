import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {createTestDatabase} from './helpers/postgres.mjs';

// Administración: el cliente recibe el aviso cuando su devolución está hecha, queda un historial, y las
// cuentas de prueba no se mezclan con los clientes.
Object.assign(process.env,{MERCADOPAGO_ACCESS_TOKEN:'TEST-fixture',RESEND_API_KEY:'re_fixture'});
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
const refunds=await import('../lib/billing-refunds.ts');
const {isTestAccount}=await import('../lib/test-accounts.ts');
const templates=await import('../lib/email/templates.ts');
const {translateEmail}=await import('../lib/email/translate.ts');
const accounts=await import('../app/api/admin/accounts/route.ts');
const DAY=864e5;
const iso=ms=>new Date(ms).toISOString();

async function withProviders(work) {
  const seen={emails:[],refunds:0,refundFails:false};const original=globalThis.fetch;
  globalThis.fetch=async(url,init={})=>{
    const href=String(url);
    if(href.includes('api.resend.com')){seen.emails.push(JSON.parse(init.body));return Response.json({id:`em-${seen.emails.length}`});}
    if(/\/v1\/payments\/[^/]+\/refunds$/.test(href)){seen.refunds++;return seen.refundFails?Response.json({message:'refund_not_allowed'},{status:400}):Response.json({id:9,status:'approved'});}
    if(href.includes('/preapproval/'))return Response.json({id:'pre-1',status:'cancelled'});
    throw new Error(`unexpected ${href}`);
  };
  try{return await work(seen);}finally{globalThis.fetch=original;}
}
async function setup({paid=true}={}) {
  const {pg,driver}=await createTestDatabase();setDatabase(driver);
  await pg.query("INSERT INTO accounts (user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES ('u','ana@tienda.com','Ana','Casa Norte',$1,$1,$1)",[iso(Date.now()-60*DAY)]);
  await database.getOrCreateSubscription('u');
  if(paid) {
    await database.savePendingCheckout('u',{planId:'starter',cycle:'monthly',preapprovalId:'pre-1',amount:24825,termsVersion:'t'});
    await database.applyPreapprovalStatus('u',{status:'authorized',nextPaymentDate:iso(Date.now()+29*DAY),amount:24825});
    await database.recordSubscriptionPayment('u',{id:'ap-1',preapprovalId:'pre-1',amount:24825,currency:'ARS',status:'approved',date:iso(Date.now()-DAY),mpPaymentId:'mp-1'});
  }
  await database.createWithdrawalRequest({code:'ARR-MAIL0001',name:'Ana',email:'ana@tienda.com',store:null,reason:null,ipHash:null});
  const [withdrawal]=await billingDb.listOpenWithdrawals();
  return {pg,withdrawal};
}

test('resolving a withdrawal tells the customer once, with the amount, and leaves it in the history',async()=>{
  const {pg,withdrawal}=await setup();
  await withProviders(async seen=>{
    const result=await refunds.resolveWithdrawalRequest(withdrawal.id,'owner@rentia');
    assert.equal(result.emailed,true);assert.equal(seen.refunds,1);
    assert.equal(seen.emails.length,1,'a single mail: the refund is inside it');
    assert.deepEqual(seen.emails[0].to,['ana@tienda.com']);
    assert.match(seen.emails[0].subject,/ARR-MAIL0001/);assert.match(seen.emails[0].text,/Te devolvimos \$ 24\.825/);assert.match(seen.emails[0].text,/plan Gratis/);
  });
  const history=await billingDb.listRefundHistory();
  assert.deepEqual(history.map(item=>[item.reason,item.status,item.code,item.store_name,item.amount,item.resolved_by]),[['withdrawal','done','ARR-MAIL0001','Casa Norte',24825,'owner@rentia']]);
  await pg.close();
});

test('a refund Mercado Pago rejects is announced as pending, and as done when it is finally made',async()=>{
  const {pg,withdrawal}=await setup();
  await withProviders(async seen=>{
    seen.refundFails=true;
    const result=await refunds.resolveWithdrawalRequest(withdrawal.id,'owner@rentia');
    assert.equal(result.refund.status,'failed');
    assert.match(seen.emails[0].text,/Falta devolverte \$ 24\.825/);assert.doesNotMatch(seen.emails[0].text,/Te devolvimos/);
    assert.deepEqual(await billingDb.listRefundHistory(),[],'still open');
    const done=await refunds.markRefundManual(result.refund.id,'owner@rentia');
    assert.equal(done.emailed,true);
    assert.equal(seen.emails.length,2);assert.match(seen.emails[1].subject,/Te devolvimos \$ 24\.825/);assert.match(seen.emails[1].text,/a mano/);
  });
  assert.deepEqual((await billingDb.listRefundHistory()).map(item=>item.status),['manual']);
  await pg.close();
});

test('without a charge the mail says so; closing without changes sends nothing and stays in the history',async()=>{
  let {pg,withdrawal}=await setup({paid:false});
  await withProviders(async seen=>{
    await refunds.resolveWithdrawalRequest(withdrawal.id,'owner@rentia');
    assert.equal(seen.refunds,0);assert.match(seen.emails[0].text,/No encontramos un cobro para devolver/);
  });
  assert.deepEqual((await billingDb.listRefundHistory()).map(item=>[item.status,item.amount]),[['no_refund',null]]);
  await pg.close();
  ({pg,withdrawal}=await setup());
  await withProviders(async seen=>{await refunds.closeWithdrawalRequest(withdrawal.id);assert.deepEqual(seen.emails,[]);});
  assert.deepEqual((await billingDb.listRefundHistory()).map(item=>item.status),['closed']);
  await pg.close();
});

test('test accounts are recognized by email, and what an owner marks wins',async()=>{
  assert.equal(isTestAccount({email:'app.tester@shopify.com'}),true);
  assert.equal(isTestAccount({email:'hola+video@rentiaapp.com'}),true);
  assert.equal(isTestAccount({email:'ana@tienda.com',is_test:null}),false);
  assert.equal(isTestAccount({email:'ana+compras@tienda.com'}),false,'an alias of a customer is a customer');
  assert.equal(isTestAccount({email:'ana@notshopify.com'}),false);
  assert.equal(isTestAccount({email:'app.tester@shopify.com',is_test:0}),false);
  const {pg}=await setup();
  const find=async()=>(await database.listAccountsForAdmin('')).find(row=>row.user_id==='u');
  assert.equal((await find()).is_test,null);
  await database.setTestAccount('u',true);assert.equal(isTestAccount(await find()),true);
  await database.setTestAccount('u',false);assert.equal(isTestAccount(await find()),false);
  await database.cancelSubscription('u','user_1');
  assert.equal(Boolean((await find()).cancel_at_period_end),true,'the list knows the store cancelled');
  // Solo un dueño puede marcar cuentas.
  globalThis.__clerkUser={primaryEmailAddressId:'e1',emailAddresses:[{id:'e1',emailAddress:'someone@example.invalid',verification:{status:'verified'}}]};
  const response=await accounts.POST(new Request('https://rentia.example.invalid/api/admin/accounts',{method:'POST',headers:{origin:'https://rentia.example.invalid','content-type':'application/json'},body:JSON.stringify({userId:'u',action:'test',test:true})}));
  assert.equal(response.status,403);assert.equal(isTestAccount(await find()),false);
  globalThis.__clerkUser=null;
  await pg.close();
});

test('the new mails are fully translated',()=>{
  const mails=[
    templates.withdrawalResolvedEmail({ownerName:'Ana',storeName:'Casa',code:'ARR-1',refund:{amount:24825,currency:'ARS',done:true}}),
    templates.withdrawalResolvedEmail({ownerName:'Ana',storeName:'Casa',code:'ARR-1',refund:{amount:39,currency:'USD',done:false}}),
    templates.withdrawalResolvedEmail({ownerName:'Ana',storeName:'Casa',code:'ARR-1',refund:null}),
    templates.refundDoneEmail({ownerName:'Ana',storeName:'Casa',amount:39,currency:'USD',provider:'shopify',manual:true}),
    templates.refundDoneEmail({ownerName:'Ana',storeName:'Casa',amount:24825,currency:'ARS',provider:'mercadopago',manual:true}),
  ];
  for(const mail of mails)for(const lang of ['en','pt']) {
    const out=translateEmail(mail,lang);
    assert.notEqual(out.subject,mail.subject);
    assert.doesNotMatch(`${out.subject}\n${out.text}`,/devolvimos {0,1}\$|Falta devolverte|respondé|quedó|mandamos|mail con tu|Resolvimos/,lang);
  }
});
