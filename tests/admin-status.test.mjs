import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {registerHooks} from 'node:module';
import {createTestDatabase} from './helpers/postgres.mjs';

// Administración, etapa 3: estado (conexiones, errores, gasto de Renti), registro de cambios y Excel.
globalThis.__clerkUser=null;
registerHooks({resolve(specifier,context,next){
  if(specifier==='@clerk/nextjs/server')return {url:'data:text/javascript,export async function currentUser(){return globalThis.__clerkUser;}export async function clerkClient(){return {};}export async function auth(){return {};}',shortCircuit:true};
  if(specifier==='next/server')return next('next/server.js',context);
  // La sesión de un dueño, sin escribir acá su email (en el código solo está la huella).
  if(specifier.endsWith('server/rentia-owner'))return {url:'data:text/javascript,export async function rentiaOwner(){return globalThis.__owner??null;}',shortCircuit:true};
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
}});
const {setDatabase}=await import('../db/client.ts');
const database=await import('../db/database.ts');
const billingDb=await import('../db/billing.ts');
const admin=await import('../db/admin.ts');
const {connectionIssue}=await import('../lib/admin-health.ts');
const {xlsxFile}=await import('../lib/xlsx-file.ts');
const {default:readXlsx}=await import('read-excel-file/node');
const statusRoute=await import('../app/api/admin/status/route.ts');
const accountsRoute=await import('../app/api/admin/accounts/route.ts');
const billingRoute=await import('../app/api/admin/billing/route.ts');
const HOUR=3600000;
const iso=ms=>new Date(ms).toISOString();
const origin='https://rentia.example.invalid';
const post=(route,path,body)=>route.POST(new Request(`${origin}${path}`,{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify(body)}));

async function setup() {
  const {pg,driver}=await createTestDatabase();setDatabase(driver);
  for(const id of ['u','v'])await pg.query("INSERT INTO accounts (user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES ($2,$2||'@tienda.com','Ana','Tienda '||$2,$1,$1,$1)",[iso(Date.now()),id]);
  return pg;
}

test('a connection is flagged only when somebody has to look at it',()=>{
  const now=Date.now();
  const row=extra=>({user_id:'u',provider:'tiendanube',connection:'connected',sync:'success',last_error:null,webhook_error:null,last_completed_at:iso(now-HOUR),connected_at:iso(now-900*HOUR),store_name:'x',email:'x@x.com',is_test:null,...extra});
  assert.equal(connectionIssue(row(),now),null);
  assert.equal(connectionIssue(row({connection:'reauthorization_required'}),now).kind,'reconnect');
  assert.equal(connectionIssue(row({provider:'mercadopago',connection:'reauthorize',sync:'error',last_error:'reauthorize'}),now).kind,'reconnect');
  assert.deepEqual(connectionIssue(row({sync:'error',last_error:'boom'}),now),{level:'amber',kind:'failed',since:iso(now-HOUR),error:'boom'},'one failure soon after a good read');
  assert.equal(connectionIssue(row({sync:'error',last_error:'boom',last_completed_at:iso(now-30*HOUR)}),now).level,'red');
  assert.equal(connectionIssue(row({last_completed_at:iso(now-49*HOUR)}),now).kind,'stale');
  assert.equal(connectionIssue(row({provider:'meta',last_completed_at:iso(now-500*HOUR)}),now),null,'ads are read when the store opens the panel');
  assert.equal(connectionIssue(row({provider:'mercadolibre',connection:'authorized',sync:null,last_completed_at:null,connected_at:iso(now-HOUR)}),now),null,'a new connection still importing is fine');
  assert.equal(connectionIssue(row({webhook_error:'nope'}),now).kind,'webhook');
});

