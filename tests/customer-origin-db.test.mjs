import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {createTestDatabase} from './helpers/postgres.mjs';

// Valor por origen contra Postgres en memoria: ganancia de cada venta, clientes nuevos por tienda,
// gasto de Meta (conectado y a mano) y lo que guarda la tienda (plazo y mapeo de utm_source).
registerHooks({resolve(specifier,context,next){
  if(specifier==='next/server')return next('next/server.js',context);
  if(/\/lib\/session$/.test(specifier))return {url:'data:text/javascript,export async function getRentiaUser(){return globalThis.__originUser;}export function canManageRentia(user){return user.role!=="member";}',shortCircuit:true};
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
}});
const {setDatabase}=await import('../db/client.ts');
const {argentinaDay}=await import('../lib/local-date.ts');
const {customerOriginPayload}=await import('../server/customer-origin.ts');
const {getOriginSettings}=await import('../db/customer-origin.ts');

const close=(actual,expected,message='')=>assert.ok(Math.abs(actual-expected)<1e-6,`${message} ${actual} != ${expected}`);
const today=argentinaDay(new Date().toISOString());
const day=back=>{const date=new Date(`${today}T12:00:00Z`);date.setUTCDate(date.getUTCDate()-back);return date.toISOString().slice(0,10);};
const at=back=>`${day(back)}T15:00:00.000Z`;
const NOW=new Date().toISOString();
const META='utm_source=ig&utm_medium=paid_social&utm_campaign=DEOS';

async function fixture() {
  const {pg,driver}=await createTestDatabase();setDatabase(driver);
  for(const id of ['s','other']){
    await pg.query("INSERT INTO accounts (user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES ($1,$2,'Owner','Store','2026-01-01','2026-01-01','2026-01-01')",[id,`${id}@example.invalid`]);
    await pg.query("INSERT INTO store_settings (user_id,shipping_mode,shipping_cost_ars,commission_percent,tax_percent,onboarding_complete,updated_at) VALUES ($1,'average',0,0,0,1,'2026-01-01')",[id]);
  }
  let line=0;
  const sale=async(user,id,key,back,total,cost,{utm=META,status='open',payment='paid',synced=NOW}={})=>{
    await pg.query("INSERT INTO orders (user_id,provider,external_order_id,status,payment_status,total,source_created_at,synced_at,customer_key,landing_utm,storefront) VALUES ($1,'tiendanube',$2,$3,$4,$5,$6,$7,$8,$9,'store')",[user,id,status,payment,total,at(back),synced,key,utm]);
    await pg.query("INSERT INTO order_items (user_id,provider,external_order_id,external_line_id,name,quantity,unit_price,unit_cost) VALUES ($1,'tiendanube',$2,$3,'Crema',1,$4,$5)",[user,id,String(++line),total,cost]);
  };
  // k1: Meta, vuelve a los 10 días. k2 a k5: Meta, una compra. Ganancia = total − costo del producto.
  await sale('s','o1','k1',200,10000,4000);await sale('s','o2','k1',190,5000,2000);
  for(const [index,key] of ['k2','k3','k4','k5'].entries())await sale('s',`m${index}`,key,199-index,8000,5000);
  // viejo: ya compraba antes de los 12 meses; u1: llegó sin UTM hace 10 días; una venta cancelada no cuenta.
  await sale('s','v0','viejo',400,7000,1000);await sale('s','v1','viejo',100,7000,1000);
  await sale('s','u1','u1',10,6000,3000,{utm:null});
  await sale('s','x1','k9',50,9000,1000,{status:'cancelled'});
  // Otra tienda con los mismos códigos de cliente: no se mezcla.
  await sale('other','z1','k1',20,99999,1);
  // Meta: $ 10.000 conectados hace 150 días y $ 5.000 cargados a mano ese mes.
  await pg.query("INSERT INTO meta_ad_accounts (user_id,external_account_id,name,currency,selected,synced_at) VALUES ('s','act_1','Cuenta','ARS',1,'2026-12-01')");
  await pg.query("INSERT INTO meta_insights_daily (user_id,external_account_id,external_campaign_id,insight_date,spend,synced_at) VALUES ('s','act_1','c1',$1,10000,'2026-12-01')",[day(150)]);
  await pg.query("INSERT INTO manual_ad_spend (user_id,month,channel,currency,amount,created_at,updated_at) VALUES ('s',$1,'meta','ARS',5000,'2026-12-01','2026-12-01')",[day(150).slice(0,7)]);
  return {pg,close:async()=>{setDatabase(null);await pg.close();}};
}

