import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {createTestDatabase} from './helpers/postgres.mjs';
import {readFileSync} from 'node:fs';

// Aceptación de los Términos y la Política de privacidad por persona: sin aceptación guardada hay que
// aceptar para usar el panel; con una versión anterior, recién cuando rige la nueva. Cada aceptación
// queda guardada con versión, fecha, origen y una huella de la IP.
globalThis.__clerk={userId:'user_new',orgId:null,created:[]};
const clerkStub=`
export async function auth(){return {userId:globalThis.__clerk.userId,orgId:globalThis.__clerk.orgId};}
export async function currentUser(){return {firstName:'Ana',lastName:'Pérez',primaryEmailAddressId:'e1',emailAddresses:[{id:'e1',emailAddress:globalThis.__clerk.email||'ana@example.invalid',verification:{status:'verified'}}]};}
export async function clerkClient(){return {
  users:{getOrganizationMembershipList:async()=>({data:[],totalCount:0})},
  organizations:{
    createOrganization:async({name})=>{const id='org_'+(globalThis.__clerk.created.length+1);globalThis.__clerk.created.push(id);return {id,name};},
    getOrganization:async({organizationId})=>{if(globalThis.__clerk.created.includes(organizationId))return {id:organizationId};throw Object.assign(new Error('not found'),{status:404});},
    deleteOrganization:async()=>undefined},
};}`;
registerHooks({resolve(specifier,context,next){
  if(specifier==='@clerk/nextjs/server')return {url:'data:text/javascript,'+encodeURIComponent(clerkStub),shortCircuit:true};
  if(/\/lib\/session$/.test(specifier))return {url:'data:text/javascript,export async function getRentiaUser(){return {id:"store-t",role:globalThis.__role||"member",email:"m@example.invalid",name:"M",clerkUserId:"user_member",organizationId:null,ownerClerkUserId:null,authProvider:"clerk"};}export function canManageRentia(user){return user.role!=="member";}',shortCircuit:true};
  if(/\/lib\/reverification$/.test(specifier))return {url:'data:text/javascript,export async function requireRecentVerification(){return null;}',shortCircuit:true};
  if(specifier==='next/server')return next('next/server.js',context);
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
}});
const {setDatabase}=await import('../db/client.ts');
const {TERMS_VERSION}=await import('../lib/terms.ts');
const {TERMS_EFFECTIVE_AT,termsStatus}=await import('../lib/terms-acceptance.ts');
const {termsStatusFor,recordTermsAcceptance,hasAcceptedTerms,latestAcceptance}=await import('../db/terms.ts');
const termsRoute=await import('../app/api/account/terms/route.ts');
const accountRoute=await import('../app/api/account/route.ts');
const bootstrap=await import('../app/api/account/bootstrap/route.ts');
const subscription=await import('../app/api/subscription/route.ts');

const ORIGIN='https://rentia.example.invalid';
const member={id:'store-t',clerkUserId:'user_member'};
const at=iso=>new Date(iso);
// Día anterior y día en que rige la versión nueva, en hora argentina (UTC−3).
const dayBefore=new Date(Date.parse(`${TERMS_EFFECTIVE_AT}T12:00:00Z`)-864e5).toISOString().slice(0,10);

async function setup() {
  const {pg,driver}=await createTestDatabase();setDatabase(driver);
  await pg.query("INSERT INTO accounts (user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES ('store-t','o@example.invalid','Owner','Store',$1,$1,$1)",[new Date().toISOString()]);
  return pg;
}

test('the status rule: nothing on record blocks; an older version blocks only once the new one is in force',()=>{
  assert.deepEqual(termsStatus({accepted:false,previouslyAccepted:false},at('2026-12-19T12:00:00Z'),'v2','2027-01-19'),{version:'v2',effectiveAt:'2027-01-19',accepted:false,mustAccept:true,previouslyAccepted:false});
  assert.equal(termsStatus({accepted:false,previouslyAccepted:true},at('2027-01-19T02:59:00Z'),'v2','2027-01-19').mustAccept,false,'still the 18th in Argentina');
  assert.equal(termsStatus({accepted:false,previouslyAccepted:true},at('2027-01-19T03:00:00Z'),'v2','2027-01-19').mustAccept,true);
  assert.equal(termsStatus({accepted:true,previouslyAccepted:true},at('2030-01-01T00:00:00Z'),'v2','2027-01-19').mustAccept,false);
});