test('the status puts together connections, errors and the assistant spend; only owners see it',async()=>{
  const pg=await setup();const now=iso(Date.now());
  await pg.query("INSERT INTO integrations (user_id,provider,external_store_id,encrypted_access_token,token_iv,status,connected_at,updated_at) VALUES ('u','tiendanube','1','x','x','connected',$1,$1),('u','shopify','2','x','x','disconnected',$1,$1),('v','mercadolibre','3','x','x','reauthorization_required',$1,$1)",[now]);
  await database.markSyncFailed('u','tiendanube','HTTP 500');
  await database.recordError({source:'server',path:'p',message:'uno',userId:'u'});await database.recordError({source:'server',path:'p',message:'uno',userId:'u'});
  const month=new Date(Date.now()-3*HOUR).toISOString().slice(0,7);
  await pg.query("INSERT INTO ai_usage (user_id,day,questions,cost_micros,updated_at) VALUES ('u',$1,3,1500000,'x'),('v',$1,1,250000,'x'),('v','2020-01-01',9,9000000,'x')",[`${month}-01`]);
  globalThis.__owner=null;assert.equal((await statusRoute.GET()).status,403);
  globalThis.__owner='duenio@rentia';
  const data=await (await statusRoute.GET()).json();
  assert.deepEqual(data.connections.map(item=>[item.user_id,item.provider,item.kind]).sort(),[['u','tiendanube','failed'],['v','mercadolibre','reconnect']]);
  assert.equal(data.connected,2,'a disconnected channel does not count');
  assert.deepEqual(data.errors.map(item=>[item.message,item.count,item.store_name]),[['uno',2,'Tienda u']]);
  assert.equal(data.assistant.spent,1.75);assert.equal(data.assistant.questions,4);assert.equal(data.assistant.budget,80);assert.equal(data.assistant.stores[0].user_id,'u');
  await pg.close();
});

test('every change is written down with who did it, and the note text is not',async()=>{
  const pg=await setup();globalThis.__owner='duenio@rentia';
  const act=body=>post(accountsRoute,'/api/admin/accounts',{userId:'u',...body});
  assert.equal((await act({action:'extend_trial',days:7})).status,200);
  assert.equal((await act({action:'note',note:'dato privado'})).status,200);
  assert.equal((await act({action:'revoke'})).status,200);
  assert.equal((await act({action:'grant',planId:'pro'})).status,200);
  assert.equal((await act({action:'extend_trial',days:7})).status,409,'not available any more');
  assert.equal((await act({action:'revoke'})).status,200);
  assert.equal((await act({action:'test',test:true})).status,200);
  const refund=await billingDb.createBillingRefund({userId:'v',provider:'shopify',reason:'annual_cancel',subscriptionId:'s',mpPaymentId:null,paidAmount:390,refundAmount:234.5,currency:'USD',status:'manual'});
  assert.equal((await post(billingRoute,'/api/admin/billing',{action:'mark_manual',id:refund.id})).status,200);
  await database.createWithdrawalRequest({code:'ARR-LOG00001',name:'Ana',email:'nadie@x.com',store:null,reason:null,ipHash:null});
  const [withdrawal]=await billingDb.listOpenWithdrawals();
  assert.equal((await post(billingRoute,'/api/admin/billing',{action:'close_withdrawal',id:withdrawal.id})).status,200);
  globalThis.__owner='socio@rentia';
  const {log}=await (await statusRoute.GET()).json();
  const lines=log.map(item=>item.detail).reverse();
  assert.match(lines[0],/^Alargó la prueba 7 días, hasta el \d\d\/\d\d\/\d{4}$/);
  assert.deepEqual(lines.slice(1),['Cambió la nota','Le dio Pro sin cargo','Le quitó Pro sin cargo','La marcó como cuenta de prueba','Marcó como devueltos a mano USD 234,5','Cerró sin cambios el arrepentimiento ARR-LOG00001']);
  assert.ok(log.every(item=>item.by==='duenio@rentia'));assert.doesNotMatch(JSON.stringify(log),/privado/);
  await pg.query("DELETE FROM accounts WHERE user_id='u'");
  assert.equal((await admin.listAdminLog()).find(item=>item.detail==='Cambió la nota').user_id,null,'the entry stays without the store');
  await pg.close();
});

test('the Excel file opens with real dates and numbers, and odd text intact',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'rentia-xlsx-')),path=join(dir,'a.xlsx');
  try{
    writeFileSync(path,xlsxFile('Tiendas',['Tienda','Alta','Cobro'],[['Ñandú & "Cía" <x>',new Date(2026,11,26,23,30),1234.5],['=1+1',null,0]]));
    const rows=await readXlsx(path);
    assert.deepEqual(rows[0],['Tienda','Alta','Cobro']);
    assert.equal(rows[1][0],'Ñandú & "Cía" <x>');assert.equal(rows[1][1].toISOString().slice(0,10),'2026-12-26');assert.equal(rows[1][2],1234.5);
    assert.deepEqual(rows[2],['=1+1',null,0],'text is never a formula');
  }finally{rmSync(dir,{recursive:true,force:true});}
});
