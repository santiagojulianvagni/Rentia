import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {createTestDatabase} from './helpers/postgres.mjs';

// Termómetro del monotributo contra Postgres en memoria (db/monotributo.ts y /api/finance/monotributo):
// qué ventas suman y en qué mes, lo que ya se sabe de la tienda, y guardar con permisos y por tienda.
registerHooks({resolve(specifier,context,next){
  if(specifier==='next/server')return next('next/server.js',context);
  if(/\/lib\/session$/.test(specifier))return {url:'data:text/javascript,export async function getRentiaUser(){return globalThis.__monoUser;}export function canManageRentia(user){return user.role!=="member";}',shortCircuit:true};
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
}});
const {setDatabase}=await import('../db/client.ts');
const mono=await import('../db/monotributo.ts');
const endpoint=await import('../app/api/finance/monotributo/route.ts');
const {forgetPermissionsCache}=await import('../server/team-permissions.ts');

const NOW=new Date('2026-12-20T15:00:00Z');
const STAMP='2026-01-01T00:00:00Z';
async function fixture() {
  const {pg,driver}=await createTestDatabase();setDatabase(driver);
  for(const id of ['s','other'])await pg.query("INSERT INTO accounts (user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES ($1,$2,'Owner','Store',$3,$3,$3)",[id,`${id}@example.invalid`,STAMP]);
  for(const id of ['s','other'])await pg.query('INSERT INTO store_settings (user_id,updated_at) VALUES ($1,$2)',[id,STAMP]);
  let next=0;
  const order=(user,provider,total,at,{status='open',payment='paid',currency='ARS'}={})=>pg.query('INSERT INTO orders (user_id,provider,external_order_id,currency,status,payment_status,total,source_created_at,synced_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$8)',[user,provider,`o${++next}`,currency,status,payment,total,at]);
  await order('s','tiendanube',1000,'2026-12-01T02:00:00.000Z');           // 30/11 a las 23 en Argentina → noviembre
  await order('s','mercadolibre',2000,'2026-12-10T12:00:00.000Z');
  await order('s','shopify',500,'2026-12-11T12:00:00.000Z',{status:'cancelled'});
  await order('s','mercadolibre',700,'2026-12-12T12:00:00.000Z',{payment:'refunded'});
  await order('s','tiendanube',300,'2026-12-13T12:00:00.000Z',{payment:'pending'});
  await order('s','shopify',50,'2026-12-14T12:00:00.000Z',{currency:'USD'});
  await order('s','tiendanube',9000,'2025-11-30T12:00:00.000Z');           // antes de lo que hace falta leer
  await order('s','direct',800,'2025-12-01T03:00:00.000Z');                // diciembre de 2025: ya no hace falta leerlo
  await order('s','tiendanube',600,'2026-01-01T03:00:00.000Z');            // justo el 1/1/2026 a las 00 de Argentina
  await order('other','tiendanube',99999,'2026-12-10T12:00:00.000Z');
  await pg.query("INSERT INTO external_revenue (user_id,revenue_date,order_count,revenue,currency,updated_at) VALUES ('s','2026-12-05',3,400,'ARS',$1),('s','2026-12-06',1,10,'USD',$1),('other','2026-12-05',1,5000,'ARS',$1)",[STAMP]);
  return {pg,close:async()=>{setDatabase(null);await pg.close();}};
}

test('monthly sales: paid and not cancelled, all channels plus other channels, in pesos, by Argentine month',async()=>{
  const db=await fixture();
  try {
    const data=await mono.getMonotributoData('s',NOW);
    assert.equal(data.today,'2026-12-20');
    // Desde enero de 2026: los 12 meses móviles y lo que mira la recategorización de febrero.
    assert.deepEqual(data.months,{'2026-01':600,'2026-11':1000,'2026-12':2400});
    assert.deepEqual(data.orders,{'2026-01':1,'2026-11':1,'2026-12':4});
    assert.equal(data.foreignOrders,1);
    assert.equal(data.firstMonth,'2025-11');
    assert.deepEqual(data.settings,{enabled:null,category:null,activity:'bienes',source:null});
    assert.deepEqual((await mono.getMonotributoData('other',NOW)).months,{'2026-12':104999});
  } finally {await db.close();}
});

test('during the February filing days the closed recategorization still reads January of last year',async()=>{
  const db=await fixture();
  try {
    // 3 de febrero de 2027: la de febrero (hasta el 5) mira enero a diciembre de 2026, 13 meses atrás.
    const data=await mono.getMonotributoData('s',new Date('2027-02-03T15:00:00Z'));
    assert.equal(data.months['2026-01'],600);assert.equal(data.months['2025-12'],undefined);
    // 3 de agosto de 2027: la de agosto mira julio de 2026 a junio de 2027.
    await db.pg.query("INSERT INTO orders (user_id,provider,external_order_id,currency,status,payment_status,total,source_created_at,synced_at) VALUES ('s','tiendanube','jul','ARS','open','paid',4000,'2026-07-02T12:00:00.000Z','2026-07-02T12:00:00.000Z')");
    assert.equal((await mono.getMonotributoData('s',new Date('2027-08-03T15:00:00Z'))).months['2026-07'],4000);
    assert.equal((await mono.getMonotributoData('s',new Date('2027-08-06T15:00:00Z'))).months['2026-07'],undefined,'pasado el 5 ya no hace falta');
  } finally {await db.close();}
});

