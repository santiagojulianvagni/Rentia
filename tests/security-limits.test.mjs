import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {registerHooks} from 'node:module';
import {createTestDatabase} from './helpers/postgres.mjs';

// Topes de uso de la auditoría de seguridad del 15/12: botón de arrepentimiento, invitaciones,
// sincronizaciones de publicidad, reportes de errores, alertas, monedas, rangos de fechas,
// traducción y el email de la cuenta.
globalThis.__user={id:'store-a',role:'owner',email:'dueno@example.invalid',name:'Dueño',clerkUserId:'user_owner',organizationId:'org_a',ownerClerkUserId:'user_owner',authProvider:'clerk'};
globalThis.__clerk={emails:[],invites:0,updates:[]};
const sessionStub='export async function getRentiaUser(){return globalThis.__user;}export function canManageRentia(user){return user.role==="owner"||user.role==="admin";}';
const clerkStub=`
export async function auth(){return {userId:globalThis.__user.clerkUserId,orgId:globalThis.__user.organizationId};}
export async function currentUser(){return {id:globalThis.__user.clerkUserId,emailAddresses:globalThis.__clerk.emails};}
export async function clerkClient(){return {organizations:{
  getOrganizationInvitationList:async()=>({data:[],totalCount:0}),
  getOrganizationMembershipList:async()=>({data:[],totalCount:0}),
  getOrganization:async()=>({privateMetadata:{}}),
  updateOrganization:async(id,value)=>{globalThis.__clerk.updates.push(value);return {id};},
  createOrganizationInvitation:async()=>({id:'inv_'+(++globalThis.__clerk.invites)}),
}};}`;
registerHooks({resolve(specifier,context,next){
  if(/\/lib\/session$/.test(specifier))return {url:'data:text/javascript,'+encodeURIComponent(sessionStub),shortCircuit:true};
  if(specifier==='@clerk/nextjs/server')return {url:'data:text/javascript,'+encodeURIComponent(clerkStub),shortCircuit:true};
  if(specifier==='next/server')return next('next/server.js',context);
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
}});

const {setDatabase}=await import('../db/client.ts');
const database=await import('../db/database.ts');
const rateLimit=await import('../lib/rate-limit.ts');
const withdrawal=await import('../app/api/arrepentimiento/route.ts');
const errors=await import('../app/api/errors/route.ts');
const team=await import('../app/api/team/route.ts');
const account=await import('../app/api/account/route.ts');
const salesDays=await import('../app/api/sales/days/route.ts');
const googleAccounts=await import('../app/api/integrations/google/accounts/route.ts');
const googleSync=await import('../app/api/sync/google/route.ts');
const {analyticsRangeFromUrl,MAX_RANGE_DAYS}=await import('../lib/analytics-range.ts');
const {buildDictionary,translateText}=await import('../lib/ui-translate.ts');
const templates=await import('../lib/email/templates.ts');

const site='https://rentia.example.invalid';
async function freshDatabase() {
  const {pg,driver}=await createTestDatabase();setDatabase(driver);
  await pg.query("INSERT INTO accounts (user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES ('store-a','dueno@example.invalid','Dueño','Tienda A',$1,$1,$1)",[new Date().toISOString()]);
  return pg;
}
const json=(path,body,{method='POST',headers={}}={})=>new Request(`${site}${path}`,{method,headers:{'content-type':'application/json',origin:site,...headers},body:JSON.stringify(body)});

test('rate limits are atomic: parallel requests never pass the limit together',async()=>{
  await freshDatabase();
  const results=await Promise.all(Array.from({length:20},()=>rateLimit.hitRateLimit({bucket:'parallel',limit:5,windowSeconds:60})));
  assert.equal(results.filter(result=>result.allowed).length,5);
  assert.equal(await rateLimit.peekRateLimit({bucket:'parallel',limit:5,windowSeconds:60}),20);
  await rateLimit.pruneRateLimits(Date.now()+120000);
  assert.equal(await rateLimit.peekRateLimit({bucket:'parallel',limit:5,windowSeconds:60}),0);
});

