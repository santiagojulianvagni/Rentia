import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {createTestDatabase} from './helpers/postgres.mjs';

// Modo evento en vivo contra Postgres en memoria: meta y presupuesto guardados por tienda (0060), ventas por
// hora de Argentina, días normales, lo más vendido, stock y frescura, y las rutas /api/events y /api/events/live.
registerHooks({resolve(specifier,context,next){
  if(specifier==='next/server')return next('next/server.js',context);
  if(/\/lib\/session$/.test(specifier))return {url:'data:text/javascript,export async function getRentiaUser(){return globalThis.__eventUser;}export function canManageRentia(user){return user.role!=="member";}',shortCircuit:true};
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
}});
const {setDatabase}=await import('../db/client.ts');
const {eventLiveData}=await import('../server/sales-event-live.ts');
const events=await import('../app/api/events/route.ts');
const liveRoute=await import('../app/api/events/live/route.ts');

const ORIGIN='https://rentia.example.invalid';
const request=(method,body,path='/api/events')=>new Request(`${ORIGIN}${path}`,{method,headers:{'content-type':'application/json',origin:ORIGIN},body:body===undefined?undefined:JSON.stringify(body)});
const as=(id,role='owner')=>{globalThis.__eventUser={id,role,email:`${id}@example.invalid`,clerkUserId:`${id}-${role}`};};
const close=(actual,expected,message='')=>assert.ok(Math.abs(actual-expected)<1e-6,`${message} ${actual} ≠ ${expected}`);

async function fixture() {
  const {pg,driver}=await createTestDatabase();setDatabase(driver);
  for(const id of ['s','other'])await pg.query("INSERT INTO accounts (user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES ($1,$2,'Owner','Store','2026-01-01','2026-01-01','2026-01-01')",[id,`${id}@example.invalid`]);
  const order=(user,id,created,total,{status='open',payment='paid'}={})=>pg.query("INSERT INTO orders (user_id,provider,external_order_id,status,payment_status,total,subtotal,source_created_at,synced_at) VALUES ($1,'tiendanube',$2,$3,$4,$5,$5,$6,'2027-05-11T18:00:00.000Z')",[user,id,status,payment,total,created]);
  const item=(user,order,line,product,variant,name,quantity,price)=>pg.query("INSERT INTO order_items (user_id,provider,external_order_id,external_line_id,external_product_id,external_variant_id,name,quantity,unit_price) VALUES ($1,'tiendanube',$2,$3,$4,$5,$6,$7,$8)",[user,order,line,product,variant,name,quantity,price]);
  // Lunes 10 de mayo a las 21:10 de Argentina, guardada como la manda Tiendanube (UTC con +0000).
  await order('s','o1','2027-05-11T00:10:00+0000',10000);
  await item('s','o1','1','p1','v1','Deos 50 ml',2,4000);await item('s','o1','2','p2','v2','Crema',1,3000);
  // Martes 11 a las 10:05 de Argentina, con su zona horaria.
  await order('s','o2','2027-05-11T10:05:00-03:00',5000);await item('s','o2','1','p1','v1','Deos 50 ml',1,5000);
  await order('s','o3','2027-05-11T14:00:00.000Z',99999,{status:'cancelled'});await item('s','o3','1','p1','v1','Deos 50 ml',50,2000);
  await order('s','o4','2027-05-11T15:00:00.000Z',88888,{payment:'pending'});
  await order('s','o6','2027-05-11T19:00:00.000Z',4444);// 16 h: después de "ahora" (15:30)
  await order('other','x1','2027-05-11T13:00:00.000Z',77777);await item('other','x1','1','p1','v1','Ajeno',9,1000);
  // Días normales: lunes 12/4 a las 21:30 y martes 20/4 a las 10 h. El lunes 3/5 es la semana previa: no cuenta.
  await order('s','b1','2027-04-13T00:30:00.000Z',6000);await order('s','b2','2027-04-20T13:00:00.000Z',4000);await order('s','b3','2027-05-03T15:00:00.000Z',50000);
  await pg.query("INSERT INTO products (user_id,provider,external_product_id,name,synced_at) VALUES ('s','tiendanube','p1','Deos','2027-05-01'),('s','tiendanube','p2','Crema','2027-05-01'),('other','tiendanube','p1','Ajeno','2027-05-01')");
  await pg.query("INSERT INTO product_variants (user_id,provider,external_product_id,external_variant_id,sku,stock,synced_at) VALUES ('s','tiendanube','p1','v1','D50',3,'2027-05-01'),('s','tiendanube','p2','v2',NULL,NULL,'2027-05-01'),('other','tiendanube','p1','v1','D50',999,'2027-05-01')");
  await pg.query("INSERT INTO sync_status (user_id,provider,last_completed_at,last_webhook_at) VALUES ('s','tiendanube','2027-05-11T18:20:00.000Z','2027-05-11T18:25:00.000Z'),('s','meta','2027-05-11T17:00:00.000Z',NULL),('other','tiendanube','2027-05-11T18:29:00.000Z',NULL)");
  return {pg,close:async()=>{setDatabase(null);await pg.close();}};
}

