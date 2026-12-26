import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const {metaAccountProblem}=await import('../lib/meta-account-status.ts');
const {buildAlerts,defaultAlertSettings,urgentAlerts}=await import('../lib/alerts.ts');
const {buildDictionary,translateText}=await import('../lib/ui-translate.ts');
const account=account_status=>({external_account_id:'act_123',name:'Naturae',account_status});
const base={metrics:null,previous:null,adsConnected:true,products:[],missingCosts:0,campaigns:[],settings:defaultAlertSettings,money:String};
const STATES=[2,3,7,8,9,100,101];

test('an unpaid account is reported as stopped, with the way to fix it',()=>{
  const problem=metaAccountProblem(account(3));
  assert.deepEqual([problem.kind,problem.stopped,problem.title],['danger',true,'Meta frenó tus anuncios por un pago pendiente']);
  assert.match(problem.detail,/cuenta Naturae/);
  assert.equal(problem.url,'https://adsmanager.facebook.com/adsmanager/manage/campaigns?act=123');
});

test('active, unknown or missing accounts raise nothing; a grace period is only a warning',()=>{
  for(const status of [0,1,201,999])assert.equal(metaAccountProblem(account(status)),null);
  assert.equal(metaAccountProblem(null),null);
  assert.deepEqual([metaAccountProblem(account('9')).kind,metaAccountProblem(account(9)).stopped],['warning',false]);
});

test('it reaches the bell, and stops when paid or when Meta is disconnected',()=>{
  const ids=input=>urgentAlerts(buildAlerts({...base,...input})).map(alert=>alert.id);
  assert.deepEqual(ids({metaProblem:metaAccountProblem(account(3))}),['meta-account-3']);
  assert.deepEqual(ids({metaProblem:metaAccountProblem(account(1))}),[]);
  assert.deepEqual(ids({metaProblem:metaAccountProblem(account(3)),adsConnected:false}),[]);
  assert.deepEqual(ids({}),[]);
});

test('every notice is translated',async()=>{
  for(const lang of ['en','pt']) {
    const dictionary=buildDictionary(lang,JSON.parse(await readFile(new URL(`../lib/i18n/ui-${lang}.json`,import.meta.url),'utf8')));
    for(const status of STATES){const {title,detail}=metaAccountProblem(account(status));for(const text of [title,detail]){const out=translateText(dictionary,text);assert.ok(out&&out!==text&&!/Los anuncios|frenó/.test(out),`${lang}: ${text} → ${out}`);}}
  }
});