test('a person with no acceptance must accept; an older one is a notice until the effective date',async()=>{
  await setup();
  const none=await termsStatusFor(member);
  assert.equal(none.accepted,false);assert.equal(none.mustAccept,true);assert.equal(none.previouslyAccepted,false);
  assert.equal(none.version,TERMS_VERSION);assert.equal(none.effectiveAt,TERMS_EFFECTIVE_AT);

  await recordTermsAcceptance({storeUserId:'store-t',personKey:'user_member',version:'2000-01-01',source:'onboarding',ipHash:null,userAgent:null});
  const before=await termsStatusFor(member,at(`${dayBefore}T12:00:00Z`));
  assert.deepEqual({accepted:before.accepted,mustAccept:before.mustAccept,previouslyAccepted:before.previouslyAccepted},{accepted:false,mustAccept:false,previouslyAccepted:true});
  const after=await termsStatusFor(member,at(`${TERMS_EFFECTIVE_AT}T12:00:00Z`));
  assert.equal(after.mustAccept,true,'blocking once the new version is in force');

  // Otra persona de la misma tienda acepta por su cuenta: no cuenta para esta.
  await recordTermsAcceptance({storeUserId:'store-t',personKey:'user_owner',version:TERMS_VERSION,source:'panel',ipHash:null,userAgent:null});
  assert.equal(await hasAcceptedTerms('user_member',TERMS_VERSION),false);
  assert.equal((await termsStatusFor(member)).accepted,false);
});

test('GET /api/account reports the terms, and POST /api/account/terms records the person, version and a hashed IP',async()=>{
  const pg=await setup();
  const account=await (await accountRoute.GET(new Request(`${ORIGIN}/api/account`))).json();
  assert.equal(account.terms.mustAccept,true);assert.equal(account.terms.accepted,false);

  const post=(body,origin=ORIGIN)=>termsRoute.POST(new Request(`${ORIGIN}/api/account/terms`,{method:'POST',headers:{'content-type':'application/json',origin,'x-forwarded-for':'203.0.113.9, 10.0.0.1','user-agent':'Navegador '+'x'.repeat(400)},body:JSON.stringify(body)}));
  assert.equal((await post({version:TERMS_VERSION,accept:true},'https://evil.example')).status,403,'same-site only');
  assert.equal((await post({version:'1999-01-01',accept:true})).status,400,'only the version in force');
  assert.equal((await post({version:TERMS_VERSION,accept:false})).status,400);
  const response=await post({version:TERMS_VERSION,accept:true});
  assert.equal(response.status,200,'any role can accept for themselves');
  const body=await response.json();
  assert.equal(body.terms.accepted,true);assert.equal(body.terms.mustAccept,false);

  const rows=(await pg.query('SELECT store_user_id,person_key,terms_version,accepted_at,source,ip_hash,user_agent FROM terms_acceptances')).rows;
  assert.equal(rows.length,1);
  const [row]=rows;
  assert.equal(row.store_user_id,'store-t');assert.equal(row.person_key,'user_member');assert.equal(row.terms_version,TERMS_VERSION);assert.equal(row.source,'panel');
  assert.ok(row.accepted_at);
  assert.match(row.ip_hash,/^[0-9a-f]{32}$/);assert.ok(!row.ip_hash.includes('203.0.113.9'),'the IP is never stored as is');
  assert.equal(row.user_agent.length,300);
  assert.equal((await latestAcceptance('user_member')).source,'panel');
  assert.equal((await (await accountRoute.GET(new Request(`${ORIGIN}/api/account`))).json()).terms.accepted,true);
});

test('creating a store in onboarding requires accepting the terms, and records it',async()=>{
  const {pg,driver}=await createTestDatabase();setDatabase(driver);
  globalThis.__clerk={userId:'user_new',orgId:null,created:[]};
  const post=body=>bootstrap.POST(new Request(`${ORIGIN}/api/account/bootstrap`,{method:'POST',headers:{'content-type':'application/json','x-real-ip':'198.51.100.7'},body:JSON.stringify(body)}));
  const missing=await post({name:'Ana',store:'Casa Norte'});
  assert.equal(missing.status,400);assert.equal((await missing.json()).error,'terms_required');
  assert.equal((await post({name:'Ana',store:'Casa Norte',acceptTerms:'yes'})).status,400,'only an explicit true counts');
  assert.equal(Number((await pg.query('SELECT COUNT(*) AS n FROM accounts')).rows[0].n),0,'no store without acceptance');
  assert.equal(globalThis.__clerk.created.length,0);

  const created=await post({name:'Ana',store:'Casa Norte',acceptTerms:true});
  assert.equal(created.status,200);
  const row=(await pg.query('SELECT a.store_user_id,a.person_key,a.terms_version,a.source,a.ip_hash,acc.store_name FROM terms_acceptances a JOIN accounts acc ON acc.user_id=a.store_user_id')).rows[0];
  assert.equal(row.person_key,'user_new');assert.equal(row.terms_version,TERMS_VERSION);assert.equal(row.source,'onboarding');assert.equal(row.store_name,'Casa Norte');
  assert.match(row.ip_hash,/^[0-9a-f]{32}$/);
});

