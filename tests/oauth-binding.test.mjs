import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {createTestDatabase} from './helpers/postgres.mjs';

// Los pedidos de permiso de Tiendanube, Meta, Google Ads y TikTok quedan atados al navegador y a la
// sesión de Rentia que los empezó: nadie puede mandarle a otra persona su link de permiso para quedarse
// con la tienda o las campañas de ella. Y el ingreso directo desde Shopify solo funciona en el navegador
// que hizo el pedido de permiso.
globalThis.__clerk={userId:null,orgId:null,role:'org:admin'};
const clerkStub=`
export async function auth(){return {userId:globalThis.__clerk.userId,orgId:globalThis.__clerk.orgId,orgRole:globalThis.__clerk.orgId?globalThis.__clerk.role:undefined};}
export async function clerkClient(){return {organizations:{getOrganizationMembershipList:async()=>({data:[{role:globalThis.__clerk.role}]})}};}`;
const headersStub='export async function cookies(){return {get:()=>undefined};}';
// lib/tiendanube.ts no se puede cargar sin compilar (importa tipos como valores): se reemplaza por lo mínimo.
const tiendanubeStub='export async function ensureTiendanubeWebhooks(){throw new Error(\'offline\');} export async function tiendanubeStoreName(){return \'Tienda de la víctima\';} export function tiendanubeWebhookUrl(url){return url;}';
registerHooks({resolve(specifier,context,next){
  if(specifier==='@clerk/nextjs/server')return {url:'data:text/javascript,'+encodeURIComponent(clerkStub),shortCircuit:true};
  if(specifier==='next/headers')return {url:'data:text/javascript,'+encodeURIComponent(headersStub),shortCircuit:true};
  if(/\/lib\/tiendanube$/.test(specifier))return {url:'data:text/javascript,'+encodeURIComponent(tiendanubeStub),shortCircuit:true};
  if(specifier==='next/server')return next('next/server.js',context);
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
}});

process.env.TOKEN_ENCRYPTION_KEY=Buffer.alloc(32,7).toString('base64');
process.env.TIENDANUBE_CLIENT_ID='1';
process.env.TIENDANUBE_CLIENT_SECRET='secret';
const {setDatabase}=await import('../db/client.ts');
const database=await import('../db/database.ts');
const binding=await import('../lib/oauth-binding.ts');
const shopifyOAuth=await import('../lib/shopify-oauth.ts');
const metaStart=await import('../app/api/integrations/meta/start/route.ts');
const metaCallback=await import('../app/api/integrations/meta/callback/route.ts');
const tiktokCallback=await import('../app/api/integrations/tiktok/callback/route.ts');
const googleCallback=await import('../app/api/integrations/google/callback/route.ts');
const tiendanubeStart=await import('../app/api/integrations/tiendanube/start/route.ts');
const tiendanubeCallback=await import('../app/api/integrations/tiendanube/callback/route.ts');
const shopifySignIn=await import('../app/api/integrations/shopify/signin/route.ts');

const origin='https://rentia.example.invalid';
const now='2026-12-15T10:00:00.000Z';
const as=(userId,orgId,role='org:admin')=>{ globalThis.__clerk={userId,orgId,role}; };

async function seed() {
  const {pg,driver}=await createTestDatabase();setDatabase(driver);
  for(const id of ['a','b']){
    await pg.query("INSERT INTO accounts (user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES ($1,$2,'Owner','Store',$3,$3,$3)",[id,`${id}@example.invalid`,now]);
    await pg.query('INSERT INTO store_identity_links (store_user_id,clerk_organization_id,owner_clerk_user_id,created_at,updated_at) VALUES ($1,$2,$3,$4,$4)',[id,`org_${id}`,`user_${id}`,now]);
  }
  return pg;
}
const cookieFrom=response=>response.headers.getSetCookie().map(value=>value.split(';')[0]).filter(value=>!value.endsWith('='));
const errorOf=response=>new URL(response.headers.get('location')).searchParams.get('error');
const callback=(handler,path,query,cookies=[])=>handler.GET(new Request(`${origin}${path}?${new URLSearchParams(query)}`,{headers:cookies.length?{cookie:cookies.join('; ')}:{}}));

// La cuenta 'a' empieza la conexión de Meta en su navegador.
async function startMeta() {
  process.env.META_APP_ID='meta-app';process.env.META_APP_SECRET='meta-secret';
  as('user_a','org_a');
  const response=await metaStart.GET(new Request(`${origin}/api/integrations/meta/start`));
  const state=new URL(response.headers.get('location')).searchParams.get('state');
  const cookies=cookieFrom(response);
  // Sin credenciales de Meta la vuelta se detiene justo después de los controles de navegador y sesión.
  delete process.env.META_APP_ID;delete process.env.META_APP_SECRET;
  return {state,cookies};
}

