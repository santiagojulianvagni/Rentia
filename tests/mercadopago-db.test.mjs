import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {createTestDatabase} from './helpers/postgres.mjs';

// Mercado Pago de la tienda contra la base (PGlite) y las rutas de verdad: conectar (permiso atado al
// navegador), tokens cifrados, foto por tienda, «Actualizar ahora» con espera, la opción del Cashflow,
// la renovación diaria del permiso y desconectar. Mercado Pago se simula con un fetch falso.
globalThis.__clerk={userId:null,orgId:null,role:'org:admin'};
const clerkStub=`
export async function auth(){return {userId:globalThis.__clerk.userId,orgId:globalThis.__clerk.orgId,orgRole:globalThis.__clerk.orgId?globalThis.__clerk.role:undefined};}
export async function clerkClient(){return {organizations:{getOrganizationMembershipList:async()=>({data:[{role:globalThis.__clerk.role}]})}};}`;
const headersStub='export async function cookies(){return {get:()=>undefined};}';
registerHooks({resolve(specifier,context,next){
  if(specifier==='@clerk/nextjs/server')return {url:'data:text/javascript,'+encodeURIComponent(clerkStub),shortCircuit:true};
  if(specifier==='next/headers')return {url:'data:text/javascript,'+encodeURIComponent(headersStub),shortCircuit:true};
  if(specifier==='next/server')return next('next/server.js',context);
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
}});

process.env.TOKEN_ENCRYPTION_KEY=Buffer.alloc(32,9).toString('base64');
process.env.MP_OAUTH_CLIENT_ID='4242';
process.env.MP_OAUTH_CLIENT_SECRET='mp-secret';
const origin='https://rentia.example.invalid';
process.env.RENTIA_PUBLIC_ORIGIN=origin;
const {setDatabase}=await import('../db/client.ts');
const sync=await import('../server/mercadopago-sync.ts');
const {getReceivables}=await import('../lib/receivables.ts');
const start=await import('../app/api/integrations/mercadopago/start/route.ts');
const callback=await import('../app/api/integrations/mercadopago/callback/route.ts');
const disconnect=await import('../app/api/integrations/mercadopago/disconnect/route.ts');
const api=await import('../app/api/mercadopago/route.ts');
const mpDb=await import('../db/mercadopago.ts');
const status=await import('../app/api/integrations/mercadopago/status/route.ts');
const {forgetPermissionsCache}=await import('../server/team-permissions.ts');
const {decryptToken}=await import('../lib/token-crypto.ts');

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

// Mercado Pago falso: token, búsqueda de pagos (2 páginas en la de liberaciones) y saldo que no responde.
const calls=[];
let balanceStatus=404,searchStatus=200;
let tokenReply=()=>({status:200,body:{access_token:'APP_USR-store-access',refresh_token:'TG-store-refresh',expires_in:15552000,user_id:777001,scope:'read offline_access',live_mode:true}});
const day=offset=>new Date(Date.now()+offset*86400000).toISOString();
function payment(id,over={}) {
  return {id,status:'approved',currency_id:'ARS',marketplace:'NONE',date_created:day(-1),date_approved:day(-1),date_last_updated:day(-1),money_release_date:day(3),money_release_status:'pending',transaction_amount:10000,transaction_amount_refunded:0,transaction_details:{net_received_amount:9000},fee_details:[{type:'mercadopago_fee',amount:1000,fee_payer:'collector'}],...over};
}
const releasePages=[Array.from({length:100},(_,index)=>payment(1000+index)),[payment(2000,{marketplace:'MELI',transaction_details:{net_received_amount:5000}})]];
globalThis.fetch=async(input,init={})=>{
  const url=new URL(String(input));
  calls.push({url,init});
  if(url.pathname==='/oauth/token'){const reply=tokenReply(JSON.parse(init.body));return Response.json(reply.body,{status:reply.status});}
  if(url.pathname==='/v1/payments/search'){
    if(searchStatus!==200)return Response.json({message:'no'},{status:searchStatus});
    assert.equal(init.headers.authorization,'Bearer APP_USR-store-access','siempre con el token de la tienda');
    assert.equal(url.searchParams.get('collector.id'),'777001');
    const offset=Number(url.searchParams.get('offset'));
    if(url.searchParams.get('range')==='money_release_date'){const page=releasePages[offset/100]||[];return Response.json({paging:{total:101,limit:100,offset},results:page});}
    return Response.json({paging:{total:1,limit:100,offset},results:offset?[]:[payment(3000,{status:'in_mediation',transaction_amount:55000})]});
  }
  if(url.pathname.endsWith('/mercadopago_account/balance'))return Response.json({message:'no'},{status:balanceStatus});
  throw new Error(`unexpected ${url}`);
};