test('F7: the withdrawal form only accepts JSON from the site, limits each connection and recipient, and never echoes the name',async()=>{
  const pg=await freshDatabase();
  const sent=[];const originalFetch=globalThis.fetch;
  process.env.RESEND_API_KEY='re_test';
  globalThis.fetch=async(url,options)=>{const body=JSON.parse(options.body);sent.push(body);return Response.json({id:`em_${sent.length}`});};
  try {
    const body={name:'Reembolso⠀en⠀estafa.example x',email:'victima@example.com'};
    const ask=(headers={},payload=body)=>withdrawal.POST(json('/api/arrepentimiento',payload,{headers:{'x-real-ip':'1.2.3.4',...headers}}));
    assert.equal((await ask({origin:'https://evil.example'})).status,403,'another site cannot submit it');
    assert.equal((await ask({'sec-fetch-site':'cross-site'})).status,403);
    assert.equal((await withdrawal.POST(new Request(`${site}/api/arrepentimiento`,{method:'POST',headers:{'content-type':'text/plain',origin:site},body:JSON.stringify(body)}))).status,415,'no simple cross-site form posts');
    assert.equal(sent.length,0);

    const first=await ask({'sec-fetch-site':'same-origin'});
    assert.equal(first.status,200);
    const data=await first.json();
    assert.match(data.code,/^ARR-[A-Z0-9]{8}$/);assert.equal(data.emailed,true);
    const toUser=sent.find(mail=>mail.to[0]==='victima@example.com');
    assert.ok(toUser,'the person still gets the code by email');
    assert.match(toUser.html,new RegExp(data.code));assert.match(toUser.text,/¡Hola!/);
    assert.doesNotMatch(toUser.html+toUser.text+toUser.subject,/Reembolso|estafa/,'the typed name is not echoed to an unverified address');

    // Mismo destinatario desde otras conexiones: el pedido se registra, pero los mails tienen tope.
    for (const ip of ['5.5.5.1','5.5.5.2','5.5.5.3']) assert.equal((await ask({'x-real-ip':ip})).status,200);
    const capped=await (await ask({'x-real-ip':'5.5.5.4'})).json();
    assert.equal(capped.emailed,false,'no more than 3 mails per recipient per day');
    assert.equal(sent.filter(mail=>mail.to[0]==='victima@example.com').length,3);
    assert.match(capped.code,/^ARR-/,'the code is still shown on screen');

    // Por conexión: 5 por hora.
    for (let index=0;index<4;index++) assert.equal((await ask({},{...body,email:`p${index}@example.com`})).status,200);
    const blocked=await ask({},{...body,email:'otra@example.com'});
    assert.equal(blocked.status,429);assert.equal((await blocked.json()).error,'too_many_requests');
    assert.equal(Number((await pg.query('SELECT COUNT(*) AS n FROM withdrawal_requests')).rows[0].n),9);
  } finally { globalThis.fetch=originalFetch;delete process.env.RESEND_API_KEY; }
});

test('F7: the withdrawal confirmation email has a fixed greeting',()=>{
  const mail=templates.withdrawalReceivedEmail({code:'ARR-ABCD2345',name:'Visitá estafa.example'});
  assert.doesNotMatch(mail.html+mail.text,/estafa/);
  assert.match(mail.text,/¡Hola!/);
});

