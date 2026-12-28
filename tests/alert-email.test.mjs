import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {createTestDatabase} from './helpers/postgres.mjs';

registerHooks({resolve(specifier,context,next){
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
}});
const {setDatabase}=await import('../db/client.ts');
const database=await import('../db/database.ts');
const {alertKeys}=await import('../lib/alert-marks.ts');
const {buildAlerts,defaultAlertSettings}=await import('../lib/alerts.ts');
const {alertEmailFor}=await import('../lib/alert-notices.ts');

// Mail de cosas urgentes: apagado por defecto, uno por día como mucho y solo con algo nuevo de alta prioridad.
const money=value=>`$ ${Math.round(value)}`;
const campaign=(name,profit)=>({key:name,channel:'meta',name,active:true,spend:50000,revenue:0,roas:0,breakEvenRoas:3,margin:.3,profit,verdict:'pierde',dailyBudget:null});
const loaded=(campaigns,extra={})=>async()=>({reputation:false,syncDone:true,input:{metrics:{revenue:1000,profit:300,margin:30,orders:30},previous:null,quality:{completeOrders:30,totalOrders:30},adsConnected:true,metaProblem:null,products:[],missingCosts:0,campaigns,settings:defaultAlertSettings,money,today:'2026-12-28',...extra}});

test('the urgent alerts mail is off by default and sends only what is new, once a day',async()=>{
  const {pg,driver}=await createTestDatabase();setDatabase(driver);
  await pg.query("INSERT INTO accounts (user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES ('s','duena@tienda.com.ar','Ana','Tienda','2026-08-01','2026-08-01','2026-08-01')");
  const {alertEmail}=await database.getAlertSettings('s');
  assert.equal(alertEmail,false);
  assert.deepEqual(await database.alertEmailUsers(),[]);
  await pg.query("INSERT INTO alert_settings (user_id,alert_email,updated_at) VALUES ('s',TRUE,'2026-08-01')");
  assert.deepEqual(await database.alertEmailUsers(),['s']);

  const mails=[],send=async(_to,message)=>{mails.push(message);return {sent:true};};
  const run=(day,load)=>alertEmailFor('s',{now:new Date(`${day}T12:00:00Z`),send,load});
  // Un aviso amarillo no manda mail.
  assert.equal((await run('2026-12-28',loaded([],{products:[{product_name:'P',stock:3,units_sold:10,profit:10,days_stock:2}]}))).sent,false);
  assert.equal(mails.length,0);
  const one=loaded([campaign('A',-9000)]);
  assert.equal((await run('2026-12-28',one)).sent,true);
  assert.match(mails[0].text,/En juego: \$ 9\.000/);
  assert.match(mails[0].text,/section=acciones/);
  // Al otro día sigue igual: no se repite. Si aparece otra, sí.
  assert.equal((await run('2026-12-29',one)).sent,false);
  const two=loaded([campaign('A',-9000),campaign('B',-5000)]);
  assert.equal((await run('2026-12-28',two)).sent,false,'ya salió uno ese día');
  assert.equal((await run('2026-12-29',two)).sent,true);
  assert.equal(mails.length,2);
});

test('what the owner already hid in the panel is not mailed',async()=>{
  const {pg,driver}=await createTestDatabase();setDatabase(driver);
  await pg.query("INSERT INTO accounts (user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES ('s','duena@tienda.com.ar','Ana','Tienda','2026-08-01','2026-08-01','2026-08-01')");
  const load=loaded([campaign('A',-9000)]),alert=buildAlerts((await load()).input)[0];
  await database.saveAlertReads('s','s',alertKeys(alert),'snoozed:2027-01-04');
  const send=async()=>assert.fail('no tiene que salir');
  assert.equal((await alertEmailFor('s',{now:new Date('2026-12-29T12:00:00Z'),send,load})).sent,false);
});

test('snoozed and done marks are kept with their date and can be undone',async()=>{
  const {pg,driver}=await createTestDatabase();setDatabase(driver);
  await pg.query("INSERT INTO accounts (user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES ('s','s@example.invalid','Owner','Store','2026-08-01','2026-08-01','2026-08-01')");
  await database.saveAlertReads('s','owner',['margin-low|=5'],'done:2999-01-01');
  await database.saveAlertReads('s','owner',['costs|=2'],'snoozed:2020-01-01');
  assert.deepEqual(await database.saveAlertReads('s','owner',['margin-low|=5','costs|=2'],'seen'),{'margin-low|=5':'done:2999-01-01','costs|=2':'seen'});
  assert.deepEqual(await database.deleteAlertReads('s','owner',['margin-low|=9']),{'costs|=2':'seen'});
  await assert.rejects(database.saveAlertReads('s','owner',['costs|=2'],'done:pronto'));
});