const cookieFrom=response=>response.headers.getSetCookie().map(value=>value.split(';')[0]).filter(value=>!value.endsWith('='));
const query=response=>new URL(response.headers.get('location')).searchParams;
const get=()=>api.GET(new Request(`${origin}/api/mercadopago`));
const post=(body,headers={origin})=>api.POST(new Request(`${origin}/api/mercadopago`,{method:'POST',headers:{'content-type':'application/json',...headers},body:JSON.stringify(body)}));

async function connect(pg) {
  as('user_a','org_a');
  const started=await start.GET(new Request(`${origin}/api/integrations/mercadopago/start`));
  const location=new URL(started.headers.get('location'));
  const cookies=cookieFrom(started);
  const back=await callback.GET(new Request(`${origin}/api/integrations/mercadopago/callback?${new URLSearchParams({code:'TG-code-1',state:location.searchParams.get('state')})}`,{headers:{cookie:cookies.join('; ')}}));
  return {location,cookies,back,row:(await pg.query("SELECT * FROM mercadopago_accounts WHERE user_id='a'")).rows[0]};
}

test('connecting: authorization URL, browser-bound return, encrypted tokens and a first summary',async()=>{
  const pg=await seed();calls.length=0;
  const {location,cookies,back,row}=await connect(pg);
  assert.equal(location.origin+location.pathname,'https://auth.mercadopago.com.ar/authorization');
  assert.equal(location.searchParams.get('redirect_uri'),`${origin}/api/integrations/mercadopago/callback`);
  assert.equal(location.searchParams.get('platform_id'),'mp');
  assert.match(cookies[0],/^__Host-rentia_oauth_mercadopago=[a-f0-9]{64}$/);
  assert.equal(query(back).get('mp'),'connected');assert.equal(query(back).get('section'),'mercado-pago');
  const exchange=JSON.parse(calls.find(call=>call.url.pathname==='/oauth/token').init.body);
  assert.deepEqual(exchange,{client_id:'4242',client_secret:'mp-secret',grant_type:'authorization_code',code:'TG-code-1',redirect_uri:`${origin}/api/integrations/mercadopago/callback`});
  assert.equal(row.mp_user_id,'777001');
  assert.ok(!JSON.stringify(row).includes('APP_USR-store-access')&&!JSON.stringify(row).includes('TG-store-refresh'),'tokens cifrados');
  const summary=JSON.parse(row.summary_json);
  assert.equal(summary.releases.total,100*9000+5000,'las dos páginas');
  assert.equal(summary.releases.meliTotal,5000);
  assert.equal(summary.mediations.amount,55000);
  assert.equal(summary.balance,null,'sin saldo si Mercado Pago no lo da');
  // La misma vuelta no sirve dos veces, ni en otro navegador.
  const again=await callback.GET(new Request(`${origin}/api/integrations/mercadopago/callback?${new URLSearchParams({code:'x',state:location.searchParams.get('state')})}`,{headers:{cookie:cookies.join('; ')}}));
  assert.equal(query(again).get('mp_error'),'state');
  assert.equal(query(await callback.GET(new Request(`${origin}/api/integrations/mercadopago/callback?error=access_denied&state=abc`))).get('mp_error'),'denied');
  await pg.close();
});