test('events keep an optional goal and ad budget per store; only the owner store can change them',async()=>{
  const db=await fixture();
  try {
    as('s');
    const created=await events.POST(request('POST',{name:' Hot Sale 2027 ',start:'2027-05-10',end:'2027-05-12',goal:4500000,budget:650000}));
    assert.equal(created.status,200);
    const {event}=await created.json();
    assert.deepEqual({...event,id:0},{id:0,name:'Hot Sale 2027',start:'2027-05-10',end:'2027-05-12',goal:4500000,budget:650000});
    const plain=await (await events.POST(request('POST',{name:'Navidad',start:'2026-12-20',end:'2026-12-24'}))).json();
    assert.equal(plain.event.goal,null);assert.equal(plain.event.budget,null);
    assert.equal((await events.POST(request('POST',{name:'X',start:'2027-05-10',end:'2027-05-12',goal:-5}))).status,400);
    assert.equal((await events.POST(request('POST',{name:'X',start:'2027-05-10',end:'2027-05-12',budget:'mucho'}))).status,400);
    assert.equal((await events.POST(request('POST',{name:'X',start:'2027-05-12',end:'2027-05-10'}))).status,400);
    // Editar: cambia nombre, fechas y deja la meta vacía.
    const edited=await events.PATCH(request('PATCH',{id:event.id,name:'Hot Sale 2027',start:'2027-05-10',end:'2027-05-13',goal:null,budget:700000}));
    assert.equal(edited.status,200);
    assert.deepEqual((await edited.json()).event,{id:event.id,name:'Hot Sale 2027',start:'2027-05-10',end:'2027-05-13',goal:null,budget:700000});
    const list=(await (await events.GET(request('GET'))).json()).events;
    assert.deepEqual(list.map(item=>item.name),['Hot Sale 2027','Navidad']);
    // Otra tienda no lo ve, no lo cambia ni lo borra.
    as('other');
    assert.deepEqual((await (await events.GET(request('GET'))).json()).events,[]);
    assert.equal((await events.PATCH(request('PATCH',{id:event.id,name:'Mío',start:'2027-05-10',end:'2027-05-12'}))).status,404);
    assert.equal((await events.DELETE(request('DELETE',{id:event.id}))).status,404);
    // Un miembro con acceso de consulta lo ve pero no lo cambia.
    as('s','member');
    assert.equal((await events.GET(request('GET'))).status,200);
    assert.equal((await events.PATCH(request('PATCH',{id:event.id,name:'Hot Sale 2027',start:'2027-05-10',end:'2027-05-12'}))).status,403);
    as('s');
    // Sin el origen de la página no se puede cambiar.
    assert.equal((await events.PATCH(new Request(`${ORIGIN}/api/events`,{method:'PATCH',headers:{'content-type':'application/json'},body:JSON.stringify({id:event.id,name:'Y',start:'2027-05-10',end:'2027-05-12'})}))).status,403);
    assert.equal((await events.DELETE(request('DELETE',{id:plain.event.id}))).status,200);
  } finally {await db.close();}
});

test('live data: sales by Argentina hour, normal days, top products, stock and freshness, scoped to the store',async()=>{
  const db=await fixture();
  try {
    as('s');
    const {event}=await (await events.POST(request('POST',{name:'Hot Sale 2027',start:'2027-05-10',end:'2027-05-12',goal:4500000,budget:650000}))).json();
    // Martes 11 a las 15:30 de Argentina.
    const data=await eventLiveData('s',event.id,new Date('2027-05-11T18:30:00.000Z'));
    assert.deepEqual(data.eventSlots,[{day:'2027-05-10',hour:21,revenue:10000,orders:1},{day:'2027-05-11',hour:10,revenue:5000,orders:1}]);
    assert.equal(data.normalDays.length,28);assert.equal(data.normalDays[0],'2027-04-05');assert.equal(data.normalDays[27],'2027-05-02');
    assert.deepEqual(data.normalSlots,[{day:'2027-04-12',hour:21,revenue:6000,orders:1},{day:'2027-04-20',hour:10,revenue:4000,orders:1}]);
    // Deos: su parte de la orden 1 (8.000 de 11.000 de $ 10.000) más la orden 2.
    assert.deepEqual(data.products.map(product=>[product.name,product.units]),[['Deos',3],['Crema',1]]);
    close(data.products[0].revenue,10000*8000/11000+5000);close(data.products[1].revenue,10000*3000/11000);
    // Solo lo que controla stock: la crema no tiene stock cargado.
    assert.deepEqual(data.stock,[{name:'Deos 50 ml',sku:'D50',stock:3,unitsSold:3}]);
    assert.deepEqual(data.freshness,{sales:'2027-05-11T18:25:00.000Z',ads:'2027-05-11T17:00:00.000Z'});
    assert.deepEqual({goal:data.event.goal,budget:data.event.budget,history:data.historyFrom},{goal:4500000,budget:650000,history:null});
    // Antes de empezar no hay ventas del evento; terminado, no se calcula stock.
    const before=await eventLiveData('s',event.id,new Date('2027-05-09T12:00:00.000Z'));
    assert.deepEqual({slots:before.eventSlots,products:before.products,stock:before.stock,normal:before.normalSlots.length},{slots:[],products:[],stock:[],normal:2});
    const after=await eventLiveData('s',event.id,new Date('2027-05-20T12:00:00.000Z'));
    assert.equal(after.eventSlots.reduce((sum,slot)=>sum+slot.revenue,0),10000+5000+4444);assert.deepEqual(after.stock,[]);
    // Otra tienda: no existe.
    assert.equal(await eventLiveData('other',event.id,new Date('2027-05-11T18:30:00.000Z')),null);
    // Ruta: id inválido, de otra tienda o propio.
    assert.equal((await liveRoute.GET(request('GET',undefined,'/api/events/live?id=abc'))).status,400);
    as('other');
    assert.equal((await liveRoute.GET(request('GET',undefined,`/api/events/live?id=${event.id}`))).status,404);
    as('s','member');
    const response=await liveRoute.GET(request('GET',undefined,`/api/events/live?id=${event.id}`));
    assert.equal(response.status,200);
    const body=await response.json();
    assert.equal(body.event.id,event.id);assert.ok(Array.isArray(body.eventSlots)&&Array.isArray(body.normalSlots));
  } finally {await db.close();}
});
