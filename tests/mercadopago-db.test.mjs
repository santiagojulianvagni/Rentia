import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import ts from 'typescript';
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
},load(url,context,next){
  // Algunos módulos usan sintaxis de TypeScript que Node no puede quitar sola: se compilan.
  if(!url.startsWith('file:')||!url.endsWith('.ts'))return next(url,context);
  return {format:'module',shortCircuit:true,source:ts.transpileModule(readFileSync(fileURLToPath(url),'utf8'),{fileName:fileURLToPath(url),compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText};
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
const overview=await import('../app/api/integrations/overview/route.ts');
const refresh=await import('../app/api/integrations/mercadopago/refresh/route.ts');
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
  assert.equal((await pg.query("SELECT COUNT(*) AS n FROM mercadopago_payments WHERE user_id='a'")).rows[0].n,102,'cada cobro queda guardado una sola vez');
  assert.equal(row.history_done,1,'los cobros viejos también se leyeron');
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
  assert.deepEqual(body.money.mediations,{amount:55000,count:1});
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
  const card=await overview.GET(new Request(`${origin}/api/integrations/overview`));
  assert.equal(card.status,200);
  const cardBody=await card.json(),mp=cardBody.facts.find(fact=>fact.key==='mercadopago');
  assert.equal(cardBody.available.mercadopago,true);assert.equal(mp.connected,true);assert.equal(mp.account,'Cuenta 777001');
  // Y la puede actualizar desde ahí, con la misma espera mínima y sin ver la plata.
  const ask=()=>refresh.POST(new Request(`${origin}/api/integrations/mercadopago/refresh`,{method:'POST',headers:{origin}}));
  const one=await ask(),two=await ask();
  assert.ok([one.status,two.status].includes(429),'espera mínima entre lecturas');
  if(one.status===200)assert.deepEqual(Object.keys(await one.json()).sort(),['error','ok']);
  assert.ok(!JSON.stringify(cardBody).includes('summary')&&!JSON.stringify(cardBody).includes('APP_USR'),'sin plata ni tokens');
  as('user_b','org_b');
  assert.deepEqual((await (await overview.GET(new Request(`${origin}/api/integrations/overview`))).json()).facts,[],'otra tienda no ve nada');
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
  assert.equal(Number((await pg.query('SELECT COUNT(*) AS n FROM mercadopago_payments')).rows[0].n),0,'también los cobros');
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

// --- La comisión real en cada venta ---
const {orderCosts,costSettings}=await import('../lib/order-calculations.ts');
const {iterateAnalyticsOrders}=await import('../db/database.ts');
const paymentCosts=await import('../db/payment-costs.ts');

async function sale(pg,id,total,over={}) {
  const o={user:'a',provider:'tiendanube',method:'mercado-pago',at:day(-1),status:'open',payment:'paid',currency:'ARS',fee:null,manual:null,...over};
  await pg.query('INSERT INTO orders (user_id,provider,external_order_id,order_number,currency,status,payment_status,payment_method,source_commission_cost,manual_commission_cost,total,subtotal,source_created_at,synced_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$11,$12,$12)',[o.user,o.provider,id,'10'+id,o.currency,o.status,o.payment,o.method,o.fee,o.manual,total,o.at]);
}
const costs=async(pg,user='a')=>Object.fromEntries((await pg.query('SELECT external_order_id,mp_commission_cost,mp_withheld FROM orders WHERE user_id=$1',[user])).rows.map(row=>[row.external_order_id,[row.mp_commission_cost,row.mp_withheld]]));
const parsed=async list=>{const {parsePayment}=await import('../lib/mercadopago-money.ts');return list.map(parsePayment);};
const since=()=>day(-90);

test('the profit uses what Mercado Pago really charged, once per sale and only on its own sales',async()=>{
  const pg=await seed();
  try {
    await pg.query("INSERT INTO store_settings (user_id,shipping_mode,shipping_cost_ars,commission_percent,tax_percent,onboarding_complete,updated_at) VALUES ('a','average',0,10,0,1,$1)",[now]);
    await sale(pg,'1',50000);
    await sale(pg,'2',30000,{fee:3300});                         // Tiendanube informó comisión + retención
    await sale(pg,'3',20000,{method:'pago-nube'});               // mismo monto que un cobro, otro medio
    await sale(pg,'4',20000,{provider:'mercadolibre',method:'mercado-pago'});
    await sale(pg,'5',20000,{provider:'directa_local'});
    await sale(pg,'6',77777);                                    // sin cobro que coincida
    await sale(pg,'1',50000,{user:'b'});
    const fee=(id,amount,commission,net,over={})=>payment(id,{transaction_amount:amount,transaction_details:{net_received_amount:net},fee_details:[{type:'mercadopago_fee',amount:commission,fee_payer:'collector'}],...over});
    await mpDb.saveMercadoPagoPayments('a',await parsed([fee(1,50000,4300,44700),fee(2,30000,2580,26820),fee(3,20000,1720,17880)]));
    const {getDashboardVersion}=await import('../db/database.ts'),at=new Date(),before=await getDashboardVersion('a',at);
    assert.deepEqual(await mpDb.applyMercadoPagoCommissions('a',since()),{linked:2,updated:2});
    const applied=await getDashboardVersion('a',at);assert.notEqual(applied,before,'el Dashboard abierto se entera de la comisión nueva');
    assert.deepEqual(await costs(pg),{1:[4300,1000],2:[2580,600],3:[null,null],4:[null,null],5:[null,null],6:[null,null]});
    assert.deepEqual(await costs(pg,'b'),{1:[null,null]},'la otra tienda no se toca');
    assert.deepEqual(await mpDb.applyMercadoPagoCommissions('a',since()),{linked:0,updated:0},'repetir no cambia nada');
    assert.deepEqual(await mpDb.countMercadoPagoOrders('a',since(),day(1)),{total:3,matched:2});
    // El motor de costos: real para las vinculadas, estimada (10 %) para la que no.
    const settings=costSettings({commission_percent:10}),seen={};
    for await(const raw of iterateAnalyticsOrders('a',30)){const order=orderCosts(raw,settings,[]);seen[order.external_order_id]=[order.commission_cost,order.commission_source];}
    assert.deepEqual(seen[1],[4300,'Mercado Pago · cargo informado']);
    assert.deepEqual(seen[2],[2580,'Mercado Pago · cargo informado'],'no suma lo que ya informó Tiendanube');
    assert.deepEqual(seen[6],[7777.7,'Promedio general']);
    // Medios de pago las muestra como reales, con el mismo número.
    const {lines}=await paymentCosts.getPaymentCostLines('a',30);
    const line=lines.find(item=>item.channel==='tiendanube'&&item.processor==='Mercado Pago');
    assert.equal(line.realOrders,2);assert.equal(line.estimatedOrders,1);
    // Mercado Pago devuelve parte del cargo: la venta se corrige sola, sin buscar otra.
    await mpDb.saveMercadoPagoPayments('a',await parsed([fee(1,50000,4000,45000)]));
    assert.deepEqual(await mpDb.applyMercadoPagoCommissions('a',since()),{linked:0,updated:1});
    assert.deepEqual((await costs(pg))[1],[4000,1000]);
    assert.notEqual(await getDashboardVersion('a',at),applied,'también si la comisión se corrige');
  } finally {await pg.close();}
});

test('the section answers for the chosen period, compares with the one before and shows each sale',async()=>{
  const pg=await seed();
  try {
    await connect(pg);await pg.query('DELETE FROM mercadopago_payments');
    await sale(pg,'1',50000,{at:day(-2)});
    const at=(id,offset,amount)=>payment(id,{date_approved:day(offset),transaction_amount:amount,transaction_details:{net_received_amount:amount-1000},money_release_date:day(offset),money_release_status:'released'});
    await mpDb.saveMercadoPagoPayments('a',await parsed([at(1,-2,50000),at(2,-10,20000),at(3,-20,30000)]));
    await mpDb.applyMercadoPagoCommissions('a',since());
    const ask=async query=>(await (await api.GET(new Request(`${origin}/api/mercadopago?${query}`))).json()).money;
    const week=await ask('days=7'),month=await ask('days=30');
    assert.equal(week.period.collected,50000);assert.equal(week.previous.collected,20000);
    assert.deepEqual(week.recent.map(item=>[item.id,item.order?.id,item.order?.number]),[['1','1','101']]);
    assert.equal(month.period.collected,100000);assert.equal(month.period.payments,3);assert.equal(month.month.collected,100000);
    assert.equal(week.month.collected,100000,'la cuenta de cobrar más tarde usa siempre 30 días');
    assert.ok(month.previous,'ya se leyeron los 12 meses');
    // Con el historial a medias no compara contra un período incompleto.
    await pg.query("UPDATE mercadopago_accounts SET history_done=0,history_from=$1",[day(-9)]);
    assert.equal((await ask('days=7')).previous,null);
    assert.equal((await ask('days=30')).coveredFrom,(await mpDb.getMercadoPagoRow('a')).history_from);
  } finally {await pg.close();}
});

test('old payments come in little by little and each round continues where the last one stopped',async()=>{
  const pg=await seed();
  const real=globalThis.fetch,asked=[];
  try {
    await connect(pg);
    await pg.query('DELETE FROM mercadopago_payments');await pg.query('UPDATE mercadopago_accounts SET history_done=0,history_from=NULL');
    // 2.600 cobros viejos: más de lo que entra en una vuelta (25 páginas de 100).
    const old=Array.from({length:2600},(_,index)=>payment(500000+index,{date_approved:new Date(Date.now()-(index+1)*3600000).toISOString()}));
    globalThis.fetch=async(input)=>{
      const url=new URL(String(input)),offset=Number(url.searchParams.get('offset')),end=Date.parse(url.searchParams.get('end_date'));
      assert.equal(url.searchParams.get('range'),'date_approved');if(!offset)asked.push(url.searchParams.get('end_date'));
      const rows=old.filter(item=>Date.parse(item.date_approved)<=end);
      return Response.json({paging:{total:rows.length,limit:100,offset},results:rows.slice(offset,offset+100)});
    };
    assert.deepEqual(await sync.continueMercadoPagoHistory('a'),{ok:true,done:false});
    assert.deepEqual(await sync.continueMercadoPagoHistory('a'),{ok:true,done:true});
    assert.ok(Date.parse(asked[1])<Date.parse(asked[0])-100*86400000,'la segunda vuelta sigue desde donde quedó');
    assert.equal(Number((await pg.query('SELECT COUNT(*) AS n FROM mercadopago_payments')).rows[0].n),2600);
    assert.deepEqual(await sync.continueMercadoPagoHistory('a'),{ok:true,done:true});assert.equal(asked.length,2,'terminado, no vuelve a consultar');
  } finally {globalThis.fetch=real;await pg.close();}
});