test('the API shows the summary only to its own store, never tokens; refresh waits; cashflow switch feeds receivables',async()=>{
  const pg=await seed();
  await connect(pg);
  let body=await (await get()).json();
  assert.equal(body.available,true);
  assert.equal(body.connection.summary.releases.total,905000);
  assert.ok(!JSON.stringify(body).includes('APP_USR')&&!JSON.stringify(body).includes('encrypted'));
  as('user_b','org_b');
  assert.equal((await (await get()).json()).connection,null,'otra tienda no ve nada');
  assert.equal((await post({action:'refresh'})).status,409,'otra tienda no tiene conexión');
  as('user_a','org_a');
  assert.equal((await post({action:'refresh'},{})).status,403,'sin origen no se acepta');
  assert.equal((await post({action:'borrar'})).status,400);
  const first=await post({action:'refresh'});
  assert.equal(first.status,200);
  assert.equal((await post({action:'refresh'})).status,429,'espera mínima entre actualizaciones');
  // Plata por cobrar del Cashflow: sin Mercado Libre y solo con la opción prendida.
  const today=new Date(Date.now()-3*3600000).toISOString().slice(0,10);
  let receivables=await getReceivables('a',today);
  assert.equal(receivables.mercadoPago.amount,900000);
  assert.equal(receivables.mercadoPago.days.length,1);
  body=await (await post({action:'cashflow',enabled:false})).json();
  assert.equal(body.connection.useInCashflow,false);
  receivables=await getReceivables('a',today);
  assert.equal(receivables.mercadoPago,null);
  assert.equal((await getReceivables('b',today)).mercadoPago,null);
  // Un miembro que solo ve Finanzas no puede cambiar nada.
  as('user_member','org_a','org:member');
  assert.equal((await post({action:'cashflow',enabled:true})).status,403);
  assert.equal((await get()).status,200);
  // Quien maneja las conexiones pero no ve Finanzas: no ve la plata, pero la tarjeta de Integraciones sí sabe el estado.
  await pg.query(`INSERT INTO team_permissions (user_id,member_key,permissions,updated_at) VALUES ('a','user_member','{"configuracion":"edit","finanzas":"none"}'::jsonb,$1)`,[now]);
  forgetPermissionsCache();
  assert.equal((await get()).status,403);
  const card=await status.GET(new Request(`${origin}/api/integrations/mercadopago/status`));
  assert.equal(card.status,200);
  const cardBody=await card.json();
  assert.deepEqual(Object.keys(cardBody).sort(),['available','connection']);
  assert.equal(cardBody.available,true);assert.equal(cardBody.connection.status,'connected');assert.equal(cardBody.connection.mpUserId,'777001');
  assert.ok(!JSON.stringify(cardBody).includes('summary')&&!JSON.stringify(cardBody).includes('APP_USR'),'sin plata ni tokens');
  as('user_b','org_b');
  assert.equal((await (await status.GET(new Request(`${origin}/api/integrations/mercadopago/status`))).json()).connection,null,'otra tienda no ve nada');
  await pg.close();
});

test('daily job renews tokens that expire soon; a rejected refresh asks to reconnect; disconnect deletes everything',async()=>{
  const pg=await seed();
  await connect(pg);
  await pg.query("UPDATE mercadopago_accounts SET expires_at=$1,fetched_at='2000-01-01T00:00:00.000Z' WHERE user_id='a'",[day(10)]);
  let refreshBody=null;
  tokenReply=body=>{refreshBody=body;return {status:200,body:{access_token:'APP_USR-store-access',refresh_token:'TG-store-refresh-2',expires_in:15552000,user_id:777001}};};
  const result=await sync.dailyMercadoPagoRefresh({budgetMs:30_000});
  assert.deepEqual(refreshBody,{client_id:'4242',client_secret:'mp-secret',grant_type:'refresh_token',refresh_token:'TG-store-refresh'});
  assert.equal(result.renewed,1);assert.equal(result.refreshed,1);
  let row=(await pg.query("SELECT * FROM mercadopago_accounts WHERE user_id='a'")).rows[0];
  assert.ok(Date.parse(row.expires_at)>Date.now()+170*86400000,'vence en 180 días de nuevo');
  // Mercado Pago rechaza el refresh token: hay que volver a conectar, lo guardado queda.
  await pg.query("UPDATE mercadopago_accounts SET expires_at=$1 WHERE user_id='a'",[day(5)]);
  tokenReply=()=>({status:400,body:{error:'invalid_grant'}});
  await sync.dailyMercadoPagoRefresh({budgetMs:30_000});
  row=(await pg.query("SELECT * FROM mercadopago_accounts WHERE user_id='a'")).rows[0];
  assert.equal(row.status,'reauthorize');assert.ok(row.summary_json);
  as('user_a','org_a');
  assert.equal((await post({action:'refresh'})).status,409,'sin permiso vigente no consulta');
  assert.equal((await disconnect.POST(new Request(`${origin}/api/integrations/mercadopago/disconnect`,{method:'POST',headers:{origin}}))).status,200);
  assert.equal(Number((await pg.query('SELECT COUNT(*) AS n FROM mercadopago_accounts')).rows[0].n),0);
  tokenReply=()=>({status:200,body:{access_token:'APP_USR-store-access',refresh_token:'TG-store-refresh',expires_in:15552000,user_id:777001}});
  await pg.close();
});

