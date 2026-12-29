import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {createTestDatabase} from './helpers/postgres.mjs';

registerHooks({resolve(specifier,context,next){
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
}});
const {subscriptionOf}=await import('../lib/order-subscription.ts');
const {adShare,listTotals}=await import('../lib/order-list.ts');
const {saleArrival,arrivalReport}=await import('../lib/sale-origin.ts');
const {adCostPerSale}=await import('../lib/launch-simulator.ts');
const {veilProfit}=await import('../lib/profit-veil.ts');
const {setDatabase}=await import('../db/client.ts');
const commerce=await import('../db/database.ts'),tiendanube=await import('../lib/tiendanube.ts');

const at=day=>`2026-12-${String(day).padStart(2,'0')}T12:00:00.000Z`,none={meta:0,google:0,tiktok:0,mercadolibre:0};

test('Tiendanube dice si es de una suscripción; ante la duda, cuenta como la primera compra',()=>{
  assert.equal(subscriptionOf({is_subscription:true,is_subscription_initial:true}),'first');
  assert.equal(subscriptionOf({is_subscription:true,is_subscription_initial:false}),'renewal');
  assert.equal(subscriptionOf({is_subscription:true}),'first');
  assert.equal(subscriptionOf({is_subscription:false,is_subscription_initial:false}),'');
  assert.equal(subscriptionOf({}),null);
});

test('las renovaciones no cargan publicidad y el total sigue siendo lo gastado',()=>{
  const sale=(total,key)=>({provider:'tiendanube',payment_status:'paid',status:'open',total,profit:60,source_created_at:at(1),commission_source:'real',arrival:{key}});
  const orders=[sale(100,'meta_ads'),sale(300,'none'),sale(200,'renewal')];
  const ads={total:80,orders:2,revenue:400,spend:{...none,meta:80},arrivals:{...none,meta:1}};
  assert.deepEqual(orders.map(order=>adShare({...ads,mode:'igual'},order)),[40,40,0]);
  assert.deepEqual(orders.map(order=>adShare({...ads,mode:'proporcional'},order)),[20,60,0]);
  assert.deepEqual(orders.map(order=>adShare({...ads,mode:'anuncio'},order)),[80,0,0]);
  for(const mode of ['igual','proporcional','anuncio'])assert.equal(listTotals(orders,{...ads,mode}).ads,80,mode);
  // Un período con solo renovaciones: ninguna carga nada.
  assert.equal(adShare({...ads,mode:'igual',orders:0,revenue:0},orders[2]),0);
  assert.equal(adCostPerSale('tiendanube',{totalAdSpend:100},[{provider:'tiendanube',orders:5,renewals:1}]),25);
});

test('una renovación no cuenta como «No sabemos» ni para un anuncio',()=>{
  const order=(id,extra={})=>({provider:'tiendanube',storefront:'store',landingUtm:'',syncedAt:at(20),id,number:id,createdAt:at(2),total:100,profit:40,...extra});
  assert.equal(saleArrival(order('1',{subscription:'renewal',landingUtm:'utm_source=ig&utm_medium=paid'})).key,'renewal');
  assert.equal(saleArrival(order('1',{subscription:'first'})).key,'none');
  const spend={spend:0,manual:0,connected:false},report=arrivalReport({orders:[order('1'),order('2',{subscription:'renewal'})],spend:{meta:spend,google:spend,tiktok:spend},campaigns:[],metaPurchases:null});
  assert.deepEqual([report.total,report.unknown,report.rows.map(row=>row.key)],[2,1,['renewal','none']]);
});

test('quien no ve publicidad ni ganancia tampoco recibe lo gastado en anuncios',()=>{
  const payload={metrics:{totalRevenue:10,adSpend:5,totalAdSpend:5,reportedRoas:2,cpa:3,profit:1}};
  assert.deepEqual(veilProfit('/api/dashboard',payload,true).metrics,{totalRevenue:10,adSpend:null,totalAdSpend:null,reportedRoas:null,cpa:null,profit:null});
  assert.equal(veilProfit('/api/dashboard',payload).metrics.adSpend,5);
});

