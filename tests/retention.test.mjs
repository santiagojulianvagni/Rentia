import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {registerHooks} from 'node:module';
import {createTestDatabase} from './helpers/postgres.mjs';

// Borrado automático de datos viejos: cada regla borra lo vencido y deja lo reciente; los avisos de
// Shopify se guardan sin los datos del comprador y el reintento sigue funcionando con eso.
Object.assign(process.env,{SHOPIFY_CLIENT_ID:'fixture-client',SHOPIFY_CLIENT_SECRET:'fixture-secret',TOKEN_ENCRYPTION_KEY:Buffer.alloc(32,7).toString('base64'),RENTIA_PUBLIC_ORIGIN:'https://rentia.example.invalid'});
registerHooks({resolve(specifier,context,next){
  if(specifier==='next/server')return next('next/server.js',context);
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
}});
const {setDatabase}=await import('../db/client.ts');
const database=await import('../db/database.ts');
const retention=await import('../db/retention.ts');
const shopify=await import('../lib/shopify.ts');
const cron=await import('../app/api/cron/retention/route.ts');

const NOW=Date.parse('2026-12-19T12:00:00.000Z');
const ago=days=>new Date(NOW-days*864e5).toISOString();
const count=async(pg,sql,params=[])=>Number((await pg.query(sql,params)).rows[0].n);

async function setup() {
  const {pg,driver}=await createTestDatabase();setDatabase(driver);
  for(const id of ['u','v'])await pg.query("INSERT INTO accounts (user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES ($1,$1||'@example.invalid','Owner','Store',$2,$2,$2)",[id,ago(400)]);
  return pg;
}
const cart=(pg,user,id,createdAt)=>pg.query("INSERT INTO abandoned_checkouts (user_id,provider,external_id,created_at,total,items_json,synced_at,contact_encrypted,contact_iv) VALUES ($1,'tiendanube',$2,$3,100,'[]',$3,'secret','iv')",[user,id,createdAt]);
let eventKey=0;
const event=(pg,{provider='tiendanube',user='u',store='123',status,received,updated=received,payload='{}',type='order/created',resource='1'})=>pg.query("INSERT INTO webhook_events (provider,event_key,user_id,external_store_id,event_type,resource_id,payload_json,status,received_at,updated_at) VALUES ($1,$2,$3,$4,$9,$10,$5,$6,$7,$8)",[provider,`k${++eventKey}`,user,store,payload,status,received,updated,type,resource]);

test('cart contacts are erased after 90 days in every store, connected or not; the cart summary stays',async()=>{
  const pg=await setup();
  await cart(pg,'u','old',ago(91));await cart(pg,'u','new',ago(10));
  await cart(pg,'v','old',ago(200)); // tienda sin conexión
  assert.equal(await retention.clearOldCartContacts(NOW),2);
  assert.deepEqual((await pg.query("SELECT user_id,external_id FROM abandoned_checkouts WHERE contact_encrypted IS NOT NULL")).rows,[{user_id:'u',external_id:'new'}]);
  assert.equal(await count(pg,'SELECT COUNT(*) AS n FROM abandoned_checkouts'),3,'the carts themselves stay');
  // La limpieza de cada tienda al traer carritos sigue funcionando.
  await cart(pg,'u','old2',new Date(Date.now()-95*864e5).toISOString());
  await database.purgeOldCartContacts('u');
  assert.equal(await count(pg,"SELECT COUNT(*) AS n FROM abandoned_checkouts WHERE external_id='old2' AND contact_encrypted IS NULL"),1);
  await pg.close();
});

test('notices from every platform are deleted after 30 days, including stuck and orphan ones',async()=>{
  const pg=await setup();
  // Se borran.
  await event(pg,{status:'processed',received:ago(45),updated:ago(31)});
  await event(pg,{provider:'shopify',store:'s.myshopify.com',status:'ignored',received:ago(40)});
  await event(pg,{provider:'mercadolibre',store:'999',status:'failed',received:ago(35)});
  await event(pg,{status:'failed',received:ago(31),updated:ago(1)}); // se reintenta hace un mes
  await event(pg,{status:'pending',received:ago(31)});
  await event(pg,{provider:'shopify',store:'s.myshopify.com',status:'processing',received:ago(40)});
  await event(pg,{user:null,store:'777',status:'pending',received:ago(31)});
  // Quedan.
  await event(pg,{status:'processed',received:ago(29)});
  await event(pg,{provider:'shopify',store:'s.myshopify.com',status:'pending',received:ago(2)});
  await event(pg,{user:null,store:'777',status:'pending',received:ago(5)});
  await event(pg,{provider:'mercadolibre',store:'999',status:'failed',received:ago(20),updated:ago(19)});
  assert.equal(await retention.pruneWebhookEvents(NOW),7);
  assert.equal(await count(pg,'SELECT COUNT(*) AS n FROM webhook_events'),4);
  assert.equal(await count(pg,'SELECT COUNT(*) AS n FROM webhook_events WHERE received_at<$1',[ago(30)]),0);
  await pg.close();
});

