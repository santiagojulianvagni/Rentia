import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {registerHooks} from 'node:module';
import {createTestDatabase} from './helpers/postgres.mjs';

// Registro completo de una cuenta nueva (por ejemplo con Google): la sesión queda pendiente
// hasta crear la tienda, y el onboarding la crea una sola vez aunque se repita el pedido.
globalThis.__clerk={userId:'user_new',orgId:null,created:[]};
// Clerk de prueba: las organizaciones que existen son las creadas acá más las de __clerk.live; el
// email se puede marcar como no verificado y se cuentan las llamadas a currentUser.
const clerkStub=`
export async function auth(){return {userId:globalThis.__clerk.userId,orgId:globalThis.__clerk.orgId};}
export async function currentUser(){globalThis.__clerk.userCalls=(globalThis.__clerk.userCalls||0)+1;return {firstName:'Ana',lastName:'Pérez',primaryEmailAddressId:'e1',emailAddresses:[{id:'e1',emailAddress:globalThis.__clerk.email||'ana@example.invalid',verification:{status:globalThis.__clerk.unverified?'unverified':'verified'}}]};}
export async function clerkClient(){return {
  users:{getOrganizationMembershipList:async()=>({data:globalThis.__clerk.created.map(id=>({organization:{id}})),totalCount:globalThis.__clerk.created.length})},
  organizations:{
    createOrganization:async({name,maxAllowedMemberships})=>{const id='org_'+(globalThis.__clerk.created.length+1);globalThis.__clerk.created.push(id);(globalThis.__clerk.limits??={})[id]=maxAllowedMemberships;return {id,name};},
    getOrganization:async({organizationId})=>{if(globalThis.__clerk.created.includes(organizationId)||(globalThis.__clerk.live||[]).includes(organizationId))return {id:organizationId};throw Object.assign(new Error('not found'),{status:404});},
    deleteOrganization:async()=>undefined},
};}`;
registerHooks({resolve(specifier,context,next){
  if(specifier==='@clerk/nextjs/server')return {url:'data:text/javascript,'+encodeURIComponent(clerkStub),shortCircuit:true};
  if(specifier==='next/server')return next('next/server.js',context);
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
}});
const {setDatabase}=await import('../db/client.ts');
const bootstrap=await import('../app/api/account/bootstrap/route.ts');
const post=body=>bootstrap.POST(new Request('https://rentia.example.invalid/api/account/bootstrap',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)}));

test('a new account is asked for its store, then gets exactly one organization',async()=>{
  const {pg,driver}=await createTestDatabase();setDatabase(driver);
  globalThis.__clerk={userId:'user_new',orgId:null,created:[]};

  const first=await post({});
  assert.equal(first.status,409);
  assert.equal((await first.json()).error,'store_required');

  const created=await post({name:'Ana Pérez',store:'Casa Norte',phone:'',acceptTerms:true});
  assert.equal(created.status,200);
  const body=await created.json();
  assert.equal(body.organizationId,'org_1');
  assert.equal(body.needsChannels,true);

  // Volver a entrar (otra pestaña, o recargar) abre la misma tienda: no crea otra.
  const again=await post({});
  assert.equal(again.status,200);
  assert.equal((await again.json()).organizationId,'org_1');
  assert.equal(globalThis.__clerk.created.length,1);
  assert.equal(Number((await pg.query('SELECT COUNT(*) AS n FROM accounts')).rows[0].n),1);
});

test('the sign-in setup sends pending sessions to onboarding and never shows an empty card',async()=>{
  const layout=await readFile(new URL('../app/layout.tsx',import.meta.url),'utf8');
  assert.match(layout,/taskUrls=\{\{'choose-organization':'\/onboarding'\}\}/);
  const redirect=await readFile(new URL('../components/signed-in-redirect.tsx',import.meta.url),'utf8');
  assert.match(redirect,/treatPendingAsSignedOut:false/);
  assert.match(redirect,/Continuar/);
  const onboarding=await readFile(new URL('../app/onboarding/page.tsx',import.meta.url),'utf8');
  assert.doesNotMatch(onboarding,/router\.replace\('\/(registro|ingresar)'\)/,'onboarding must not bounce between pages');
});

test('an existing store reconnects by email to a new sign-in account, keeping its data and channels',async()=>{
  const {pg,driver}=await createTestDatabase();setDatabase(driver);
  // La tienda ya existía con otra cuenta de Clerk (por ejemplo, la instancia de desarrollo).
  await pg.query("INSERT INTO accounts (user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES ('store-old','ana@example.invalid','Ana','Casa Norte','2026-09-01','2026-09-01','2026-09-01')");
  await pg.query("INSERT INTO store_identity_links (store_user_id,clerk_organization_id,owner_clerk_user_id,created_at,updated_at) VALUES ('store-old','org_dev','user_dev','2026-09-01','2026-09-01')");
  await pg.query("INSERT INTO store_settings (user_id,updated_at) VALUES ('store-old','2026-09-01')");
  globalThis.__clerk={userId:'user_prod',orgId:null,created:[]};

  const response=await post({});
  assert.equal(response.status,200);
  const body=await response.json();
  assert.equal(body.organizationId,'org_1');
  assert.equal(body.migrated,true);
  assert.equal(body.needsChannels,false,'channels were already configured');
  const link=(await pg.query("SELECT clerk_organization_id,owner_clerk_user_id FROM store_identity_links WHERE store_user_id='store-old'")).rows[0];
  assert.deepEqual(link,{clerk_organization_id:'org_1',owner_clerk_user_id:'user_prod'});
  assert.equal(Number((await pg.query('SELECT COUNT(*) AS n FROM accounts')).rows[0].n),1,'no empty duplicate store');
});

