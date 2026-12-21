import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {createTestDatabase} from './helpers/postgres.mjs';

// Medios de pago contra Postgres en memoria (db/payment-costs.ts y /api/finance/payment-costs): las órdenes
// del período agrupadas con la misma comisión que la ganancia, por tienda, y el escenario del descuento
// guardado solo por quien edita Finanzas.
registerHooks({resolve(specifier,context,next){
  if(specifier==='next/server')return next('next/server.js',context);
  if(/\/lib\/session$/.test(specifier))return {url:'data:text/javascript,export async function getRentiaUser(){return globalThis.__payUser;}export function canManageRentia(user){return user.role!=="member";}',shortCircuit:true};
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
}});
const {setDatabase}=await import('../db/client.ts');
const endpoint=await import('../app/api/finance/payment-costs/route.ts');
const {paymentTable}=await import('../lib/payment-costs.ts');
const {forgetPermissionsCache}=await import('../server/team-permissions.ts');

const ORIGIN='https://rentia.example.invalid';
const STAMP='2026-01-01T00:00:00Z';
const daysAgo=days=>new Date(Date.now()-days*86400000).toISOString();
const get=(query='days=30')=>new Request(`${ORIGIN}/api/finance/payment-costs?${query}`);
const post=(body,origin=ORIGIN)=>new Request(`${ORIGIN}/api/finance/payment-costs`,{method:'POST',headers:{'content-type':'application/json',origin},body:JSON.stringify(body)});
const owner={id:'s',role:'owner',email:'s@example.invalid',clerkUserId:'user_s',name:'Owner',organizationId:null};

async function fixture() {
  const {pg,driver}=await createTestDatabase();setDatabase(driver);
  for(const id of ['s','other'])await pg.query("INSERT INTO accounts (user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES ($1,$2,'Owner','Store',$3,$3,$3)",[id,`${id}@example.invalid`,STAMP]);
  await pg.query("INSERT INTO store_settings (user_id,shipping_mode,shipping_cost_ars,tax_percent,onboarding_complete,updated_at) VALUES ('s','average',1000,3,1,$1),('other','average',0,0,1,$1)",[STAMP]);
  let next=0;
  const order=async(user,{provider='tiendanube',total,method='pago-nube',type='credit_card',installments=1,fee=null,manual=null,shipping=null,at=daysAgo(2),status='open',payment='paid',currency='ARS',cost=4000})=>{
    const id=`o${++next}`;
    await pg.query('INSERT INTO orders (user_id,provider,external_order_id,currency,status,payment_status,payment_method,payment_type,payment_installments,source_commission_cost,manual_commission_cost,source_shipping_cost,total,subtotal,source_created_at,synced_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$13,$14,$14)',[user,provider,id,currency,status,payment,method,type,installments,fee,manual,shipping,total,at]);
    await pg.query('INSERT INTO order_items (user_id,provider,external_order_id,external_line_id,name,quantity,unit_price,unit_cost) VALUES ($1,$2,$3,$4,$5,1,$6,$7)',[user,provider,id,'1','Producto',total,cost]);
  };
  await order('s',{total:10000,fee:700});                                   // tarjeta 1 pago, cargo real
  await order('s',{total:20000,installments:6,fee:3200,cost:8000});         // 6 cuotas, cargo real
  await order('s',{total:15000,method:'Transferencia bancaria',type:'custom',installments:null,cost:6000});  // directa, sin comisión
  await order('s',{total:5000,installments:3});                             // sin cargo ni regla: falta el dato
  await order('s',{provider:'mercadolibre',total:30000,method:'mercadolibre',type:'account_money',installments:1,fee:4500,shipping:2000,cost:12000});
  await order('s',{total:9999,fee:1,status:'cancelled'});
  await order('s',{total:8888,fee:1,payment:'pending'});
  await order('s',{total:50,fee:1,currency:'USD'});
  await order('s',{total:7777,fee:1,at:daysAgo(60)});
  await order('other',{total:99999,fee:9});
  return {pg,close:async()=>{setDatabase(null);await pg.close();}};
}