test('the OAuth state is used once, only before it expires and only by the account that created it',async()=>{
  const pg=await seed();
  await database.createOAuthState('a','meta','s1');
  assert.equal(await database.consumeOAuthState('s1','meta','b'),null,'another account cannot use it');
  assert.equal(await database.consumeOAuthState('s1','tiktok','a'),null,'nor another provider');
  assert.equal(await database.consumeOAuthState('s1','meta','a'),'a');
  assert.equal(await database.consumeOAuthState('s1','meta','a'),null,'only once');
  await database.createOAuthState('a','meta','s2');
  await pg.query("UPDATE oauth_states SET expires_at='2000-01-01T00:00:00.000Z' WHERE state='s2'");
  assert.equal(await database.consumeOAuthState('s2','meta'),null,'an expired state is rejected');
  // Dos vueltas al mismo tiempo con el mismo estado: solo una lo usa.
  await database.createOAuthState('a','meta','s3');
  const both=await Promise.all([database.consumeOAuthState('s3','meta','a'),database.consumeOAuthState('s3','meta','a')]);
  assert.deepEqual(both.filter(Boolean),['a']);
});

test('starting a connection sets a short-lived HttpOnly cookie per provider bound to the state',async()=>{
  await seed();
  const {state,cookies}=await startMeta();
  assert.match(state,/^[a-f0-9]{32}$/);
  assert.equal(cookies.length,1);
  assert.match(cookies[0],/^__Host-rentia_oauth_meta=[a-f0-9]{64}$/);
  as('user_a','org_a');
  process.env.META_APP_ID='meta-app';process.env.META_APP_SECRET='meta-secret';
  const raw=(await metaStart.GET(new Request(`${origin}/api/integrations/meta/start`))).headers.getSetCookie().join('\n');
  delete process.env.META_APP_ID;delete process.env.META_APP_SECRET;
  assert.match(raw,/HttpOnly; Secure; SameSite=Lax/);
  assert.match(raw,/Max-Age=1800/);
  assert.ok(!cookies[0].includes(state),'the cookie does not reveal the state');
  assert.notEqual(binding.oauthBindingCookieName('meta'),binding.oauthBindingCookieName('tiktok'));
});

test('the Meta callback rejects a return without the cookie of the browser that started it',async()=>{
  const pg=await seed();
  const {state}=await startMeta();
  // La víctima (otra cuenta, o sin cuenta) vuelve de Facebook con el estado del atacante.
  as('user_b','org_b');
  const response=await callback(metaCallback,'/api/integrations/meta/callback',{code:'victim-code',state});
  assert.equal(errorOf(response),'meta_state');
  assert.match(response.headers.getSetCookie().join('\n'),/__Host-rentia_oauth_meta=; Path=\/; Max-Age=0/,'the cookie is cleared');
  assert.equal(Number((await pg.query("SELECT COUNT(*) AS n FROM integrations WHERE provider='meta'")).rows[0].n),0);
  assert.equal(Number((await pg.query('SELECT COUNT(*) AS n FROM oauth_states WHERE state=$1',[state])).rows[0].n),1,'the state is not burned');
});

test('the Meta callback rejects a different session, no session, a member, or a cookie for another state',async()=>{
  await seed();
  const {state,cookies}=await startMeta();
  as('user_b','org_b');
  assert.equal(errorOf(await callback(metaCallback,'/api/integrations/meta/callback',{code:'c',state},cookies)),'meta_state','another account in the same browser');
  as(null,null);
  assert.equal(errorOf(await callback(metaCallback,'/api/integrations/meta/callback',{code:'c',state},cookies)),'oauth_session','signed out');
  as('user_member','org_a','org:member');
  assert.equal(errorOf(await callback(metaCallback,'/api/integrations/meta/callback',{code:'c',state},cookies)),'oauth_session','a read-only member');
  const other=await startMeta();
  as('user_a','org_a');
  assert.equal(errorOf(await callback(metaCallback,'/api/integrations/meta/callback',{code:'c',state},other.cookies)),'meta_state','a cookie minted for another state');
  // El dueño correcto, en su navegador: pasa los controles (y se frena recién por las credenciales de Meta).
  assert.equal(errorOf(await callback(metaCallback,'/api/integrations/meta/callback',{code:'c',state},cookies)),'meta_credentials');
  assert.equal(errorOf(await callback(metaCallback,'/api/integrations/meta/callback',{code:'c',state},cookies)),'meta_state','the state works only once');
});