const seedLinkedStore=async(pg,{email='ana@example.invalid',org='org_live'}={})=>{
  await pg.query("INSERT INTO accounts (user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES ('store-s',$1,'Dueña','Tienda S','2026-09-01','2026-09-01','2026-09-01')",[email]);
  await pg.query("INSERT INTO store_identity_links (store_user_id,clerk_organization_id,owner_clerk_user_id,created_at,updated_at) VALUES ('store-s',$1,'user_owner','2026-09-01','2026-09-01')",[org]);
};

test('F4: a store whose organization still exists is never re-linked to a new account by email',async()=>{
  const {pg,driver}=await createTestDatabase();setDatabase(driver);
  await seedLinkedStore(pg);
  // Un administrador puso su propio email en la cuenta y se registró con él: no se queda con la tienda.
  globalThis.__clerk={userId:'user_attacker',orgId:null,created:[],live:['org_live']};
  const response=await post({});
  assert.equal(response.status,409);
  assert.equal((await response.json()).error,'store_already_linked');
  const link=(await pg.query("SELECT clerk_organization_id,owner_clerk_user_id FROM store_identity_links WHERE store_user_id='store-s'")).rows[0];
  assert.deepEqual(link,{clerk_organization_id:'org_live',owner_clerk_user_id:'user_owner'});
  assert.equal(globalThis.__clerk.created.length,0,'no organization was created');
});

test('F4: a store is only reconnected by a verified email',async()=>{
  const {pg,driver}=await createTestDatabase();setDatabase(driver);
  await seedLinkedStore(pg,{org:'org_dev_gone'});
  globalThis.__clerk={userId:'user_prod',orgId:null,created:[],unverified:true};
  assert.equal((await post({})).status,409);
  globalThis.__clerk={userId:'user_prod',orgId:null,created:[]};
  const migrated=await post({});
  assert.equal(migrated.status,200);
  assert.equal((await migrated.json()).migrated,true,'an organization that no longer exists can still be migrated');
});

test('F31: bootstrap rejects a malformed body before calling Clerk, and is throttled per user',async()=>{
  const {driver}=await createTestDatabase();setDatabase(driver);
  globalThis.__clerk={userId:'user_spam',orgId:null,created:[]};
  assert.equal((await post({store:1})).status,400);
  assert.equal((await post({store:'x'.repeat(201)})).status,400);
  assert.equal(globalThis.__clerk.userCalls||0,0,'currentUser was not called');
  let last;
  for(let attempt=0;attempt<31;attempt++) last=await post({});
  assert.equal(last.status,429);
});

test('F32: a new store organization is created with the trial seat limit',async()=>{
  const {driver}=await createTestDatabase();setDatabase(driver);
  globalThis.__clerk={userId:'user_seats',orgId:null,created:[]};
  const created=await post({name:'Ana',store:'Casa Sur',acceptTerms:true});
  assert.equal(created.status,200);
  assert.equal(globalThis.__clerk.limits.org_1,2);
});

// Configuración inicial nueva: el rubro escrito a mano y el CUIT se guardan, y el CUIT completa el facturador.
test('the store setup keeps the typed category and a valid CUIT, which the invoicer then suggests',async()=>{
  const {pg,driver}=await createTestDatabase();setDatabase(driver);
  globalThis.__clerk={userId:'user_profile',orgId:null,created:[]};
  const created=await post({name:'Ana',store:'Casa Mascota',category:'otro',categoryDetail:'Mascotas',monthlyOrders:'1000-5000',taxCondition:'responsable_inscripto',cuit:'30-71966908-1',acceptTerms:true});
  assert.equal(created.status,200);
  const row=(await pg.query('SELECT user_id,business_category,business_category_detail,monthly_orders,tax_condition,cuit FROM accounts')).rows[0];
  assert.deepEqual({...row,user_id:undefined},{user_id:undefined,business_category:'otro',business_category_detail:'Mascotas',monthly_orders:'1000-5000',tax_condition:'responsable_inscripto',cuit:'30719669081'});
  const {invoicingView}=await import('../server/arca-invoicing.ts');
  assert.equal((await invoicingView(row.user_id)).suggestedCuit,'30719669081');

  // Un CUIT con el dígito verificador mal no se guarda.
  const second=await createTestDatabase();setDatabase(second.driver);
  globalThis.__clerk={userId:'user_profile_2',orgId:null,created:[]};
  const bad=await post({name:'Bea',store:'Otra',cuit:'30-71966908-2',acceptTerms:true});
  assert.equal(bad.status,200);
  const rows=(await second.pg.query('SELECT store_name,cuit FROM accounts')).rows;
  assert.deepEqual(rows.map(item=>({...item})),[{store_name:'Otra',cuit:null}]);
});
