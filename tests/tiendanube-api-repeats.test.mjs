import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {createTestDatabase} from './helpers/postgres.mjs';
import {nextCommissionCheck} from '../lib/commission-retries.ts';

// Tiendanube (homologación, 4/12/2026): Rentia pedía el mismo pedido una y otra vez. Desde el 28/12/2026 las
// consultas siguen siendo pocas pero espaciadas: Pago Nube puede informar el cargo días después de la venta.
registerHooks({resolve(specifier,context,next){
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
}});
const {tiendanubeSyncDue,TIENDANUBE_SAFETY_SYNC_MS}=await import('../lib/connection-health.ts');
const {setDatabase}=await import('../db/client.ts');
const db=await import('../db/database.ts');
const HOUR=60*60*1000,DAY=24*HOUR;
const iso=ms=>new Date(ms).toISOString();
async function ordersDb() {
  const {pg,driver}=await createTestDatabase();setDatabase(driver);
  await pg.query("INSERT INTO accounts (user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES ('u','u@example.invalid','Owner','Store',$1,$1,$1)",[iso(0)]);
  const add=(id,{created,method='pago-nube',cost=null,type='credit_card',installments=1,total=1000,payment='paid'})=>pg.query("INSERT INTO orders (user_id,provider,external_order_id,currency,status,payment_status,payment_method,payment_type,payment_installments,total,source_commission_cost,source_created_at,synced_at) VALUES ('u','tiendanube',$1,'ARS','open',$2,$3,$4,$5,$6,$7,$8,$8)",[id,payment,method,type,installments,total,cost,iso(created)]);
  const row=async id=>(await pg.query('SELECT * FROM orders WHERE external_order_id=$1',[id])).rows[0];
  // Una pasada cada 6 horas (tarea diaria y panel). Devuelve en qué horas se consultó la orden.
  const run=async(from,days,first=0)=>{const asked=[];for(let step=first;step<days*4;step++){const now=from+step*6*HOUR;for(const order of await db.getOrdersAwaitingSourceCommission('u','tiendanube',20,iso(now))){asked.push(step*6);await db.recordSourceCommissionMiss('u','tiendanube',order.external_order_id,{now});}}return asked;};
  return {pg,add,row,run};
}

test('an order without a reported charge is asked a few spaced times over three weeks and then never again',async()=>{
  const {pg,add,row,run}=await ordersDb(),start=Date.parse('2026-12-04T12:00:00.000Z');
  await add('new',{created:start-60_000});await add('wire',{created:start-60_000,method:'Transferencia bancaria'});
  const asked=await run(start,40);
  assert.deepEqual(asked,[0,0,6,6,30,30,102,270,510]);
  assert.equal((await row('new')).source_commission_attempts,6);assert.equal((await row('new')).source_commission_final,true);
  assert.equal((await row('wire')).source_commission_attempts,3);assert.equal((await row('wire')).source_commission_final,true);
  assert.equal(await db.countOrdersAwaitingSourceCommission('u','tiendanube'),0);
  await pg.close();
});

test('an old order is closed after a single check and an imported charge is never asked again',async()=>{
  const {pg,add,row}=await ordersDb(),now=Date.parse('2026-12-04T12:00:00.000Z');
  await add('old',{created:now-45*DAY});await add('charged',{created:now-60_000,cost:120});
  await db.recordSourceCommissionMiss('u','tiendanube','old',{now});
  assert.equal((await row('old')).source_commission_final,true);
  assert.deepEqual(await db.getOrdersAwaitingSourceCommission('u','tiendanube',20,iso(now+365*DAY)),[]);
  await pg.close();
});

test('a sale paid weeks after it was created keeps all its retries from the moment it was paid',async()=>{
  const {pg,add,row,run}=await ordersDb(),paidAt=Date.parse('2026-12-04T12:00:00.000Z');
  await add('late',{created:paidAt-29*DAY});
  await db.recordSourceCommissionMiss('u','tiendanube','late',{now:paidAt,livePayment:true});
  assert.deepEqual(await run(paidAt,40,1),[6,30,102,270,510]);
  assert.equal((await row('late')).source_commission_paid_seen_at,iso(paidAt));
  await pg.close();
});