test('TikTok and Google Ads callbacks require the same binding',async()=>{
  await seed();
  for (const [provider,handler,path,codeName] of [['tiktok',tiktokCallback,'/api/integrations/tiktok/callback','auth_code'],['google_ads',googleCallback,'/api/integrations/google/callback','code']]) {
    as('user_a','org_a');
    const started=await binding.startOAuthBinding({id:'a',email:'a@example.invalid',name:'Owner',role:'owner',clerkUserId:'user_a',organizationId:'org_a',ownerClerkUserId:'user_a',authProvider:'clerk'},provider);
    const cookie=started.cookie.split(';')[0];
    as('user_b','org_b');
    assert.equal(errorOf(await callback(handler,path,{[codeName]:'c',state:started.state},[])),`${provider}_state`,`${provider}: missing cookie`);
    assert.equal(errorOf(await callback(handler,path,{[codeName]:'c',state:started.state},[cookie])),`${provider}_state`,`${provider}: different session`);
    as('user_a','org_a');
    assert.equal(errorOf(await callback(handler,path,{[codeName]:'c',state:started.state},[cookie])),`${provider}_credentials`,`${provider}: same browser and session`);
  }
});

test('a Tiendanube return that is not bound to the browser never connects the store to the state owner',async()=>{
  const pg=await seed();
  const realFetch=globalThis.fetch;
  globalThis.fetch=async url=>String(url).includes('/apps/authorize/token')
    ?Response.json({access_token:'victim-token',token_type:'bearer',scope:'read_orders',user_id:777})
    :String(url).endsWith('/store')?Response.json({name:{es:'Tienda de la víctima'}}):new Response('{}',{status:403});
  try {
    // El atacante empieza la conexión con su cuenta y manda el link a la víctima.
    as('user_a','org_a');
    const start=await tiendanubeStart.GET(new Request(`${origin}/api/integrations/tiendanube/start`));
    const state=new URL(start.headers.get('location')).searchParams.get('state');
    assert.match(cookieFrom(start)[0],/^__Host-rentia_oauth_tiendanube=/);
    as(null,null);
    const response=await callback(tiendanubeCallback,'/api/integrations/tiendanube/callback',{code:'victim-code',state});
    assert.equal(new URL(response.headers.get('location')).pathname,'/registro','the store waits in the victim browser');
    assert.match(response.headers.getSetCookie().join('\n'),/__Host-rentia_tn_install=/);
    assert.equal(Number((await pg.query("SELECT COUNT(*) AS n FROM integrations WHERE provider='tiendanube'")).rows[0].n),0,'nothing is connected to the attacker');
    assert.equal(Number((await pg.query("SELECT COUNT(*) AS n FROM pending_installs WHERE store_id='777'")).rows[0].n),1);
    // La persona que empezó, en su navegador y con su sesión: se conecta a su cuenta.
    as('user_b','org_b');
    const own=await tiendanubeStart.GET(new Request(`${origin}/api/integrations/tiendanube/start`));
    const ownState=new URL(own.headers.get('location')).searchParams.get('state');
    const done=await callback(tiendanubeCallback,'/api/integrations/tiendanube/callback',{code:'own-code',state:ownState},cookieFrom(own));
    assert.equal(new URL(done.headers.get('location')).searchParams.get('connected'),'tiendanube');
    assert.deepEqual((await pg.query("SELECT user_id FROM integrations WHERE provider='tiendanube'")).rows,[{user_id:'b'}]);
  } finally { globalThis.fetch=realFetch; }
});

test('the Tiendanube sign-in notice never echoes a store name from the address',async()=>{
  const {readFile}=await import('node:fs/promises');
  const notice=await readFile(new URL('../components/install-notice.tsx',import.meta.url),'utf8');
  assert.ok(!notice.includes("params.get('tienda')"));
  const route=await readFile(new URL('../app/api/integrations/tiendanube/callback/route.ts',import.meta.url),'utf8');
  assert.ok(!route.includes("searchParams.set('tienda'"));
});