test('F27: browser error reports are limited per connection and never use up the server quota',async()=>{
  const pg=await freshDatabase();
  const report=(ip,message)=>errors.POST(json('/api/errors',{message},{headers:{'x-real-ip':ip}}));
  const log=console.error;console.error=()=>undefined;
  try { for (let index=0;index<20;index++) assert.equal((await report('9.9.9.9',`junk ${index}`)).status,204); }
  finally { console.error=log; }
  assert.equal((await report('9.9.9.9','junk 21')).status,429);
  // Aunque el cupo del navegador esté lleno, los errores del servidor se siguen guardando.
  await pg.query("INSERT INTO error_reports (fingerprint,source,path,message,count,first_seen_at,last_seen_at) SELECT 'client:/x:'||g,'client','/x','m'||g,1,'2026-12-01','2026-12-01' FROM generate_series(1,$1) g",[database.ERROR_REPORT_CAPS.client]);
  await database.recordError({source:'client',path:'/y',message:'new client error'});
  await database.recordError({source:'server',path:'/api/billing',message:'cobro duplicado'});
  const rows=(await pg.query("SELECT source,message FROM error_reports WHERE message IN ('new client error','cobro duplicado')")).rows;
  assert.deepEqual(rows,[{source:'server',message:'cobro duplicado'}]);
});

test('F28: each viewer keeps a bounded number of alert marks',async()=>{
  const pg=await freshDatabase();
  for (let batch=0;batch<8;batch++) await database.saveAlertReads('store-a','viewer',Array.from({length:50},(_,index)=>`junk:${batch}:${index}:${'x'.repeat(200)}`),'seen');
  assert.equal(Number((await pg.query("SELECT COUNT(*) AS n FROM alert_reads WHERE viewer_id='viewer'")).rows[0].n),database.ALERT_READS_PER_VIEWER);
  const reads=await database.saveAlertReads('store-a','viewer',['stock:3 SKU'],'dismissed');
  assert.equal(reads['stock:3 SKU'],'dismissed','the newest mark is kept');
});

test('F23: team invitations are limited per store per hour, counting revoked ones',async()=>{
  await freshDatabase();
  globalThis.__clerk={emails:[],invites:0,updates:[]};
  const invite=index=>team.POST(json('/api/team',{email:`persona${index}@example.com`,role:'org:member'}));
  // El stub nunca muestra invitaciones pendientes: es lo mismo que invitar y cancelar enseguida.
  for (let index=0;index<5;index++) assert.equal((await invite(index)).status,200);
  const limited=await invite(5);
  assert.equal(limited.status,429);assert.equal((await limited.json()).error,'team_invite_rate_limited');
  assert.equal(globalThis.__clerk.invites,5);
});

test('F4/F29: only the owner can change the account email, only to a verified address, and names are capped',async()=>{
  const pg=await freshDatabase();
  const save=body=>account.POST(json('/api/account',body));
  const base={name:'Dueño',store:'Tienda A',email:'dueno@example.invalid'};
  assert.equal((await save({...base,store:'x'.repeat(201)})).status,400);
  assert.equal((await save({...base,name:'Nuevo nombre'})).status,200,'same email: anyone who manages can edit names');
  globalThis.__user={...globalThis.__user,role:'admin',clerkUserId:'user_admin'};
  try { assert.equal((await save({...base,email:'admin@attacker.example'})).status,403); }
  finally { globalThis.__user={...globalThis.__user,role:'owner',clerkUserId:'user_owner'}; }
  globalThis.__clerk.emails=[{emailAddress:'otro@example.com',verification:{status:'unverified'}}];
  assert.equal((await save({...base,email:'otro@example.com'})).status,400);
  globalThis.__clerk.emails=[{emailAddress:'Otro@Example.com',verification:{status:'verified'}}];
  assert.equal((await save({...base,email:'otro@example.com'})).status,200);
  assert.equal((await pg.query("SELECT email FROM accounts WHERE user_id='store-a'")).rows[0].email,'otro@example.com');
});

