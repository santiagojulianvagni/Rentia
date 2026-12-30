import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {registerHooks} from 'node:module';
import {fileURLToPath} from 'node:url';
import ts from 'typescript';
import {createTestDatabase} from './helpers/postgres.mjs';

// Actualización de las tiendas durante la noche: todas, en varias tandas, sin que una lenta o rota frene
// a las demás ni a los cobros y mails de la mañana. La base es de prueba y no se consulta ninguna tienda real.
const stub=code=>({url:`data:text/javascript,${encodeURIComponent(code)}`,shortCircuit:true});
const adsUrl=new URL('../lib/meli-ads.ts',import.meta.url).href;
registerHooks({resolve(specifier,context,next){
  if(context.parentURL?.endsWith('/server/store-updates.ts')) {
    if(specifier==='../lib/tiendanube')return stub("export const reconcileTiendanube=user=>globalThis.__read('tiendanube',user);");
    if(specifier==='../lib/shopify')return stub("export const shopifyConfigured=()=>true;export const reconcileShopify=user=>globalThis.__read('shopify',user);");
    if(specifier==='../lib/mercadolibre')return stub('export const mercadoLibreConfigured=()=>true;');
    if(specifier==='../lib/mercadolibre-sync')return stub("export const reconcileMercadoLibre=(user,force,options)=>globalThis.__read('mercadolibre',user,options);");
    if(specifier==='../lib/meli-billing-sync')return stub("export const syncMeliCharges=async user=>{(globalThis.__charges??=[]).push(user);return {connected:true,pending:false,error:null,retryAt:0};};");
    if(specifier==='../lib/meta')return stub("export const syncMetaAds=user=>globalThis.__read('meta',user);");
    if(specifier==='../lib/tiktok')return stub("export const tiktokConfigured=()=>true;export const syncTiktokAds=user=>globalThis.__read('tiktok',user);");
    if(specifier==='../lib/google-ads')return stub("export const googleAdsConfigured=()=>true;export const syncGoogleAds=user=>globalThis.__read('google_ads',user);");
    if(specifier==='../lib/meli-ads')return stub(`export {meliAdsUsersForReconciliation} from '${adsUrl}';export const syncMeliAds=async user=>({done:true});`);
  }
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
const {runStoreQueue}=await import('../lib/store-queue.ts');
const {setDatabase}=await import('../db/client.ts');
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));

test('a slow or broken store never holds back the others, and big ones get another turn at the end',async()=>{
  const seen=[];
  const job=(channel,userId,outcomes,ms=1)=>({channel,userId,run:async()=>{seen.push(userId);await wait(ms);const next=outcomes.shift()??'done';if(next==='boom')throw new Error('store_down');return next;}});
  const result=await runStoreQueue([[job('a','big',['more','more','done']),job('a','broken',['boom']),job('a','ok1',[])],[job('b','ok2',[]),job('b','paused',['later'])]],{budgetMs:5000,parallel:1});
  assert.deepEqual(seen,['big','ok2','broken','paused','ok1','big','big']);
  assert.deepEqual([result.updated,result.failed,result.unfinished,result.left],[3,1,1,0]);
  assert.deepEqual(result.errors,[{channel:'a',userId:'broken',error:'store_down'}]);
  const endless=await runStoreQueue([[job('a','endless',Array(50).fill('more'))]],{budgetMs:5000,parallel:2});
  assert.equal(endless.unfinished,1);assert.equal(seen.filter(id=>id==='endless').length,5);
  const late=await runStoreQueue([Array.from({length:40},(_,index)=>job('a',`s${index}`,[],20))],{budgetMs:100,parallel:2});
  assert.ok(late.left>0&&late.updated>0&&late.updated+late.left===40,'no arranca tiendas con el tiempo vencido');
});

test('all the stores are updated in one night, each one once',async()=>{
  const {pg,driver}=await createTestDatabase();setDatabase(driver);
  try {
    const {updateStores}=await import('../server/store-updates.ts');
    const old=new Date(Date.now()-26*3600000).toISOString(),amounts={tiendanube:60,shopify:25,mercadolibre:25};
    for(const [provider,count] of Object.entries(amounts))for(let index=0;index<count;index++) {
      const user=`${provider}-${index}`;
      await pg.query('INSERT INTO accounts (user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES ($1,$2,$1,$1,$3,$3,$3)',[user,`${user}@example.invalid`,old]);
      await pg.query("INSERT INTO integrations (user_id,provider,external_store_id,encrypted_access_token,token_iv,status,connected_at,updated_at) VALUES ($1,$2,$1,'x','x','connected',$3,$3)",[user,provider,old]);
      await pg.query("INSERT INTO sync_status (user_id,provider,status,last_started_at,last_completed_at) VALUES ($1,$2,'success',$3,$3)",[user,provider,old]);
    }
    // Recién actualizada (alguien abrió el panel): no hace falta repetirla.
    await pg.query("UPDATE sync_status SET last_completed_at=$1,last_started_at=$1 WHERE user_id='tiendanube-59'",[new Date().toISOString()]);
    const reads={};
    globalThis.__read=async(provider,user,options)=>{
      reads[user]=(reads[user]||0)+1;
      if(provider==='mercadolibre')assert.equal(options.notices,false,'de madrugada no salen mails de despachos');
      await wait(15);
      const now=new Date().toISOString();
      await pg.query('UPDATE sync_status SET last_started_at=$1 WHERE user_id=$2',[now,user]);
      if(user==='tiendanube-0'){await pg.query("UPDATE sync_status SET status='error' WHERE user_id=$1",[user]);throw new Error('token_revoked');}
      await pg.query("UPDATE sync_status SET status='success',last_completed_at=$1 WHERE user_id=$2",[now,user]);
      return {pending:false,skipped:false,busy:false};
    };
    const nights=[];
    for(let slot=0;slot<5;slot++)nights.push(await updateStores('https://rentia.example.invalid/api/cron/stores',{budgetMs:slot===0?250:20_000}));
    assert.ok(nights[0].left>0,'la primera tanda no llega con todas');
    assert.equal(nights[1].left,0,'la segunda termina las que faltaban');
    assert.equal(nights[2].channels.tiendanube.updated,0);
    const others=Object.entries(reads).filter(([user])=>user!=='tiendanube-0');
    assert.equal(others.length,60+25+25-2);assert.ok(others.every(([,times])=>times===1));
    assert.equal(reads['tiendanube-59'],undefined);assert.ok(reads['tiendanube-0']<=5,'la que falla se reintenta una vez por tanda');
  } finally {setDatabase(null);delete globalThis.__read;await pg.close();}
});

test('ad spend is read every night too, only where it can be read',async()=>{
  const {pg,driver}=await createTestDatabase();setDatabase(driver);
  try {
    const {updateStores}=await import('../server/store-updates.ts');
    const old=new Date(Date.now()-26*3600000).toISOString(),recent=new Date().toISOString();
    const store=async(user,provider,{selected=1,last=old,error=null}={})=>{
      await pg.query('INSERT INTO accounts (user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES ($1,$2,$1,$1,$3,$3,$3) ON CONFLICT DO NOTHING',[user,`${user}@example.invalid`,old]);
      await pg.query("INSERT INTO integrations (user_id,provider,external_store_id,encrypted_access_token,token_iv,status,connected_at,updated_at) VALUES ($1,$2,$1,'x','x','connected',$3,$3)",[user,provider,old]);
      await pg.query('INSERT INTO sync_status (user_id,provider,status,last_started_at,last_completed_at,last_error) VALUES ($1,$2,$3,$4,$4,$5)',[user,provider,error?'error':'success',last,error]);
      const table={meta:'meta_ad_accounts',tiktok:'tiktok_ad_accounts',google_ads:'google_ads_accounts'}[provider];
      await pg.query(`INSERT INTO ${table} (user_id,external_account_id,name,currency,selected,synced_at) VALUES ($1,'1','Cuenta','ARS',$2,$3)`,[user,selected,old]);
    };
    await store('a','meta');await store('a','tiktok');await store('a','google_ads');
    await store('sin-cuenta','meta',{selected:0});await store('al-dia','meta',{last:recent});
    await store('cortada','meta',{error:'Meta cortó el permiso guardado. Volvé a conectar Meta Ads desde Integraciones.'});
    await store('pausada','meta',{error:'Meta pidió una pausa. Probá de nuevo en unos minutos.'});
    const reads=[];globalThis.__read=async(provider,user)=>{reads.push(`${provider}:${user}`);};
    await updateStores('https://rentia.example.invalid/api/cron/stores',{budgetMs:5000});
    assert.deepEqual(reads.sort(),['google_ads:a','meta:a','meta:pausada','tiktok:a']);
  } finally {setDatabase(null);delete globalThis.__read;await pg.close();}
});

test('the schedule fits the daily limit of the plan and never mixes stores with charges and emails',()=>{
  const read=path=>readFileSync(new URL(`../${path}`,import.meta.url),'utf8');
  const crons=JSON.parse(read('vercel.json')).crons;
  for(const cron of crons)assert.match(cron.schedule,/^\d{1,2} \d{1,2} \* \* \*$/,'una vez por día cada una: con más, Vercel rechaza la publicación');
  const hour=path=>crons.filter(cron=>cron.path===path).map(cron=>Number(cron.schedule.split(' ')[1]));
  assert.equal(hour('/api/cron/stores').length,5);
  assert.ok(Math.max(...hour('/api/cron/stores'))<hour('/api/cron/reconcile')[0],'las tiendas se actualizan antes de los mails de la mañana');
  assert.doesNotMatch(read('app/api/cron/reconcile/route.ts'),/reconcile(?:Tiendanube|Shopify|MercadoLibre)|syncMeliAds/);
  assert.match(read('app/api/cron/stores/route.ts'),/rejectUnauthorizedCron/);
});

test('a channel with few requests per minute goes back to the queue and never holds the other stores',async()=>{
  const ran=[];let turns=0;
  const slow={channel:'cargos',userId:'a',run:async()=>{ran.push('a');return ++turns<3?Date.now()+60:'done';}},other={channel:'cargos',userId:'b',run:async()=>{ran.push('b');return 'done';}};
  const result=await runStoreQueue([[slow,other]],{budgetMs:5000,parallel:1});
  assert.deepEqual(ran,['a','b','a','a']);assert.equal(result.updated,2);assert.equal(result.left,0);
  // Si el turno siguiente cae después del tope, queda para la otra tanda.
  const late=await runStoreQueue([[{channel:'cargos',userId:'a',run:async()=>Date.now()+60_000}]],{budgetMs:1000,parallel:2});
  assert.equal(late.left,1);assert.equal(late.updated,0);
});