test('choosing a plan also leaves a per-person record',async()=>{
  const pg=await setup();
  globalThis.__role='owner';
  try {
    const response=await subscription.POST(new Request(`${ORIGIN}/api/subscription`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({planId:'growth',billingCycle:'monthly',acceptTerms:true})}));
    assert.equal(response.status,200);
    const rows=(await pg.query('SELECT person_key,terms_version,source FROM terms_acceptances')).rows;
    assert.deepEqual(rows.map(row=>({...row})),[{person_key:'user_member',terms_version:TERMS_VERSION,source:'plan_choice'}]);
  } finally { globalThis.__role=undefined; }
});

test('stores that existed before this version get the 30-day notice, not the blocking step, and deleting a store unlinks old-session records',async()=>{
  const pg=await setup();
  await pg.query("INSERT INTO subscriptions (user_id,plan_id,status,billing_cycle,trial_ends_at,terms_version,terms_accepted_at,created_at,updated_at) VALUES ('store-t','growth','active','monthly','2026-01-01','2026-11-08','2026-11-20T10:00:00Z','2026-01-01','2026-01-01')");
  // La migración 0047 anota la aceptación anterior de cada tienda existente (es idempotente).
  const migration=readFileSync(new URL('../migrations/0047_billing_terms_fixes.sql',import.meta.url),'utf8');
  await pg.exec(migration);await pg.exec(migration);
  const legacy=(await pg.query("SELECT store_user_id,person_key,terms_version,accepted_at,source FROM terms_acceptances")).rows;
  assert.deepEqual(legacy,[{store_user_id:'store-t',person_key:'legacy',terms_version:'2026-11-08',accepted_at:'2026-11-20T10:00:00Z',source:'legacy'}]);
  // Cualquier persona de esa tienda (también sin aceptación propia) tiene el aviso hasta que rige.
  const before=await termsStatusFor(member,at(`${dayBefore}T12:00:00Z`));
  assert.deepEqual([before.mustAccept,before.previouslyAccepted,before.accepted],[false,true,false]);
  assert.equal((await termsStatusFor({id:'store-t',clerkUserId:null},at(`${dayBefore}T12:00:00Z`))).mustAccept,false);
  assert.equal((await termsStatusFor(member,at(`${TERMS_EFFECTIVE_AT}T12:00:00Z`))).mustAccept,true);
  // Una tienda nueva (sin fila legacy) tiene que aceptar antes de usar el panel.
  assert.equal((await termsStatusFor({id:'otra',clerkUserId:'user_z'},at(`${dayBefore}T12:00:00Z`))).mustAccept,true);

  // Al borrar la tienda, las aceptaciones de sesiones viejas no conservan su id.
  await recordTermsAcceptance({storeUserId:'store-t',personKey:'store:store-t',version:TERMS_VERSION,source:'panel',ipHash:null,userAgent:null});
  await pg.query("DELETE FROM subscriptions WHERE user_id='store-t'");
  await pg.query("DELETE FROM accounts WHERE user_id='store-t'");
  const rows=(await pg.query("SELECT store_user_id,person_key FROM terms_acceptances ORDER BY id")).rows;
  assert.deepEqual(rows,[{store_user_id:null,person_key:'legacy'},{store_user_id:null,person_key:'store:deleted'}]);
});

test('the IP fingerprint uses a server secret (HMAC) when there is one',async()=>{
  const {termsIpHash}=await import('../db/terms.ts');
  const plain=termsIpHash('203.0.113.9',undefined);
  const keyed=termsIpHash('203.0.113.9','secreto');
  assert.match(keyed,/^[0-9a-f]{32}$/);assert.notEqual(keyed,plain);
  assert.notEqual(termsIpHash('203.0.113.9','otro'),keyed);
});