test('F33: the totals per day only accept real dates and known channels',async()=>{
  const pg=await freshDatabase();
  const put=(days,channel='directa_local')=>salesDays.PUT(json('/api/sales/days',{channel,days},{method:'PUT'}));
  assert.equal((await put([{date:'2026-11-03',orders:1,revenue:100}],'tiendanube')).status,400);
  assert.equal((await put([{date:'2099-11-03',orders:1,revenue:100}])).status,400);
  assert.equal((await put([{date:'2026-11-31',orders:1,revenue:100}])).status,400);
  assert.equal((await put([{date:'2026-11-03',orders:2,revenue:100},{date:'2026-11-04',orders:1,revenue:50}])).status,200);
  assert.deepEqual((await pg.query('SELECT revenue FROM external_revenue ORDER BY revenue_date')).rows.map(row=>row.revenue),[100,50]);
});

test('F24: ad syncs have a cooldown, and choosing the same account does not repeat the full history',async()=>{
  const pg=await freshDatabase();
  // Cuenta desconocida: falla después del control de cupo, sin llamar a Google.
  const choose=accountId=>googleAccounts.PUT(json('/api/integrations/google/accounts',{accountId},{method:'PUT'}));
  for (let index=0;index<3;index++) assert.equal((await choose('123')).status,400);
  const limited=await choose('123');
  assert.equal(limited.status,429);assert.match((await limited.json()).error,/Probá de nuevo en unos minutos/);
  // Elegir la cuenta que ya está elegida no trae el historial completo, así que no usa ese cupo.
  await pg.query("INSERT INTO google_ads_accounts (user_id,external_account_id,name,selected,synced_at) VALUES ('store-a','555','Mía',1,'2026-12-01')");
  assert.equal((await choose('555')).status,502,'reaches the (offline) sync instead of the full-history limit');
  // Sincronizar a mano: hasta 6 cada 10 minutos (las 4 de recién también cuentan).
  await pg.query('DELETE FROM rate_limits');
  const statuses=[];
  for (let index=0;index<7;index++) statuses.push((await googleSync.POST(json('/api/sync/google',{}))).status);
  assert.deepEqual(statuses,[502,502,502,502,502,502,429]);
});

test('F19: custom ranges are capped and never end after today',()=>{
  const now=Date.parse('2026-12-15T12:00:00.000Z');
  const huge=analyticsRangeFromUrl(new URL('https://example.invalid/api/dashboard?start=0001-01-01&end=9999-12-30'),now);
  assert.equal(huge.range.end,'2026-12-15');assert.equal(huge.days,MAX_RANGE_DAYS);
  assert.ok(huge.range.start>'2016-12-01');
  assert.deepEqual(analyticsRangeFromUrl(new URL('https://example.invalid/?start=2026-12-01&end=2027-01-31'),now),{days:15,range:{start:'2026-12-01',end:'2026-12-15'}});
  assert.equal(analyticsRangeFromUrl(new URL('https://example.invalid/?start=2027-01-01&end=2027-01-31'),now).range,undefined,'a range entirely in the future falls back to the default');
  assert.deepEqual(analyticsRangeFromUrl(new URL('https://example.invalid/?start=2026-11-01&end=2026-11-30'),now),{days:30,range:{start:'2026-11-01',end:'2026-11-30'}});
});

test('F17: dictionary templates never backtrack explosively on user text',()=>{
  const dictionary=buildDictionary('en',JSON.parse(readFileSync(new URL('../lib/i18n/ui-en.json',import.meta.url),'utf8')));
  const piece='Vendiste x'+' en'.repeat(100)+' y te quedó una ganancia de x'.repeat(4)+', un margen de x'.repeat(8);
  const started=Date.now();
  translateText(dictionary,piece);
  translateText(dictionary,('. '+piece).repeat(6).slice(2));
  assert.equal(translateText(dictionary,('. '+piece).repeat(200)),null,'very long texts are not translated');
  assert.ok(Date.now()-started<1000,`took ${Date.now()-started} ms`);
  // Los modelos siguen funcionando igual.
  assert.equal(translateText(dictionary,'Tu código de trámite es ARR-ABCD2345.'),'Your request code is ARR-ABCD2345.');
});
