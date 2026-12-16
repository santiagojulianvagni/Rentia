import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createTestDatabase} from './helpers/postgres.mjs';

// Renti con IA: cupo diario por plan, tope de gasto del mes, permisos y el resumen de números.
// El resumen usa la sincronización de Mercado Libre, que Node no puede solo "despojar": se transpila.
const ts=(await import('typescript')).default;
registerHooks({resolve(specifier,context,next){
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
},load(url,context,next){
  if(!url.startsWith('file:')||!url.endsWith('.ts'))return next(url,context);
  const source=readFileSync(fileURLToPath(url),'utf8');
  return {format:'module',shortCircuit:true,source:ts.transpileModule(source,{fileName:fileURLToPath(url),compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText};
}});
const limits=await import('../lib/assistant-limits.ts');
const {setDatabase}=await import('../db/client.ts');
const assistant=await import('../server/assistant.ts');
const {storeSnapshot}=await import('../server/assistant-snapshot.ts');
const perms=await import('../lib/team-permissions.ts');
const teamStore=await import('../server/team-permissions.ts');

const ENV={ANTHROPIC_API_KEY:'test',RENTIA_AI_PUBLIC:'1'};
const NOW=new Date('2026-12-16T15:00:00Z');
const owner={id:'a',email:'dueno@example.invalid',name:'Ana',role:'owner',clerkUserId:'user_a',organizationId:'org_a',ownerClerkUserId:'user_a',authProvider:'clerk'};
const usage={input_tokens:1000,output_tokens:500,cache_read_input_tokens:4000,cache_creation_input_tokens:0};

async function setup(plan) {
  const {pg,driver}=await createTestDatabase();setDatabase(driver);
  await pg.query(`INSERT INTO accounts (user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES ('a','a@example.invalid','Ana','Casa Norte','2026-08-01','2026-08-01','2026-08-01')`);
  if(plan) await pg.query(`INSERT INTO subscriptions (user_id,plan_id,status,trial_ends_at,current_period_end,created_at,updated_at) VALUES ('a','${plan}','${plan==='free'?'free':'active'}','2026-08-15','2027-12-31','2026-08-01','2026-08-01') ON CONFLICT (user_id) DO UPDATE SET plan_id=excluded.plan_id,status=excluded.status`);
  return pg;
}

test('cost and conversation helpers',()=>{
  // 1.000 de entrada ($4/M) + 500 de salida ($20/M) + 4.000 leídos del caché ($0,20/M) = US$ 0,0148.
  assert.equal(limits.costMicros(usage),14_800);
  assert.equal(limits.monthlyBudgetMicros(undefined),80_000_000);
  assert.equal(limits.monthlyBudgetMicros('120'),120_000_000);
  assert.equal(limits.monthlyBudgetMicros('-3'),80_000_000);
  assert.deepEqual(limits.cleanHistory([{role:'assistant',text:'hola'},{role:'user',text:' ¿cuánto gané? '},{role:'assistant',text:'Ganaste $ 10'},{role:'user',text:'colgada'},{role:'system',text:'x'}]),[{role:'user',text:'¿cuánto gané?'},{role:'assistant',text:'Ganaste $ 10'}]);
  assert.deepEqual(limits.cleanHistory('nada'),[]);
});

test('questions use the daily quota of the plan, failures do not count and usage is recorded',async()=>{
  const pg=await setup('starter');
  const calls=[];
  const claude=async input=>{calls.push(input);return {text:'Ganaste **$ 10**.',usage,refused:false};};
  const deps={env:ENV,now:NOW,claude,snapshot:async()=>'# Tienda: Casa Norte'};
  const status=await assistant.assistantStatus(owner,ENV,NOW);
  assert.deepEqual(status,{available:true,visible:true,limit:10,remaining:10});

  const first=await assistant.askAssistant(owner,{question:'¿Cuánto gané?',history:[{role:'user',text:'hola'},{role:'assistant',text:'¡Hola!'}],lang:'en'},deps);
  assert.deepEqual(first,{ok:true,answer:'Ganaste **$ 10**.',remaining:9,limit:10});
  assert.equal(calls[0].snapshot,'# Tienda: Casa Norte');
  assert.equal(calls[0].history.length,2);
  assert.match(calls[0].languageNote,/English/);
  const row=(await pg.query("SELECT questions,cost_micros,cache_read_tokens FROM ai_usage WHERE user_id='a' AND day='2026-12-16'")).rows[0];
  assert.deepEqual({...row,cost_micros:Number(row.cost_micros),cache_read_tokens:Number(row.cache_read_tokens)},{questions:1,cost_micros:14_800,cache_read_tokens:4000});

  // Si Claude falla, la pregunta se devuelve al cupo.
  const failed=await assistant.askAssistant(owner,{question:'otra'},{...deps,claude:async()=>{throw new Error('caído');}});
  assert.deepEqual(failed,{ok:false,error:'failed'});
  assert.equal((await pg.query("SELECT questions FROM ai_usage WHERE user_id='a'")).rows[0].questions,1);

  for(let index=0;index<9;index++) assert.equal((await assistant.askAssistant(owner,{question:`pregunta ${index}`},deps)).ok,true);
  assert.deepEqual(await assistant.askAssistant(owner,{question:'una más'},deps),{ok:false,error:'daily_limit'});
  // Al día siguiente vuelve el cupo.
  assert.equal((await assistant.askAssistant(owner,{question:'mañana'},{...deps,now:new Date('2026-12-17T15:00:00Z')})).ok,true);
});

test('the free plan has 3 questions a day and bad questions are rejected before using the quota',async()=>{
  const pg=await setup('free');
  const deps={env:ENV,now:NOW,claude:async()=>({text:'ok',usage,refused:false}),snapshot:async()=>'x'};
  assert.deepEqual(await assistant.askAssistant(owner,{question:'   '},deps),{ok:false,error:'invalid_question'});
  assert.deepEqual(await assistant.askAssistant(owner,{question:'x'.repeat(501)},deps),{ok:false,error:'question_too_long'});
  for(let index=0;index<3;index++) assert.equal((await assistant.askAssistant(owner,{question:'hola'},deps)).ok,true);
  assert.deepEqual(await assistant.askAssistant(owner,{question:'hola'},deps),{ok:false,error:'daily_limit'});
  assert.equal((await pg.query("SELECT questions FROM ai_usage WHERE user_id='a'")).rows[0].questions,3);
});

test('the monthly budget pauses Renti for every store',async()=>{
  const pg=await setup('pro');
  await pg.query(`INSERT INTO ai_usage (user_id,day,questions,cost_micros,updated_at) VALUES ('otra','2026-12-02',40,80000000,'2026-12-02')`);
  let asked=false;
  const deps={env:ENV,now:NOW,claude:async()=>{asked=true;return {text:'ok',usage,refused:false};},snapshot:async()=>'x'};
  assert.deepEqual(await assistant.askAssistant(owner,{question:'hola'},deps),{ok:false,error:'paused'});
  assert.equal(asked,false);
  // Con un tope más alto, sigue.
  assert.equal((await assistant.askAssistant(owner,{question:'hola'},{...deps,env:{...ENV,RENTIA_AI_MONTHLY_BUDGET_USD:'100'}})).ok,true);
  // El gasto del mes anterior no cuenta.
  assert.equal(await assistant.monthSpendMicros('2026-11'),0);
});

test('without the key, or before opening it to everyone, Renti does not answer',async()=>{
  await setup('pro');
  const deps={now:NOW,claude:async()=>({text:'ok',usage,refused:false}),snapshot:async()=>'x'};
  assert.deepEqual(await assistant.askAssistant(owner,{question:'hola'},{...deps,env:{}}),{ok:false,error:'not_available'});
  assert.deepEqual(await assistant.askAssistant(owner,{question:'hola'},{...deps,env:{ANTHROPIC_API_KEY:'test'}}),{ok:false,error:'not_available'});
  assert.deepEqual(await assistant.assistantStatus(owner,{},NOW),{available:false,visible:false,limit:50,remaining:0});
});

test('a team member who cannot see every area does not get Renti',async()=>{
  await setup('pro');
  const member={...owner,role:'member',clerkUserId:'user_m',email:'m@example.invalid'};
  const marketing=perms.PROFILES.find(profile=>profile.id==='marketing').permissions;
  await teamStore.savePermissions('a','user_m',marketing,'user_a');
  teamStore.forgetPermissionsCache?.();
  const deps={env:ENV,now:NOW,claude:async()=>({text:'ok',usage,refused:false}),snapshot:async()=>'x'};
  assert.deepEqual(await assistant.askAssistant(member,{question:'hola'},deps),{ok:false,error:'forbidden'});
  assert.equal((await assistant.assistantStatus(member,ENV,NOW)).visible,false);
});

test('the store snapshot is built from the panel numbers, even for an empty store',async()=>{
  await setup('pro');
  const text=await storeSnapshot('a',NOW);
  assert.match(text,/# Tienda: Casa Norte/);
  assert.match(text,/## Este mes hasta hoy \(2026-12-01 a 2026-12-16\)/);
  assert.match(text,/## Mes anterior completo \(2026-11-01 a 2026-11-30\)/);
  assert.match(text,/## Punto de equilibrio del mes/);
  assert.match(text,/Todavía no hay ventas de productos/);
});