test('events that arrive together for one sale ask for its payment only once, and later events respect the wait',async()=>{
  const {pg,add}=await ordersDb(),now=Date.parse('2026-12-04T11:12:03.000Z');
  await add('2140975960',{created:now});
  const claimed=[];
  // order/created, order/paid and order/updated within two seconds, then fulfillment updates.
  for(const offset of [0,1100,1600,34*60_000,97*60_000,124*60_000])if(await db.claimSourceCommissionCheck('u','tiendanube','2140975960',6*HOUR,now+offset))claimed.push(offset);
  assert.deepEqual(claimed,[0]);
  await db.recordSourceCommissionMiss('u','tiendanube','2140975960',{now,livePayment:true});
  await db.recordSourceCommissionMiss('u','tiendanube','2140975960',{now:now+6*HOUR});
  assert.equal(await db.claimSourceCommissionCheck('u','tiendanube','2140975960',6*HOUR,now+20*HOUR),false,'todavía no pasó un día');
  assert.equal(await db.claimSourceCommissionCheck('u','tiendanube','2140975960',6*HOUR,now+31*HOUR),true);
  await pg.close();
});

test('the wait before each check depends on the payment method and on how old the sale is',()=>{
  const now=Date.parse('2026-12-20T00:00:00.000Z'),at=(attempts,over={})=>nextCommissionCheck({attempts,paymentMethod:'pago-nube',since:iso(now-DAY),now,...over});
  assert.equal(at(1),iso(now+6*HOUR));assert.equal(at(5),iso(now+10*DAY));assert.equal(at(6),null);
  assert.equal(at(3,{paymentMethod:'Efectivo'}),null);assert.equal(at(3,{paymentMethod:'mercadopago'}),iso(now+3*DAY));
  assert.equal(at(1,{since:iso(now-31*DAY)}),null);assert.equal(at(1,{since:null}),null);
});

test('what Pago Nube already charged is learned per method and plan, from the latest ten sales',async()=>{
  const {pg,add}=await ordersDb(),now=Date.parse('2026-12-20T00:00:00.000Z');
  for(let index=0;index<10;index++)await add(`three${index}`,{created:now-(index+1)*DAY,installments:3,cost:190});
  await add('old-rate',{created:now-60*DAY,installments:3,cost:900});await add('ancient',{created:now-200*DAY,installments:12,cost:300});
  await add('wire',{created:now-DAY,type:'transfer',installments:null,cost:12});await add('waiting',{created:now-DAY,installments:6});
  await add('mp',{created:now-DAY,method:'mercadopago',installments:6,cost:80});await add('unpaid',{created:now-DAY,installments:6,cost:80,payment:'pending'});
  const learned=(await db.getLearnedPagoNubeFees('u',now)).sort((a,b)=>b.installments-a.installments);
  assert.deepEqual(learned.map(item=>[item.type,item.installments,Math.round(item.rate*1000)/1000,item.orders]),[['credit',3,0.19,10],['transfer',1,0.012,1]]);
  await pg.close();
});

test('with webhooks active the panel only reviews the store every 6 hours',()=>{
  const now=Date.parse('2026-12-04T12:00:00.000Z');
  const active={status:'success',webhook_status:'active',last_completed_at:iso(now-20*60_000)};
  assert.equal(tiendanubeSyncDue(active,now),false);
  assert.equal(tiendanubeSyncDue({...active,last_completed_at:iso(now-TIENDANUBE_SAFETY_SYNC_MS)},now),true);
  // Without working webhooks the panel keeps the 15-minute refresh.
  assert.equal(tiendanubeSyncDue({...active,webhook_status:'error'},now),true);
  assert.equal(tiendanubeSyncDue({...active,status:'error'},now),true);
  assert.equal(tiendanubeSyncDue(null,now),true);
});