test('error records, Renti alerts and usage, expired access and old requests are deleted on time',async()=>{
  const pg=await setup();
  for(const [key,seen] of [['old',ago(91)],['new',ago(89)]])
    await pg.query("INSERT INTO error_reports (fingerprint,source,path,message,user_id,count,first_seen_at,last_seen_at) VALUES ($1,'server','/x','boom','u',1,$2,$2)",[key,seen]);
  for(const day of ['2026-11-18','2026-11-20','2026-12-19'])
    await pg.query("INSERT INTO ai_daily_alerts (user_id,day,lang,status,created_at,updated_at) VALUES ('u',$1,'es','ready',$2,$2)",[day,ago(0)]);
  for(const day of ['2025-10-31','2025-11-20','2026-12-19'])
    await pg.query("INSERT INTO ai_usage (user_id,day,questions,updated_at) VALUES ('u',$1,3,$2)",[day,ago(0)]);
  // Chats con Renti: se borran a los 90 días sin usarse (con sus mensajes), aunque se hayan creado antes.
  for(const [id,user,created,updated] of [['old','u',ago(200),ago(91)],['used','u',ago(200),ago(89)],['otra','v',ago(95),ago(95)]]) {
    await pg.query("INSERT INTO ai_chats (id,user_id,person_key,title,topic,created_at,updated_at) VALUES ($1,$2,'user_'||$2,'Chat',NULL,$3,$4)",[id,user,created,updated]);
    await pg.query("INSERT INTO ai_chat_messages (chat_id,role,text,created_at) VALUES ($1,'you','hola',$2),($1,'rentia','¡Hola!',$2)",[id,updated]);
  }
  for(const [hash,expires] of [['gone',ago(1)],['live',ago(-5)]]) {
    await pg.query("INSERT INTO app_sessions (token_hash,user_id,expires_at,created_at) VALUES ($1,'u',$2,$3)",[hash,expires,ago(30)]);
    await pg.query("INSERT INTO oauth_states (state,user_id,provider,expires_at,created_at) VALUES ($1,'u','meta',$2,$3)",[hash,expires,ago(30)]);
    await pg.query("INSERT INTO pending_installs (token_hash,provider,store_id,encrypted_access_token,token_iv,expires_at,created_at) VALUES ($1,'tiendanube',$1,'t','iv',$2,$3)",[hash,expires,ago(30)]);
  }
  for(const [code,created] of [['old',ago(3*365+1)],['new',ago(2*365)]]) {
    await pg.query("INSERT INTO withdrawal_requests (code,name,email,user_id,created_at) VALUES ($1,'Ana','ana@example.invalid','u',$2)",[code,created]);
    await pg.query("INSERT INTO privacy_requests (provider,store_id,user_id,kind,result_json,received_at) VALUES ('tiendanube',$1,'u','store-redact','{}',$2)",[code,created]);
  }
  await cart(pg,'u','old',ago(100));
  await event(pg,{status:'processed',received:ago(60)});
  const result=await retention.runRetention(NOW);
  assert.deepEqual(result,{cartContacts:1,webhookEvents:1,errorReports:1,assistant:{alerts:1,usage:1,chats:2},expired:{sessions:1,oauthStates:1,pendingInstalls:1},requests:{withdrawals:1,privacy:1},adDrafts:0});
  assert.deepEqual((await pg.query('SELECT fingerprint FROM error_reports')).rows,[{fingerprint:'new'}]);
  assert.deepEqual((await pg.query('SELECT day FROM ai_daily_alerts ORDER BY day')).rows.map(row=>row.day),['2026-11-20','2026-12-19']);
  assert.deepEqual((await pg.query('SELECT day FROM ai_usage ORDER BY day')).rows.map(row=>row.day),['2025-11-20','2026-12-19']);
  assert.deepEqual((await pg.query('SELECT id FROM ai_chats')).rows,[{id:'used'}]);
  assert.deepEqual((await pg.query('SELECT DISTINCT chat_id FROM ai_chat_messages')).rows,[{chat_id:'used'}]);
  for(const table of ['app_sessions','pending_installs'])assert.deepEqual((await pg.query(`SELECT token_hash FROM ${table}`)).rows,[{token_hash:'live'}]);
  assert.deepEqual((await pg.query('SELECT state FROM oauth_states')).rows,[{state:'live'}]);
  assert.deepEqual((await pg.query('SELECT code FROM withdrawal_requests')).rows,[{code:'new'}]);
  assert.deepEqual((await pg.query('SELECT store_id FROM privacy_requests')).rows,[{store_id:'new'}]);
  // Una segunda pasada no encuentra nada más.
  const again=await retention.runRetention(NOW);
  assert.deepEqual(again,{cartContacts:0,webhookEvents:0,errorReports:0,assistant:{alerts:0,usage:0,chats:0},expired:{sessions:0,oauthStates:0,pendingInstalls:0},requests:{withdrawals:0,privacy:0},adDrafts:0});
  await pg.close();
});