test('a 401 on the optional balance call keeps the connection; a 401 on the payment search asks to reconnect',async()=>{
  const pg=await seed();
  balanceStatus=401;
  try {
    const {back,row}=await connect(pg);
    assert.equal(query(back).get('mp'),'connected');
    assert.equal(row.status,'connected','el saldo no es necesario: no pide volver a conectar');
    assert.equal(JSON.parse(row.summary_json).balance,null);
    searchStatus=401;
    const result=await sync.refreshMercadoPagoSummary('a',{deadline:Date.now()+30_000});
    assert.equal(result.error,'reauthorize');
    assert.equal((await mpDb.getMercadoPagoRow('a')).status,'reauthorize');
  } finally {balanceStatus=404;searchStatus=200;await pg.close();}
});

test('a late token renewal never overwrites newer tokens nor marks a healthy connection to reconnect',async()=>{
  const pg=await seed();
  try {
    await connect(pg);
    const stale=await mpDb.getMercadoPagoRow('a');
    // La tienda vuelve a conectar mientras la tarea diaria tenía la fila vieja (nuevo cifrado, nuevos tokens).
    tokenReply=()=>({status:200,body:{access_token:'APP_USR-store-access',refresh_token:'TG-reconnected',expires_in:15552000,user_id:777001,scope:'read offline_access',live_mode:true}});
    await connect(pg);
    const fresh=await mpDb.getMercadoPagoRow('a');
    assert.notEqual(fresh.encrypted_refresh_token,stale.encrypted_refresh_token);
    // 1) Mercado Pago rechaza el refresh token viejo: no marca «volver a conectar», usa los tokens de la tabla.
    tokenReply=()=>({status:400,body:{error:'invalid_grant'}});
    const used=await sync.renewMercadoPagoToken(stale);
    assert.equal(used.token,'APP_USR-store-access');
    let row=await mpDb.getMercadoPagoRow('a');
    assert.equal(row.status,'connected');assert.equal(row.encrypted_refresh_token,fresh.encrypted_refresh_token);
    // 2) La renovación vieja funciona en Mercado Pago, pero en la tabla ya hay otros tokens: no los pisa.
    tokenReply=()=>({status:200,body:{access_token:'APP_USR-store-access',refresh_token:'TG-late',expires_in:15552000,user_id:777001}});
    await sync.renewMercadoPagoToken(stale);
    row=await mpDb.getMercadoPagoRow('a');
    assert.equal(await decryptToken(row.encrypted_refresh_token,row.refresh_iv,process.env.TOKEN_ENCRYPTION_KEY),'TG-reconnected');
    // 3) Con la fila al día, la renovación guarda los tokens nuevos.
    tokenReply=()=>({status:200,body:{access_token:'APP_USR-store-access',refresh_token:'TG-renewed',expires_in:15552000,user_id:777001}});
    await sync.renewMercadoPagoToken(row);
    row=await mpDb.getMercadoPagoRow('a');
    assert.equal(await decryptToken(row.encrypted_refresh_token,row.refresh_iv,process.env.TOKEN_ENCRYPTION_KEY),'TG-renewed');
    // 4) Rechazo con los tokens que están en la tabla: ahí sí pide volver a conectar.
    tokenReply=()=>({status:400,body:{error:'invalid_grant'}});
    await assert.rejects(sync.renewMercadoPagoToken(row));
    assert.equal((await mpDb.getMercadoPagoRow('a')).status,'reauthorize');
  } finally {
    tokenReply=()=>({status:200,body:{access_token:'APP_USR-store-access',refresh_token:'TG-store-refresh',expires_in:15552000,user_id:777001,scope:'read offline_access',live_mode:true}});
    await pg.close();
  }
});

test('without the app credentials the feature stays hidden and the start route says so',async()=>{
  const pg=await seed();
  const saved=process.env.MP_OAUTH_CLIENT_SECRET;delete process.env.MP_OAUTH_CLIENT_SECRET;
  try {
    as('user_a','org_a');
    assert.equal((await (await get()).json()).available,false);
    assert.equal(query(await start.GET(new Request(`${origin}/api/integrations/mercadopago/start`))).get('mp_error'),'not_configured');
    assert.deepEqual(await sync.dailyMercadoPagoRefresh(),{skipped:'not_configured'});
  } finally { process.env.MP_OAUTH_CLIENT_SECRET=saved;await pg.close(); }
});
