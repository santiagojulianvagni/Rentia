import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import ts from 'typescript';
import {createTestDatabase} from './helpers/postgres.mjs';

registerHooks({resolve(specifier,context,next){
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
process.env.TOKEN_ENCRYPTION_KEY=Buffer.alloc(32,9).toString('base64');process.env.META_APP_ID='11';process.env.META_APP_SECRET='meta-secret';
const {setDatabase}=await import('../db/client.ts');
const database=await import('../db/database.ts');
const {connectionsView}=await import('../server/connections-view.ts');
const {dailyConnectionNotices}=await import('../server/connection-notices.ts');
const meta=await import('../lib/meta.ts');
const now=new Date('2026-12-29T18:00:00Z'),ago=hours=>new Date(now.getTime()-hours*3600000).toISOString();

async function setup() {
  const {pg,driver}=await createTestDatabase();setDatabase(driver);
  for(const id of ['a','b'])await pg.query("INSERT INTO accounts (user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES ($1,$1||'@tienda.com','Ana','Tienda',$2,$2,$2)",[id,ago(5000)]);
  const connect=async(user,provider,{status='connected',last=ago(1),error=null,notice=null,until=null,scopes=''}={})=>{
    await pg.query('INSERT INTO integrations (user_id,provider,external_store_id,encrypted_access_token,token_iv,status,scopes,connected_at,updated_at,permission_until) VALUES ($1,$2,$1||$2,$3,$3,$4,$5,$6,$6,$7)',[user,provider,'secreto',status,scopes,ago(3000),until]);
    await pg.query("INSERT INTO sync_status (user_id,provider,status,last_completed_at,last_error,webhook_status,last_webhook_at) VALUES ($1,$2,$3,$4,$5,'active',$6)",[user,provider,error?'error':'success',last,error,notice]);
  };
  const order=(user,provider,id,at)=>pg.query("INSERT INTO orders (user_id,provider,external_order_id,total,source_created_at,status,payment_status,synced_at) VALUES ($1,$2,$3,100,$4,'open','paid',$4)",[user,provider,id,at]);
  return {pg,connect,order};
}

test('the section knows each connection of the store, without secrets or other stores',async()=>{
  const {pg,connect,order}=await setup();
  await connect('a','mercadolibre',{notice:'2026-11-06T03:04:00.000Z'});await connect('a','meta',{scopes:'ads_read,ads_management',last:ago(2)});await connect('b','tiktok');
  await order('a','mercadolibre','1','2026-10-30T12:00:00.000Z');await order('a','mercadolibre','2','2026-11-22T12:00:00.000+00:00');await order('a','mercadolibre','3','2026-11-26T12:00:00.000Z');await order('b','mercadolibre','4','2026-12-01T12:00:00.000Z');
  await database.upsertMetaAdAccounts('a',[{externalId:'act_1',name:'Principal',currency:'ARS',timezoneName:null,accountStatus:1,lifetimeSpend:900},{externalId:'act_2',name:'Vieja',currency:'ARS',timezoneName:null,accountStatus:1,lifetimeSpend:0}]);
  for(const [account,date] of [['act_1','2026-05-02'],['act_2','2026-01-02']])await pg.query("INSERT INTO meta_insights_daily (user_id,external_account_id,external_campaign_id,insight_date,spend,synced_at) VALUES ('a',$1,'c',$2,10,$3)",[account,date,ago(1)]);
  const view=await connectionsView('a',now.getTime());
  assert.deepEqual(view.facts.map(fact=>fact.key),['mercadolibre','meta']);
  const [meli,ads]=view.facts;
  assert.equal(meli.count,3);assert.equal(meli.since,'2026-10-30T12:00:00.000Z');assert.equal(meli.missed.count,2);
  assert.equal(ads.account,'Principal');assert.equal(ads.since,'2026-05-02','solo las cuentas que se suman');assert.equal(ads.canEdit,true);
  assert.doesNotMatch(JSON.stringify(view),/secreto/);
  // La que se medía sigue sumando cuando se elige otra como principal desde Integraciones.
  await database.selectMetaAdAccount('a','act_2',true);
  assert.deepEqual((await pg.query("SELECT external_account_id AS id,selected,included FROM meta_ad_accounts WHERE user_id='a' ORDER BY 1")).rows.map(row=>[row.id,Number(row.selected),Number(row.included)]),[['act_1',0,1],['act_2',1,0]]);
  await pg.close();
});

test('one email per cut connection, never for a hiccup or an old one',async()=>{
  const {pg,connect}=await setup(),sent=[],send=async(to,email)=>{sent.push([to,email]);return {sent:true,id:'1'};};
  await connect('a','meta',{error:'Meta cortó el permiso guardado. Volvé a conectar Meta Ads desde Integraciones.',last:ago(30)});
  await connect('a','mercadolibre',{error:'mercadolibre_api_unavailable',last:ago(60)});
  await connect('b','tiktok',{error:'TikTok rechazó el permiso guardado. Volvé a conectar TikTok Ads desde Integraciones.',last:ago(24*45)});
  await dailyConnectionNotices(now,send);await dailyConnectionNotices(new Date(now.getTime()+86400000),send);
  assert.equal(sent.length,1);assert.equal(sent[0][0],'a@tienda.com');assert.equal(sent[0][1].subject,'Meta Ads se desconectó de Rentia');
  assert.doesNotMatch(sent[0][1].html,/Mercado Libre/);
  // Se vuelve a conectar y, semanas después, el permiso está por vencer.
  await database.saveIntegration({userId:'a',provider:'meta',storeId:'ameta',encryptedToken:'x',iv:'x',scopes:''});
  await pg.query("UPDATE sync_status SET status='success',last_error=NULL,last_completed_at=$1 WHERE provider='meta'",[ago(1)]);
  await pg.query("UPDATE integrations SET permission_until='2027-01-02T12:00:00.000Z' WHERE provider='meta'");
  await dailyConnectionNotices(now,send);await dailyConnectionNotices(new Date(now.getTime()+86400000),send);
  assert.equal(sent.length,2);assert.equal(sent[1][1].subject,'El permiso de Meta Ads está por vencer');
  await pg.close();
});

test('Meta: the permission date is asked once a day to the app and forgotten when reconnecting',async()=>{
  const {pg,connect}=await setup();await connect('a','meta');
  const calls=[],real=globalThis.fetch;
  globalThis.fetch=async url=>{calls.push(new URL(String(url)));return Response.json({data:{expires_at:0,data_access_expires_at:Date.parse('2027-03-01T00:00:00Z')/1000}});};
  try {
    await meta.checkMetaPermission('a','token-de-la-tienda',now);await meta.checkMetaPermission('a','token-de-la-tienda',new Date(now.getTime()+3600000));
    assert.equal(calls.length,1);assert.match(calls[0].pathname,/debug_token$/);assert.equal(calls[0].searchParams.get('access_token'),'11|meta-secret');assert.equal(calls[0].searchParams.get('input_token'),'token-de-la-tienda');
  } finally {globalThis.fetch=real;}
  const row=async()=>(await pg.query("SELECT permission_until,permission_checked_at FROM integrations WHERE user_id='a'")).rows[0];
  assert.equal((await row()).permission_until,'2027-03-01T00:00:00.000Z');
  assert.equal(meta.metaPermissionUntil({data:{expires_at:0,data_access_expires_at:0}}),null,'no vence');
  await database.saveIntegration({userId:'a',provider:'meta',storeId:'ameta',encryptedToken:'x',iv:'x',scopes:''});
  assert.deepEqual(await row(),{permission_until:null,permission_checked_at:null});
  assert.match(meta.metaSyncMessage(new meta.MetaApiError('Session has expired',190)),/cortó el permiso.*Volvé a conectar/);
  assert.match(meta.metaSyncMessage(new meta.MetaApiError('User request limit reached',17)),/pausa/);
  assert.doesNotMatch(meta.metaSyncMessage(new Error('fetch failed')),/fetch/);
  await pg.close();
});