test('one failing rule does not stop the others',async()=>{
  const pg=await setup();
  await cart(pg,'u','old',ago(100));
  await pg.query('DROP TABLE error_reports');
  const result=await retention.runRetention(NOW);
  assert.deepEqual(result.errorReports,{error:'error_reports_failed'});
  assert.equal(result.cartContacts,1);assert.deepEqual(result.requests,{withdrawals:0,privacy:0});
  await pg.close();
});

test('the retention cron only runs with the cron secret',async()=>{
  const pg=await setup();
  const call=authorization=>cron.GET(new Request('https://rentia.example.invalid/api/cron/retention',{headers:authorization?{authorization}:{}}));
  const saved={CRON_SECRET:process.env.CRON_SECRET,RENTIA_CRON_SECRET:process.env.RENTIA_CRON_SECRET};
  try {
    delete process.env.CRON_SECRET;delete process.env.RENTIA_CRON_SECRET;
    assert.equal((await call('Bearer x')).status,503);
    process.env.CRON_SECRET='cron-fixture-secret';
    assert.equal((await call()).status,401);
    assert.equal((await call('Bearer cron-fixture-secreX')).status,401);
    await cart(pg,'u','old',new Date(Date.now()-100*864e5).toISOString());
    const response=await call('Bearer cron-fixture-secret');
    assert.equal(response.status,200);
    const body=await response.json();
    assert.equal(body.ok,true);assert.equal(body.cartContacts,1);
  } finally {
    for(const [key,value] of Object.entries(saved)) if(value===undefined)delete process.env[key];else process.env[key]=value;
    await pg.close();
  }
});

test('a store redaction also deletes that store\'s saved notices',async()=>{
  const pg=await setup();
  await event(pg,{status:'processed',received:ago(1)});
  await event(pg,{status:'failed',received:ago(1)});
  await event(pg,{store:'456',status:'processed',received:ago(1)});
  await event(pg,{provider:'shopify',store:'123',status:'processed',received:ago(1)});
  const result=await database.redactStoreCustomerData('u','tiendanube','123');
  assert.equal(result.events,2);
  assert.deepEqual((await pg.query('SELECT provider,external_store_id FROM webhook_events ORDER BY id')).rows,[{provider:'tiendanube',external_store_id:'456'},{provider:'shopify',external_store_id:'123'}]);
  await pg.close();
});

// Un aviso de venta de Shopify, con los datos del comprador que manda Shopify.
const orderNotice={id:5551234567,email:'ana@example.com',phone:'+5491155556666',customer:{id:1,first_name:'Ana',last_name:'Pérez',email:'ana@example.com'},shipping_address:{address1:'Calle 123',city:'Rosario',zip:'2000'},line_items:[{id:1,title:'Remera'}],note:'tocar timbre \u0000'};

test('Shopify notices keep only what the retry needs: shop, topic, the resource number and the Rentia charge',()=>{
  const shop='casa.myshopify.com';
  assert.deepEqual(JSON.parse(shopify.storedShopifyNotice(shop,'orders/create',orderNotice)),{shop,topic:'orders/create',payload:{id:5551234567}});
  const charge={app_subscription:{admin_graphql_api_id:'gid://shopify/AppSubscription/9',name:'Pro',status:'ACTIVE',admin_graphql_api_shop_id:'gid://shopify/Shop/1'}};
  assert.deepEqual(JSON.parse(shopify.storedShopifyNotice(shop,'app_subscriptions/update',charge)),{shop,topic:'app_subscriptions/update',payload:{app_subscription:{admin_graphql_api_id:'gid://shopify/AppSubscription/9'}}});
  assert.deepEqual(JSON.parse(shopify.storedShopifyNotice(shop,'app/uninstalled',{id:5,name:'Casa',email:'dueno@example.com'})),{shop,topic:'app/uninstalled',payload:{id:5}});
  assert.ok(!shopify.storedShopifyNotice(shop,'orders/create',orderNotice).includes('ana@example.com'));
});