test('se pregunta una sola vez por orden y una lectura vieja no borra lo que ya se sabe',async()=>{
  const {pg,driver}=await createTestDatabase();setDatabase(driver);
  await pg.query("INSERT INTO accounts (user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES ('u','u@example.invalid','Owner','Store',$1,$1,$1)",[at(1)]);
  const order=(id,day,extra={})=>({externalId:id,number:id,currency:'ARS',status:'open',paymentStatus:'paid',paymentMethod:'x',paymentType:null,paymentInstallments:null,shippingStatus:null,shippingCost:null,total:100,subtotal:100,discount:0,createdAt:at(day),updatedAt:at(day),items:[],...extra});
  await commerce.upsertOrders('u','tiendanube',[order('1',1),order('2',5),order('3',9),order('gone',4)]);
  const asked=[],real=globalThis.fetch;
  globalThis.fetch=async url=>{asked.push(new URL(url));return new Response(JSON.stringify([{id:1,is_subscription:false},{id:2,is_subscription:true,is_subscription_initial:true},{id:3,is_subscription:true,is_subscription_initial:false}]),{headers:{'content-type':'application/json'}});};
  try{
    const now=Date.parse(at(10));
    await tiendanube.syncSubscriptions('u','77','token',12,now);await tiendanube.syncSubscriptions('u','77','token',12,now);
    assert.equal(asked.length,1);assert.match(asked[0].pathname,/^\/2025-03\/77\/orders$/);
    await commerce.upsertOrders('u','tiendanube',[order('3',9,{total:150,updatedAt:at(10)})]);
    const rows=(await pg.query('SELECT external_order_id AS id,subscription,total FROM orders ORDER BY id')).rows;
    assert.deepEqual(Object.fromEntries(rows.map(row=>[row.id,row.subscription])),{1:'',2:'first',3:'renewal',gone:''});
    const totals=await commerce.getPaidOrderTotals('u',30,{start:'2026-12-01',end:'2026-12-31'});
    assert.deepEqual(totals,{orders:4,revenue:450,renewals:{orders:1,revenue:150}});
    // Una venta nueva se pregunta sola, sin volver a traer las demás.
    await commerce.upsertOrders('u','tiendanube',[order('4',10)]);await tiendanube.syncSubscriptions('u','77','token',12,now);
    assert.equal(asked.length,2);assert.ok(Date.parse(asked[1].searchParams.get('created_at_min'))>Date.parse(at(9)));
    // Si no lo informa, se prueba una vez con la orden entera y queda como una venta común.
    await commerce.upsertOrders('u','tiendanube',[order('6',10)]);
    const warn=console.warn,warned=[];console.warn=line=>warned.push(line);
    globalThis.fetch=async url=>{asked.push(new URL(url));return new Response(JSON.stringify([{id:6}]),{headers:{'content-type':'application/json'}});};
    try{await tiendanube.syncSubscriptions('u','77','token',12,now);}finally{console.warn=warn;}
    assert.deepEqual(asked.slice(2).map(url=>url.searchParams.has('fields')),[true,false]);assert.equal(warned.length,1);
    assert.equal((await pg.query("SELECT subscription FROM orders WHERE external_order_id='6'")).rows[0].subscription,'');
    // Si Tiendanube falla, queda pendiente para la próxima.
    await commerce.upsertOrders('u','tiendanube',[order('5',10)]);
    globalThis.fetch=async()=>new Response('',{status:400});
    await assert.rejects(tiendanube.syncSubscriptions('u','77','token',12,now));
    assert.equal((await pg.query("SELECT subscription FROM orders WHERE external_order_id='5'")).rows[0].subscription,null);
  }finally{globalThis.fetch=real;setDatabase(null);await pg.close();}
});