test('GET groups the store paid orders of the period with the same fee as the profit',async()=>{
  const db=await fixture();
  try {
    globalThis.__payUser=owner;forgetPermissionsCache?.();
    const response=await endpoint.GET(get());
    assert.equal(response.status,200);
    const body=await response.json();
    assert.equal(body.currency,'ARS');assert.equal(body.otherCurrency,1);
    assert.deepEqual(body.settings,{discountPercent:10,sharePercent:20,transferFeePercent:null,updatedAt:null});
    const store=paymentTable(body.lines,{channel:'tiendanube',by:'medio'});
    assert.equal(store.total.orders,4);assert.equal(store.total.sales,50000);
    assert.equal(store.total.fee,3900);assert.equal(store.total.missingOrders,1);assert.equal(store.total.missingSales,5000);
    // Te deja = venta − producto − envío promedio ($ 1.000) − impuestos (3 %) − comisión, sin la orden sin dato.
    const keep=(10000-4000-1000-300-700)+(20000-8000-1000-600-3200)+(15000-6000-1000-450-0);
    assert.equal(store.total.keep,keep);
    const credit=store.rows.find(row=>row.label==='Tarjeta de crédito');
    assert.equal(credit.orders,3);assert.equal(credit.knownSales,30000);
    const transfer=store.rows.find(row=>row.label==='Transferencia');
    assert.equal(transfer.fee,0);assert.equal(transfer.feeRate,0);assert.equal(transfer.note,null);
    const cuotas=paymentTable(body.lines,{channel:'tiendanube',by:'cuotas'});
    assert.deepEqual(cuotas.rows.map(row=>[row.label,row.orders]),[['1 pago',2],['3 cuotas',1],['6 cuotas',1]]);
    const six=cuotas.rows.find(row=>row.installments===6);assert.equal(six.feeRate,0.16);
    // Mercado Libre: su envío real y su cargo por venta.
    const meli=paymentTable(body.lines,{channel:'mercadolibre',by:'medio'});
    assert.equal(meli.rows[0].label,'Dinero en cuenta de Mercado Pago');
    assert.equal(meli.total.keep,30000-12000-2000-900-4500);
    // Otra tienda no ve nada de esta.
    globalThis.__payUser={...owner,id:'other'};
    const other=await (await endpoint.GET(get())).json();
    assert.equal(paymentTable(other.lines,{channel:null,by:'medio'}).total.sales,99999);
  } finally {await db.close();}
});

test('POST saves the scenario per store, validates it and needs edit on Finanzas',async()=>{
  const db=await fixture();
  try {
    globalThis.__payUser=owner;forgetPermissionsCache?.();
    const saved=await endpoint.POST(post({discountPercent:7.555,sharePercent:35,transferFeePercent:0.8}));
    assert.equal(saved.status,200);
    const body=await (await endpoint.GET(get())).json();
    assert.equal(body.settings.discountPercent,7.56);assert.equal(body.settings.sharePercent,35);assert.equal(body.settings.transferFeePercent,0.8);
    const row=(await db.pg.query("SELECT updated_by FROM payment_cost_settings WHERE user_id='s'")).rows[0];
    assert.equal(row.updated_by,'user_s');
    // Fuera de rango, sin campos o desde otro sitio: no se guarda.
    assert.equal((await endpoint.POST(post({discountPercent:60,sharePercent:20,transferFeePercent:null}))).status,400);
    assert.equal((await endpoint.POST(post({discountPercent:5}))).status,400);
    assert.equal((await endpoint.POST(post({discountPercent:5,sharePercent:20,transferFeePercent:null},'https://evil.example'))).status,403);
    assert.equal((await endpoint.POST(post({discountPercent:0,sharePercent:0,transferFeePercent:null}))).status,200);
    assert.deepEqual((await (await endpoint.GET(get())).json()).settings.transferFeePercent,null);
    // La otra tienda sigue con lo de siempre.
    globalThis.__payUser={...owner,id:'other',clerkUserId:'user_o'};
    assert.equal((await (await endpoint.GET(get())).json()).settings.discountPercent,10);
    // Un miembro sin permisos a medida ve Finanzas pero no lo cambia.
    globalThis.__payUser={...owner,role:'member',clerkUserId:'user_m'};forgetPermissionsCache?.();
    assert.equal((await endpoint.GET(get())).status,200);
    assert.equal((await endpoint.POST(post({discountPercent:5,sharePercent:20,transferFeePercent:null}))).status,403);
  } finally {await db.close();}
});