test('the Shopify sign-in pass is only handed to the browser holding its sealed cookie, once',async()=>{
  const key=process.env.TOKEN_ENCRYPTION_KEY;
  const pass={ticket:'ticket_123',next:'/panel?section=integraciones',clerkUserId:'user_a',account:'Casa Norte',shop:'casa-norte.myshopify.com'};
  const header=await shopifyOAuth.shopifySignInCookie(pass,key);
  assert.match(header,/^__Host-rentia_sh_signin=[^;]+; Path=\/; Max-Age=300; HttpOnly; Secure; SameSite=Lax$/);
  assert.ok(!header.includes('ticket_123'),'the pass is encrypted');
  const cookie=header.split(';')[0];
  const request=(cookies,from=origin)=>new Request(`${origin}/api/integrations/shopify/signin`,{method:'POST',headers:{...(cookies?{cookie:cookies}:{}),...(from?{origin:from}:{})}});
  const read=await shopifyOAuth.readShopifySignIn(request(cookie),key);
  assert.equal(read.ticket,'ticket_123');
  assert.equal(read.next,'/panel?section=integraciones');
  assert.equal(await shopifyOAuth.readShopifySignIn(request(cookie),key,Date.now()+301*1000),null,'it expires');
  assert.equal(await shopifyOAuth.readShopifySignIn(request(cookie.slice(0,-4)+'AAAA'),key),null,'a tampered cookie is rejected');
  assert.equal(await shopifyOAuth.readShopifySignIn(request(cookie),Buffer.alloc(32,9).toString('base64')),null,'another key cannot open it');
  const unsafe=await shopifyOAuth.shopifySignInCookie({...pass,next:'https://evil.example/panel'},key);
  assert.equal((await shopifyOAuth.readShopifySignIn(request(unsafe.split(';')[0]),key)).next,'/panel');
  // La página lo pide con POST desde el mismo sitio; la cookie se borra al leerla.
  const ok=await shopifySignIn.POST(request(cookie));
  assert.equal(ok.status,200);
  assert.equal((await ok.json()).pass.ticket,'ticket_123');
  assert.match(ok.headers.getSetCookie().join('\n'),/__Host-rentia_sh_signin=; Path=\/; Max-Age=0/);
  assert.equal((await shopifySignIn.POST(request(''))).status,404,'without the cookie (a link sent to someone else) there is no pass');
  assert.equal((await shopifySignIn.POST(request(cookie,'https://evil.example'))).status,403,'other sites cannot ask for it');
});

test('the Shopify callback no longer puts the sign-in pass in the address or reopens a disconnected shop',async()=>{
  const {readFile}=await import('node:fs/promises');
  const direct=await readFile(new URL('../lib/shopify-direct.ts',import.meta.url),'utf8');
  assert.ok(!direct.includes('target.hash'),'no pass after "#"');
  // F26 (mail sin verificar) queda pendiente hasta que Shopify apruebe la app: ver lib/shopify-direct.ts.
  const route=await readFile(new URL('../app/api/integrations/shopify/callback/route.ts',import.meta.url),'utf8');
  assert.ok(!route.includes('owner||await getPreviousIntegrationUser'),'a disconnected shop does not give a sign-in pass');
  assert.match(route,/if \(await getPreviousIntegrationUser\('shopify',shop\)\) return holdInstall\('\/ingresar\?origen=shopify'\);/);
  const page=await readFile(new URL('../app/ingresar/shopify/page.tsx',import.meta.url),'utf8');
  assert.ok(!page.includes("params.get('ticket')"),'the page does not take a pass from the address');
  assert.match(page,/Cambiar de cuenta/,'another open session is not closed without asking');
});

test('pending installs are claimed only after an explicit confirmation',async()=>{
  const {readFile}=await import('node:fs/promises');
  const panel=await readFile(new URL('../app/panel/page.tsx',import.meta.url),'utf8');
  const onboarding=await readFile(new URL('../app/onboarding/page.tsx',import.meta.url),'utf8');
  for (const [name,source,handler] of [['panel',panel,'confirmPendingInstall'],['onboarding',onboarding,'confirmInstall']]) {
    assert.match(source,new RegExp(`onClick=\\{\\(\\)=>void ${handler}\\(\\)\\}>\\{[^}]*'Conectar esta tienda'`),`${name}: the claim runs from the "Conectar esta tienda" button`);
  }
  assert.ok(!panel.includes("then(async data=>{if(!data?.pending)return;const response=await fetch('/api/integrations/tiendanube/claim',{method:'POST'})"),'the panel no longer claims on load');
});

test('the permission to pause campaigns is only asked for when the Rentia owner requests it',async()=>{
  const pg=await seed();process.env.META_APP_ID='1';process.env.META_APP_SECRET='secret';process.env.META_LOGIN_CONFIG_ID='55';
  as('user_a','org_a');
  const start=async query=>{const response=await metaStart.GET(new Request(`${origin}/api/integrations/meta/start${query}`));return new URL(response.headers.get('location')).searchParams;};
  // Una tienda cualquiera sigue con los permisos de lectura aunque escriba la dirección a mano.
  for(const query of ['','?control=1','?control=launch']){const params=await start(query);assert.equal(params.get('scope'),'ads_read,business_management');assert.equal(params.get('config_id'),'55');}
  process.env.RENTIA_ADS_CONTROL_PUBLIC='1';
  try {
    const params=await start('?control=1');
    assert.equal(params.get('scope'),'ads_read,business_management,ads_management');assert.equal(params.get('config_id'),null);
    // Para crear anuncios, además, ver las páginas con las que se publica.
    assert.equal((await start('?control=launch')).get('scope'),'ads_read,business_management,ads_management,pages_show_list,pages_read_engagement');
    assert.equal((await start('')).get('scope'),'ads_read,business_management');
  } finally { delete process.env.RENTIA_ADS_CONTROL_PUBLIC;delete process.env.META_LOGIN_CONFIG_ID; }
  await pg.close?.();
});
