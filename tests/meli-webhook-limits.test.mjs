import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {registerHooks} from 'node:module';
import {fileURLToPath} from 'node:url';
import ts from 'typescript';
import {createTestDatabase} from './helpers/postgres.mjs';

// Avisos falsos de Mercado Libre (auditoría del 15/12): un aviso de algo que no existe o no es del
// vendedor se descarta, uno que falla se reintenta unas pocas veces y nunca frena toda la importación;
// cada vendedor tiene un tope de avisos sin resolver y los viejos se borran.
// Además, el rol de un miembro sale de la sesión y no de una consulta a Clerk en cada pedido.
globalThis.__clerk={calls:0,role:'org:member'};
const clerkStub=`
export async function auth(){return globalThis.__clerk.auth||{};}
export async function clerkClient(){return {organizations:{getOrganizationMembershipList:async()=>{globalThis.__clerk.calls++;return {data:[{role:globalThis.__clerk.role}]};}}};}`;
registerHooks({resolve(specifier,context,next){
  if(specifier==='@clerk/nextjs/server')return {url:'data:text/javascript,'+encodeURIComponent(clerkStub),shortCircuit:true};
  if(specifier==='next/headers')return {url:'data:text/javascript,'+encodeURIComponent('export async function cookies(){return {get:()=>undefined};}'),shortCircuit:true};
  if(specifier==='next/server')return next('next/server.js',context);
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
},load(url,context,next){
  // La sincronización usa sintaxis de TypeScript que Node no puede quitar sola: se compila.
  if(!url.startsWith('file:')||!url.endsWith('.ts'))return next(url,context);
  const source=readFileSync(fileURLToPath(url),'utf8');
  return {format:'module',shortCircuit:true,source:ts.transpileModule(source,{fileName:fileURLToPath(url),compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText};
}});

process.env.MELI_APP_ID='12345';
process.env.MELI_APP_SECRET='secret';
process.env.TOKEN_ENCRYPTION_KEY=Buffer.alloc(32,7).toString('base64');
process.env.RENTIA_PUBLIC_ORIGIN='https://rentia.example.invalid';
const {setDatabase}=await import('../db/client.ts');
const meliDb=await import('../db/mercadolibre.ts');
const sync=await import('../lib/mercadolibre-sync.ts');
const {encryptToken}=await import('../lib/token-crypto.ts');
const {newMeliProgress}=await import('../lib/mercadolibre-data.ts');
const session=await import('../lib/session.ts');

const seller='999',now=()=>new Date().toISOString();
async function connectedSeller() {
  const {pg,driver}=await createTestDatabase();setDatabase(driver);
  await pg.query("INSERT INTO accounts (user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES ('store-m','m@example.invalid','M','Tienda M',$1,$1,$1)",[now()]);
  const token=await encryptToken(JSON.stringify({version:1,accessToken:'access',refreshToken:'refresh',expiresAt:Date.now()+6*3600000,sellerId:seller}),process.env.TOKEN_ENCRYPTION_KEY);
  await pg.query("INSERT INTO integrations (user_id,provider,external_store_id,encrypted_access_token,token_iv,status,connected_at,updated_at) VALUES ('store-m','mercadolibre',$1,$2,$3,'connected',$4,$4)",[seller,token.encryptedToken,token.iv,now()]);
  // La importación ya terminó hace un momento: la tanda solo procesa avisos.
  const done={...newMeliProgress(seller),phase:'done',windows:[],through:now()};
  await pg.query("INSERT INTO sync_jobs (user_id,provider,state_json,updated_at) VALUES ('store-m','mercadolibre',$1,$2)",[JSON.stringify(done),now()]);
  return pg;
}
const notice=(id,resource=`/orders/${id}`)=>({id:`n${id}`,topic:'orders_v2',resource,sellerId:seller,applicationId:'12345',sent:now()});
async function withMeli(respond,work) {
  const original=globalThis.fetch;
  globalThis.fetch=async input=>{
    const url=new URL(String(input));
    if(url.pathname===`/users/${seller}`)return Response.json({id:Number(seller),site_id:'MLA'});
    return respond(url);
  };
  try { return await work(); } finally { globalThis.fetch=original; }
}

test('F8: forged notices for resources that do not exist are dropped and never pause the import',async()=>{
  const pg=await connectedSeller();
  for(let index=1;index<=9;index++) assert.equal(await meliDb.enqueueMercadoLibreNotice(notice(index)),'store-m');
  await withMeli(url=>Response.json({message:'not_found',path:url.pathname},{status:index404(url)}),async()=>{
    for(let batch=0;batch<3;batch++) {
      const result=await sync.reconcileMercadoLibre('store-m');
      assert.equal(result.error,undefined,'the batch is not paused');
      assert.equal(result.retryAt||0,0);
    }
  });
  const statuses=(await pg.query("SELECT status,last_error FROM webhook_events ORDER BY id")).rows;
  assert.equal(statuses.length,9);
  assert.ok(statuses.every(row=>row.status==='ignored'),JSON.stringify(statuses));
  assert.equal((await pg.query("SELECT status FROM sync_status WHERE user_id='store-m' AND provider='mercadolibre'")).rows[0].status,'success');
});
function index404(url) { return /^\/orders\/\d+$/.test(url.pathname)?(Number(url.pathname.split('/')[2])%3===0?403:404):400; }

test('F8: a notice that keeps failing retries a few times, then is dropped, without stopping the batch',async()=>{
  const pg=await connectedSeller();
  await meliDb.enqueueMercadoLibreNotice(notice(77));
  await withMeli(()=>new Response('boom',{status:500}),async()=>{
    const first=await sync.reconcileMercadoLibre('store-m');
    assert.equal(first.error,undefined);
    let row=(await pg.query('SELECT status,attempts,next_retry_at FROM webhook_events')).rows[0];
    assert.equal(row.status,'failed');assert.ok(row.next_retry_at>now(),'retried later with backoff');
    await pg.query(`UPDATE webhook_events SET attempts=${sync.MELI_EVENT_MAX_ATTEMPTS-1},next_retry_at=NULL`);
    await sync.reconcileMercadoLibre('store-m');
    row=(await pg.query('SELECT status,attempts FROM webhook_events')).rows[0];
    assert.equal(row.status,'ignored');assert.equal(Number(row.attempts),sync.MELI_EVENT_MAX_ATTEMPTS);
  });
});

test('F8: only problems with the whole connection pause the batch',()=>{
  assert.equal(sync.meliEventOutcome('mercadolibre_resource_unavailable',1),'ignored');
  assert.equal(sync.meliEventOutcome('mercadolibre_permission_missing',1),'ignored');
  assert.equal(sync.meliEventOutcome('mercadolibre_invalid_api_request',1),'ignored');
  assert.equal(sync.meliEventOutcome('mercadolibre_api_unavailable',1),'failed');
  assert.equal(sync.meliEventOutcome('mercadolibre_api_unavailable',sync.MELI_EVENT_MAX_ATTEMPTS),'ignored');
  assert.equal(sync.meliEventOutcome('mercadolibre_rate_limit',1),'pause');
  assert.equal(sync.meliEventOutcome('mercadolibre_batch_yield',50),'pause');
});

test('F25/F37: each seller has a cap of unresolved notices and old resolved ones are pruned',async()=>{
  const pg=await connectedSeller();
  await pg.query(`INSERT INTO webhook_events (provider,event_key,user_id,external_store_id,event_type,resource_id,payload_json,status,received_at,updated_at) SELECT 'mercadolibre','k'||g,'store-m',$1,'orders_v2','/orders/'||g,'{}','pending',$2,$2 FROM generate_series(1,$3) g`,[seller,now(),meliDb.MELI_PENDING_EVENTS_CAP]);
  assert.equal(await meliDb.enqueueMercadoLibreNotice(notice(999999)),null,'over the cap the notice is dropped');
  await pg.query("UPDATE webhook_events SET status='processed'");
  assert.equal(await meliDb.enqueueMercadoLibreNotice(notice(999999)),'store-m');
  const old=new Date(Date.now()-40*86400000).toISOString();
  await pg.query("UPDATE webhook_events SET updated_at=$1 WHERE status='processed'",[old]);
  assert.equal(await meliDb.pruneMeliWebhookEvents(),meliDb.MELI_PENDING_EVENTS_CAP);
  assert.equal(Number((await pg.query('SELECT COUNT(*) AS n FROM webhook_events')).rows[0].n),1,'the pending notice stays');
});

test('F22: a member role comes from the session token, not from a Clerk API call per request',async()=>{
  const {pg,driver}=await createTestDatabase();setDatabase(driver);
  await pg.query("INSERT INTO accounts (user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES ('store-r','r@example.invalid','R','Tienda R',$1,$1,$1)",[now()]);
  await pg.query("INSERT INTO store_identity_links (store_user_id,clerk_organization_id,owner_clerk_user_id,created_at,updated_at) VALUES ('store-r','org_r','user_owner',$1,$1)",[now()]);
  globalThis.__clerk={calls:0,role:'org:member',auth:{userId:'user_admin',orgId:'org_r',orgRole:'org:admin'}};
  for(let index=0;index<20;index++) assert.equal((await session.getRentiaUser()).role,'admin');
  assert.equal(globalThis.__clerk.calls,0);
  // Sin el dato en la sesión se consulta a Clerk, pero la respuesta se reutiliza un rato.
  globalThis.__clerk.auth={userId:'user_member',orgId:'org_r'};
  for(let index=0;index<20;index++) assert.equal((await session.getRentiaUser()).role,'member');
  assert.equal(globalThis.__clerk.calls,1);
  // Alguien que no es miembro no entra.
  globalThis.__clerk.role=undefined;
  assert.equal(await session.memberRole('org_r','user_stranger'),null);
});