test('the payload uses Rentia profit per sale, only new customers of the store and the Meta spend of the period',async()=>{
  const db=await fixture();
  try {
    const data=await customerOriginPayload('s');
    assert.equal(data.months,12);
    assert.equal(data.newCustomers,6);
    assert.equal(data.returningOrders,1);
    assert.deepEqual(data.coverage,{orders:8,withUtm:7,channel:0,untagged:1,unknown:0,anonymous:0,costsMissing:0});
    const meta=data.origins.find(origin=>origin.key==='meta_ads');
    assert.equal(meta.customers,5);
    // Primera compra: (6.000 + 4 × 3.000) / 5 = 3.600 de ganancia; a 30 días k1 suma 3.000 más.
    close(meta.first.profit,3600,'first');close(meta.first.revenue,8400,'revenue');
    close(meta.horizons[0].profit,4200,'30 días');
    // Costo: (10.000 conectados + 5.000 a mano) ÷ 5 clientes = 3.000; la primera compra ya lo cubre.
    close(data.spend.meta.platform,10000,'platform');close(data.spend.meta.manual,5000,'manual');
    assert.equal(meta.cost.status,'ok');close(meta.cost.perCustomer,3000,'cac');
    assert.equal(meta.payback.status,'first');
    const untagged=data.origins.find(origin=>origin.key==='untagged');
    assert.equal(untagged.customers,1);close(untagged.first.profit,3000);
    // Con 6 meses, los de Meta ya eran clientes antes: el gasto no trajo clientes nuevos con UTM de Meta.
    const six=await customerOriginPayload('s',6);
    const metaSix=six.origins.find(origin=>origin.key==='meta_ads');
    assert.equal(metaSix.customers,0);assert.equal(metaSix.cost.status,'no_customers');close(metaSix.cost.spend,15000);
    const other=await customerOriginPayload('other');
    assert.equal(other.newCustomers,1);assert.equal(other.origins[0].first.revenue,99999);
  } finally {await db.close();}
});

test('the endpoint reads for the area and saves window and UTM sources only for editors from the same site',async()=>{
  const db=await fixture();
  try {
    const endpoint=await import('../app/api/insights/origin/route.ts');
    globalThis.__originUser={id:'s',role:'owner',email:'s@example.invalid',clerkUserId:'owner'};
    const get=async query=>endpoint.GET(new Request(`http://localhost/api/insights/origin${query||''}`));
    const first=await get();
    assert.equal(first.status,200);
    assert.equal((await first.json()).settings.windowMonths,12);
    assert.equal((await get('?months=5')).status,400);
    assert.equal((await (await get('?months=3')).json()).months,3);
    const post=(body,origin='http://localhost')=>endpoint.POST(new Request('http://localhost/api/insights/origin',{method:'POST',headers:{'content-type':'application/json',...(origin?{origin}:{})},body:JSON.stringify(body)}));
    assert.equal((await post({windowMonths:6,sourceMap:{' Perfit ':'email'}})).status,200);
    assert.deepEqual(await getOriginSettings('s').then(value=>({windowMonths:value.windowMonths,sourceMap:value.sourceMap})),{windowMonths:6,sourceMap:{perfit:'email'}});
    assert.equal((await (await get()).json()).months,6);
    // Solo el mapeo: el plazo queda como estaba.
    assert.equal((await post({sourceMap:{}})).status,200);
    assert.deepEqual((await getOriginSettings('s')).windowMonths,6);
    assert.equal((await post({windowMonths:24})).status,400);
    assert.equal((await post({sourceMap:{perfit:'cualquiera'}})).status,400);
    assert.equal((await post({})).status,400);
    assert.equal((await post({windowMonths:3},'https://otro.example')).status,403);
    assert.equal((await post({windowMonths:3},null)).status,403);
    // La otra tienda no ve lo guardado por esta.
    assert.equal((await getOriginSettings('other')).windowMonths,12);
    // Un integrante que solo ve: lee, pero no guarda.
    globalThis.__originUser={id:'s',role:'member',email:'m@example.invalid',clerkUserId:'member'};
    assert.equal((await get()).status,200);
    assert.equal((await post({windowMonths:3})).status,403);
  } finally {globalThis.__originUser=null;await db.close();}
});
