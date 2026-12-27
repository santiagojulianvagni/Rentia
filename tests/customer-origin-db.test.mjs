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

test('completes the origin of old Tiendanube sales without touching anything else, and never asks twice',async()=>{
  const db=await fixture(),realFetch=globalThis.fetch;
  try {
    process.env.TOKEN_ENCRYPTION_KEY=Buffer.alloc(32,5).toString('base64');
    const {encryptToken}=await import('../lib/token-crypto.ts'),{saveIntegration}=await import('../db/database.ts'),{completeTiendanubeOrigins}=await import('../lib/tiendanube.ts');
    const {countPendingOrigins}=await import('../db/customer-origin.ts');
    const old='2026-11-01T00:00:00.000Z';
    const add=(user,id,back,extra={})=>db.pg.query("INSERT INTO orders (user_id,provider,external_order_id,status,payment_status,total,source_created_at,synced_at,customer_key,landing_utm,storefront) VALUES ($1,'tiendanube',$2,'open',$3,1000,$4,$5,$2,$6,$7)",[user,id,extra.payment||'paid',`${day(back)}T15:00:00+0000`,old,extra.utm??null,extra.storefront||'store']);
    // Viejas: con UTM, sin UTM, borrada en Tiendanube, sin el dato, con origen ya guardado, de Mercado Libre y sin pagar.
    await add('s','c1',60);await add('s','c2',61);await add('s','c3',62);await add('s','c4',300);await add('s','c5',63,{utm:'utm_source=google'});await add('s','c6',64,{storefront:'meli'});await add('s','c7',65,{payment:'pending'});
    await add('other','c1',60);
    await assert.rejects(completeTiendanubeOrigins('s'),/tiendanube_not_connected/);
    assert.equal((await customerOriginPayload('s')).pendingOrigins,0);
    const secret=await encryptToken('synthetic',process.env.TOKEN_ENCRYPTION_KEY);
    await saveIntegration({userId:'s',provider:'tiendanube',storeId:'77',encryptedToken:secret.encryptedToken,iv:secret.iv,scopes:''});
    const before=await customerOriginPayload('s');
    assert.equal(before.pendingOrigins,4);
    const snapshot=async()=>(await db.pg.query("SELECT external_order_id,user_id,total,status,payment_status,synced_at,customer_key FROM orders ORDER BY user_id,external_order_id")).rows;
    const sales=await snapshot(),items=(await db.pg.query('SELECT * FROM order_items ORDER BY external_line_id')).rows;
    const remote=[{id:1,external:'c1',back:60,landing_url:'https://t.test/p?utm_source=ig&utm_medium=paid_social&email=x'},{external:'c2',back:61,landing_url:'https://t.test/'},{external:'c4',back:300},{external:'c5',back:63,landing_url:'https://t.test/?utm_source=otra'}];
    let calls=0;
    globalThis.fetch=async input=>{
      const url=new URL(String(input));calls++;
      assert.equal(url.pathname,'/v1/77/orders');
      const min=Date.parse(url.searchParams.get('created_at_min')),max=Date.parse(url.searchParams.get('created_at_max'));
      return Response.json(remote.filter(row=>{const time=Date.parse(at(row.back));return time>=min&&time<=max;}).map(row=>({id:row.external,...('landing_url' in row?{landing_url:row.landing_url}:{})})));
    };
    assert.deepEqual(await completeTiendanubeOrigins('s'),{found:1,left:0});
    const utm=async(user,id)=>(await db.pg.query("SELECT landing_utm FROM orders WHERE user_id=$1 AND external_order_id=$2",[user,id])).rows[0].landing_utm;
    assert.equal(await utm('s','c1'),'utm_source=ig&utm_medium=paid_social');
    assert.equal(await utm('s','c2'),'');
    assert.equal(await utm('s','c3'),null);assert.equal(await utm('s','c4'),null);
    assert.equal(await utm('s','c5'),'utm_source=google');
    assert.equal(await utm('other','c1'),null);
    // Ni las ventas ni sus productos cambiaron.
    assert.deepEqual(await snapshot(),sales);
    assert.deepEqual((await db.pg.query('SELECT * FROM order_items ORDER BY external_line_id')).rows,items);
    const after=await customerOriginPayload('s');
    assert.equal(after.pendingOrigins,0);
    assert.equal(after.coverage.unknown,before.coverage.unknown-2);
    assert.equal(after.coverage.withUtm,before.coverage.withUtm+1);
    // Otra vuelta no vuelve a pedir nada.
    const done=calls;assert.deepEqual(await completeTiendanubeOrigins('s'),{found:0,left:0});assert.equal(calls,done);
    assert.equal(await countPendingOrigins('other'),1);
  } finally {globalThis.fetch=realFetch;await db.close();}
});

test('arrivals of the period match the profit of Órdenes and never expose the entry link',async()=>{
  const db=await fixture();
  try {
    await db.pg.query("INSERT INTO meta_campaigns (user_id,external_account_id,external_campaign_id,name,synced_at) VALUES ('s','act_1','c1','DEOS','2026-12-01')");
    await db.pg.query("UPDATE meta_insights_daily SET purchases=9");
    const arrivals=await import('../app/api/insights/arrivals/route.ts'),orders=await import('../app/api/orders/route.ts');
    globalThis.__originUser={id:'s',role:'member',email:'x@example.invalid'};
    const read=async(route,path)=>{const response=await route.GET(new Request(`http://localhost${path}`));assert.equal(response.status,200);return response.json();};
    const report=await read(arrivals,'/api/insights/arrivals?days=365');
    // 6 de Meta, 1 del cliente viejo (también con UTM de Meta) y 1 sin UTM; la cancelada no cuenta.
    assert.deepEqual([report.total,report.known,report.unknown],[8,7,1]);
    const meta=report.rows.find(row=>row.key==='meta_ads');
    close(meta.spend,15000);
    assert.deepEqual(meta.groups.map(group=>[group.kind,group.name,group.orders,Math.round(group.spend)]),[['campaign','DEOS',7,10000],['manual',null,0,5000]]);
    assert.deepEqual(report.meta,{claimed:9,arrived:7});
    const page=await read(orders,'/api/orders?days=365');
    const paid=page.orders.filter(order=>order.payment_status==='paid'&&order.status!=='cancelled');
    close(report.rows.reduce((sum,row)=>sum+row.profit,0),paid.reduce((sum,order)=>sum+order.profit,0),'profit');
    const first=page.orders.find(order=>order.external_order_id==='o1');
    assert.deepEqual([first.arrival.label,first.arrival.campaign],['Anuncio de Meta','DEOS']);
    assert.ok(!('landing_utm' in first)&&!('synced_at' in first));
  } finally {await db.close();}
});