test('the Dashboard alert mode does not read sales unless the store is a monotributista with a category',async()=>{
  const db=await fixture();
  try {
    const light=await mono.getMonotributoData('s',NOW,{onlyIfMonotributo:true});
    assert.equal(light.skipped,true);assert.equal(light.months,undefined);
    await db.pg.query("INSERT INTO monotributo_settings (user_id,enabled,category,activity,updated_at) VALUES ('s',1,'D','bienes',$1)",[STAMP]);
    const full=await mono.getMonotributoData('s',NOW,{onlyIfMonotributo:true});
    assert.equal(full.skipped,undefined);assert.equal(full.months['2026-12'],2400);
  } finally {await db.close();}
});

test('what Rentia already knows: signup answer, tax setup and the ARCA invoicing data',async()=>{
  const db=await fixture();
  try {
    await db.pg.query("UPDATE accounts SET tax_condition='monotributo' WHERE user_id='s'");
    assert.deepEqual((await mono.getMonotributoData('s',NOW)).settings,{enabled:true,category:null,activity:'bienes',source:'registro'});
    await db.pg.query(`UPDATE store_settings SET tax_setup='{"regime":"ri"}' WHERE user_id='s'`);
    assert.equal((await mono.getMonotributoData('s',NOW)).settings.enabled,false);
    await db.pg.query("INSERT INTO arca_settings (user_id,cuit,business_name,iva_condition,point_of_sale,monotributo_category,padron_checked_at,start_date,created_at,updated_at) VALUES ('s','20111111112','Tienda','monotributo',5,'D LOCACIONES DE SERVICIOS',$1,'2026-01-01',$1,$1)",[STAMP]);
    assert.deepEqual((await mono.getMonotributoData('s',NOW)).settings,{enabled:true,category:'D',activity:'servicios',source:'arca'});
  } finally {await db.close();}
});

test('the API saves per store, needs Finanzas edit access and same origin, and validates the category',async()=>{
  const db=await fixture();
  const request=(method,body,origin='http://localhost')=>new Request('http://localhost/api/finance/monotributo',{method,headers:{'content-type':'application/json',...(origin?{origin}:{})},body:body===undefined?undefined:JSON.stringify(body)});
  try {
    globalThis.__monoUser={id:'s',role:'owner',email:'s@example.invalid',clerkUserId:'owner'};
    const first=await (await endpoint.GET(request('GET'))).json();
    assert.equal(first.table.validFrom,'2026-08-01');assert.equal(first.settings.enabled,null);
    assert.equal((await endpoint.POST(request('POST',{enabled:true,category:null}))).status,400,'monotributista sin categoría');
    assert.equal((await endpoint.POST(request('POST',{enabled:true,category:'Z'}))).status,400);
    assert.equal((await endpoint.POST(request('POST',{enabled:true,category:'F'},null))).status,403,'sin origen');
    assert.equal((await endpoint.POST(request('POST',{enabled:true,category:'F'},'https://evil.example'))).status,403);
    const saved=await endpoint.POST(request('POST',{enabled:true,category:'F'}));
    assert.equal(saved.status,200);
    const body=await saved.json();
    assert.deepEqual(body.settings,{enabled:true,category:'F',activity:'bienes',source:'saved'});
    assert.deepEqual(body.months['2026-11'],1000);
    const row=(await db.pg.query("SELECT enabled,category,activity,updated_by FROM monotributo_settings WHERE user_id='s'")).rows[0];
    assert.deepEqual(row,{enabled:1,category:'F',activity:'bienes',updated_by:'owner'});
    // «No soy monotributista»: se guarda apagado y la categoría queda para cuando lo vuelva a prender.
    await endpoint.POST(request('POST',{enabled:false,category:'F',activity:'servicios'}));
    assert.deepEqual((await mono.getMonotributoData('s',NOW)).settings,{enabled:false,category:'F',activity:'servicios',source:'saved'});
    assert.equal((await mono.getMonotributoData('other',NOW)).settings.enabled,null,'otra tienda no se toca');
    // Un miembro sin permisos a medida ve Finanzas pero no lo cambia.
    globalThis.__monoUser={id:'s',role:'member',email:'m@example.invalid',clerkUserId:'member'};
    assert.equal((await endpoint.GET(request('GET'))).status,200);
    assert.equal((await endpoint.POST(request('POST',{enabled:true,category:'A'}))).status,403);
    // Con Finanzas en «no ve», tampoco lo lee.
    await db.pg.query(`INSERT INTO team_permissions (user_id,member_key,permissions,updated_at) VALUES ('s','member','{"ventas":"view","finanzas":"none"}'::jsonb,$1)`,[STAMP]);
    forgetPermissionsCache('s');
    assert.equal((await endpoint.GET(request('GET'))).status,403);
    globalThis.__monoUser=null;
    assert.equal((await endpoint.GET(request('GET'))).status,401);
  } finally {globalThis.__monoUser=null;await db.close();}
});