test('migration 0045 strips the Shopify notices already saved and leaves other platforms alone',async()=>{
  const pg=await setup();
  const full=topic=>JSON.stringify({shop:'casa.myshopify.com',topic,payload:topic==='app_subscriptions/update'?{app_subscription:{admin_graphql_api_id:'gid://shopify/AppSubscription/9',name:'Pro'}}:orderNotice});
  await event(pg,{provider:'shopify',store:'casa.myshopify.com',status:'failed',received:ago(1),payload:full('orders/create'),type:'orders/create',resource:'5551234567'});
  await event(pg,{provider:'shopify',store:'casa.myshopify.com',status:'processed',received:ago(1),payload:full('app_subscriptions/update'),type:'app_subscriptions/update',resource:null});
  await event(pg,{provider:'shopify',store:'casa.myshopify.com',status:'processed',received:ago(1),payload:JSON.stringify({shop:'casa.myshopify.com',topic:'products/delete',payload:{}}),type:'products/delete',resource:null});
  await event(pg,{status:'processed',received:ago(1),payload:'{"store_id":123,"event":"order/created","id":55}'});
  await pg.exec(readFileSync(new URL('../migrations/0045_retention.sql',import.meta.url),'utf8'));
  const rows=(await pg.query('SELECT provider,payload_json FROM webhook_events ORDER BY id')).rows.map(row=>[row.provider,JSON.parse(row.payload_json)]);
  assert.deepEqual(rows,[
    ['shopify',{shop:'casa.myshopify.com',topic:'orders/create',payload:{id:'5551234567'}}], // el reintento lo lee como texto
    ['shopify',{shop:'casa.myshopify.com',topic:'app_subscriptions/update',payload:{app_subscription:{admin_graphql_api_id:'gid://shopify/AppSubscription/9'}}}],
    ['shopify',{shop:'casa.myshopify.com',topic:'products/delete',payload:{}}],
    ['tiendanube',{store_id:123,event:'order/created',id:55}],
  ]);
  // Volver a pasarla no cambia nada.
  await pg.exec(readFileSync(new URL('../migrations/0045_retention.sql',import.meta.url),'utf8'));
  assert.deepEqual((await pg.query('SELECT provider,payload_json FROM webhook_events ORDER BY id')).rows.map(row=>[row.provider,JSON.parse(row.payload_json)]),rows);
  await pg.close();
});

test('a failed Shopify notice saved without buyer data is retried and imports the product',async()=>{
  const pg=await setup();
  const shop='casa.myshopify.com';
  await shopify.saveShopifyConnection('u',shop,{access:'shpat_fixture',refresh:null,expiresAt:null,refreshExpiresAt:null},'read_orders,read_products');
  const requests=[];let fail=true;
  const original=globalThis.fetch;
  globalThis.fetch=async(url,init)=>{
    requests.push(JSON.parse(init.body));
    if(fail)return new Response('bad',{status:400});
    return Response.json({data:{product:{id:'gid://shopify/Product/42',legacyResourceId:'42',title:'Remera',status:'ACTIVE',variants:{nodes:[{id:'gid://shopify/ProductVariant/7',legacyResourceId:'7',sku:'R1',price:'100',inventoryQuantity:3,inventoryItem:{tracked:true,unitCost:{amount:'40'}}}]}}}});
  };
  try {
    const raw=JSON.stringify({id:42,title:'Remera',vendor:'Casa',body_html:'<p>hola</p>',variants:[{id:7,sku:'R1'}]});
    await assert.rejects(shopify.handleShopifyWebhook(raw,shop,'products/update','delivery-1'));
    const saved=(await pg.query("SELECT status,payload_json FROM webhook_events WHERE provider='shopify'")).rows[0];
    assert.equal(saved.status,'failed');
    assert.deepEqual(JSON.parse(saved.payload_json),{shop,topic:'products/update',payload:{id:42}});
    await pg.query("UPDATE webhook_events SET next_retry_at=NULL");
    fail=false;
    assert.deepEqual(await shopify.retryFailedShopifyWebhooks('u'),{queued:1,recovered:1,failed:0});
    assert.equal(requests.at(-1).variables.id,'gid://shopify/Product/42');
    assert.equal((await pg.query("SELECT status FROM webhook_events WHERE provider='shopify'")).rows[0].status,'processed');
    assert.equal(await count(pg,"SELECT COUNT(*) AS n FROM products WHERE user_id='u' AND provider='shopify' AND external_product_id='42'"),1);
  } finally { globalThis.fetch=original;await pg.close(); }
});
