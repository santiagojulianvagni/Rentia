import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {createTestDatabase} from './helpers/postgres.mjs';
import {merchantCommissionCost} from '../lib/tiendanube-commissions.ts';
import {tiendanubeFetch,tiendanubeRetryDelay} from '../lib/tiendanube-http.ts';
import {rentiaInvitationUrl} from '../lib/invitation-url.ts';
registerHooks({resolve(specifier,context,next){
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
}});
const {setDatabase}=await import('../db/client.ts');
const db=await import('../db/database.ts');

test('historical missing commissions are revisited once per run without touching real fees or other tenants',async()=>{
  const {pg,driver}=await createTestDatabase();setDatabase(driver);
  const old='2026-09-30T14:00:00.000Z',cutoff='2026-09-30T19:00:00.000Z',checked='2026-09-30T19:00:01.000Z';
  for(const id of ['naturae','other'])await pg.query("INSERT INTO accounts (user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES ($1,$2,'Owner','Store',$3,$3,$3)",[id,`${id}@example.invalid`,old]);
  const insert=(user,id,payment,status,cost)=>pg.query("INSERT INTO orders (user_id,provider,external_order_id,currency,payment_status,status,total,source_commission_cost,source_commission_checked_at,source_created_at,synced_at) VALUES ($1,'tiendanube',$2,'ARS',$3,$4,1000,$5,$6,$6,$6)",[user,id,payment,status,cost,old]);
  for(let id=0;id<74;id++)await insert('naturae',String(id),'paid','open',id<22?100:null);
  await insert('other','other','paid','open',null);await insert('naturae','cancelled','paid','cancelled',null);await insert('naturae','unpaid','pending','open',null);await insert('naturae','free','paid','open',0);
  const visited=[];
  for(;;){
    const batch=await db.getOrdersAwaitingSourceCommission('naturae','tiendanube',20,cutoff);
    if(!batch.length)break;
    visited.push(batch.length);
    for(const row of batch)await pg.query("UPDATE orders SET source_commission_checked_at=$1 WHERE user_id='naturae' AND external_order_id=$2",[checked,row.external_order_id]);
  }
  assert.deepEqual(visited,[20,20,12]);
  assert.equal(await db.countOrdersAwaitingSourceCommission('naturae','tiendanube',cutoff),0);
  assert.equal(await db.countOrdersAwaitingSourceCommission('naturae','tiendanube','2026-09-30T20:00:00.000Z'),52);
  assert.equal((await pg.query("SELECT source_commission_checked_at AS checked FROM orders WHERE user_id='other'")).rows[0].checked,old);
  await pg.close();
});

test('real merchant costs include financing and tax but exclude consumer charges and other currencies',()=>{
  const charge=(type,value,currency='ARS')=>({type,amount:{value,currency}});
  const transaction={status:'paid',info:{merchant_charges:[charge('payment_processing_fee',3000),charge('financing_cost',700),charge('tax',576.14),charge('other',99,'USD')],consumer_charges:[charge('financing_cost',1500)]}};
  assert.equal(merchantCommissionCost([transaction],'ARS'),4276.14);
  assert.equal(merchantCommissionCost([{status:'paid',info:{merchant_charges:[]}}],'ARS'),0);
  assert.equal(merchantCommissionCost([{status:'paid',info:{}}],'ARS'),null);
  assert.equal(merchantCommissionCost([{...transaction,status:'pending'}],'ARS'),null);
});

test('rate limit pauses are bounded and a transient failure is retried',async()=>{
  const original=globalThis.fetch,calls=[];
  globalThis.fetch=async(_url,init)=>{calls.push({at:Date.now(),signal:init.signal});return new Response('{}',{status:calls.length===1?429:200,headers:{'retry-after':'1'}});};
  try{
    const response=await tiendanubeFetch('rate-test','https://example.test/orders');
    assert.equal(response.status,200);assert.equal(calls.length,2);
    assert.ok(calls[1].at-calls[0].at>=950);
    assert.ok(calls.every(call=>call.signal instanceof AbortSignal));
    assert.equal(tiendanubeRetryDelay(new Response('',{status:429,headers:{'retry-after':'99999'}})),20000);
  }finally{globalThis.fetch=original;}
});

test('concurrent requests for a store are spaced, not fired in a burst',async()=>{
  const original=globalThis.fetch,calls=[];
  globalThis.fetch=async()=>{calls.push(Date.now());return new Response('{}');};
  try{
    // Medido desde el inicio: una demora por carga solo puede atrasar un pedido, nunca adelantarlo.
    const start=Date.now();
    await Promise.all([1,2,3].map(()=>tiendanubeFetch('concurrent-test','https://example.test/orders')));
    calls.sort((x,y)=>x-y);
    assert.ok(calls[1]-start>=500,'second request waited');assert.ok(calls[2]-start>=1000,'third request waited');
  }finally{globalThis.fetch=original;}
});

test('invitation redirect points to the absolute Rentia acceptance route, not the Clerk portal',()=>{
  const url=new URL(rentiaInvitationUrl('https://rentia-ecommerce.scardullacatalina.chatgpt.site/','org_test'));
  assert.equal(url.origin,'https://rentia-ecommerce.scardullacatalina.chatgpt.site');
  assert.equal(url.pathname,'/invitacion');assert.equal(url.searchParams.get('organization_id'),'org_test');
  assert.throws(()=>rentiaInvitationUrl('/panel','org_test'));
  assert.throws(()=>rentiaInvitationUrl('http://untrusted.test','org_test'));
});
