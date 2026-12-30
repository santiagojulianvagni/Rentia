import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createTestDatabase} from './helpers/postgres.mjs';

// Mis logros: las metas del mes que quedan guardadas y el festejo que sale una sola vez por persona.
const ts=(await import('typescript')).default;
registerHooks({resolve(specifier,context,next){
  if(specifier.endsWith('server/http/route')){const handler=JSON.stringify(new URL('../server/http/handler.ts',import.meta.url).href);return {url:'data:text/javascript,'+encodeURIComponent(`import {createRoute} from ${handler};export {HttpError,validate} from ${handler};export const route=createRoute({getUser:async()=>({id:'s',role:'owner',email:'s@b.com'}),canManage:()=>globalThis.manages!==false,publicOrigin:()=>'https://www.rentiaapp.com',logError:entry=>console.error(entry)});`),shortCircuit:true};}
  if(specifier.endsWith('server/team-permissions'))return {url:'data:text/javascript,'+encodeURIComponent('export const canEditArea=async()=>globalThis.manages!==false;'),shortCircuit:true};
  if(specifier.endsWith('server/rentia-owner'))return {url:'data:text/javascript,'+encodeURIComponent('export const rentiaOwner=async()=>globalThis.boss;'),shortCircuit:true};
  if(specifier==='next/server')return next('next/server.js',context);
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
},load(url,context,next){
  if(!url.startsWith('file:')||!url.endsWith('.ts'))return next(url,context);
  return {format:'module',shortCircuit:true,source:ts.transpileModule(readFileSync(fileURLToPath(url),'utf8'),{fileName:fileURLToPath(url),compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText};
}});
const {setDatabase}=await import('../db/client.ts');
const goals=await import('../db/achievements.ts');

test('the goals of each month are kept, and changing one never loses a goal already reached',async()=>{
  const {pg,driver}=await createTestDatabase();setDatabase(driver);
  for(const id of ['s','otra'])await pg.query(`INSERT INTO accounts (user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES ('${id}','${id}@b.com','Ana','Tienda','2026-01-01','2026-01-01','2026-01-01')`);
  let id=0;const order=(created,total,status='paid')=>pg.query("INSERT INTO orders (user_id,provider,external_order_id,order_number,status,payment_status,total,subtotal,discount,source_created_at,synced_at) VALUES ('s','tiendanube',$1,$1,'open',$2,$3,$3,0,$4,'2026-12-15')",[String(++id),status,total,created]);
  await order('2026-11-05T15:00:00Z',60000);await order('2026-11-08T15:00:00Z',50000);await order('2026-11-09T15:00:00Z',900000,'pending');
  // Las 23 h del 30 de noviembre en Argentina todavía es noviembre.
  await order('2026-12-01T02:00:00Z',5000);
  await goals.setMonthlyGoal('s','2026-11',100000);
  assert.equal(await goals.getMonthlyGoal('s','2026-11'),100000);
  assert.deepEqual(await goals.listGoals('s'),[{month:'2026-11',amount:100000,active:true,revenue:115000,reachedOn:'2026-11-08'}]);
  // Se pone una más alta: la cumplida queda como logro y la vigente es la nueva.
  await goals.setMonthlyGoal('s','2026-11',200000);
  assert.deepEqual((await goals.listGoals('s')).map(goal=>[goal.amount,goal.active,goal.reachedOn]),[[200000,true,null],[100000,false,'2026-11-08']]);
  // Otra más: la que no se cumplió se borra.
  await goals.setMonthlyGoal('s','2026-11',300000);
  assert.deepEqual((await goals.listGoals('s')).map(goal=>goal.amount),[300000,100000]);
  await goals.setMonthlyGoal('s','2026-11',null);
  assert.equal(await goals.getMonthlyGoal('s','2026-11'),null);assert.deepEqual((await goals.listGoals('s')).map(goal=>goal.amount),[100000]);
  await goals.setMonthlyGoal('s','2026-12',50000);
  assert.deepEqual((await goals.listGoals('s')).map(goal=>[goal.month,goal.revenue]),[['2026-12',0],['2026-11',115000]]);
  assert.deepEqual(await goals.listGoals('otra'),[]);

  // El festejo: una vez por persona, no por aparato; cada una del equipo tiene el suyo.
  assert.equal(await goals.claimCelebration('s','ana','day-2026-12-01'),true);
  assert.equal(await goals.claimCelebration('s','ana','day-2026-12-01'),false);
  assert.equal(await goals.claimCelebration('s','beto','day-2026-12-01'),true);
  assert.equal(await goals.claimCelebration('s','ana','week-2026-12-01',new Date(Date.now()+200*86400000)),true);
  assert.equal(await goals.claimCelebration('s','ana','day-2026-12-01'),true);
  await pg.close();
});
