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
  assert.deepEqual(status,{available:true,visible:true,limit:10,remaining:10,canSwitch:true});

  const first=await assistant.askAssistant(owner,{question:'¿Cuánto gané?',history:[{role:'user',text:'hola'},{role:'assistant',text:'¡Hola!'}],lang:'en'},deps);
  assert.deepEqual({...first,chatId:typeof first.chatId},{ok:true,answer:'Ganaste **$ 10**.',remaining:9,limit:10,chatId:'string',title:'¿Cuánto gané?',saved:true});
  assert.equal(calls[0].snapshot,'# Tienda: Casa Norte');
  // La conversación que manda el navegador no se usa: un chat nuevo va sin historia.
  assert.equal(calls[0].history.length,0);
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

test('Renti uses the same brand ROAS as the panel: all counted ads, manual ones included',async()=>{
  const pg=await setup('pro');
  // $ 500.000 vendidos y solo publicidad cargada a mano ($ 310.000 en diciembre, se reparte por día).
  await pg.query("INSERT INTO orders (user_id,provider,external_order_id,status,payment_status,total,source_created_at,synced_at) VALUES ('a','tiendanube','r1','open','paid',500000,'2026-12-10T15:00:00.000Z','2026-12-10T15:00:00.000Z')");
  const spend=await import('../db/ad-spend.ts');
  assert.equal((await spend.saveManualAdSpend('a',{month:'2026-12',channel:'otra',name:'Influencer',currency:'ARS',amount:310000},'owner')).status,'ok');
  const {dashboardPayload}=await import('../server/dashboard-payload.ts');
  const m=(await dashboardPayload('a',new URL('https://rentia.local/api/dashboard?start=2026-12-01&end=2026-12-16'))).metrics;
  assert.ok(m.manualAdSpend>0&&m.totalAdSpend===m.manualAdSpend);
  const roas=m.revenue/m.totalAdSpend;
  const text=await storeSnapshot('a',NOW);
  assert.ok(text.includes(`ROAS actual de la marca: ${roas.toLocaleString('es-AR',{maximumFractionDigits:2,minimumFractionDigits:2})}x`),text.split('\n').find(line=>line.includes('ROAS actual')));
});

const alertsModule=await import('../server/assistant-alerts.ts');
const sampleAlerts={alerts:[
  {area:'publicidad',tone:'bad',title:'Pausá «Prueba · Estáticos»',detail:'ROAS 1,30x, abajo de tu equilibrio de 2,05x. Perdió $ 184.000 esta semana.',action:'Ver campaña',section:'publicidad'},
  {area:'productos',tone:'good',title:'Empujá la Crema niacinamida',detail:'Deja 34,6 % de margen y no tiene campaña propia.',action:'Ver producto',section:'productos'},
]};

test('daily alerts keep only valid items, at most 3',()=>{
  const cleaned=alertsModule.cleanAlerts({alerts:[...sampleAlerts.alerts,{area:'hackeo',tone:'bad',title:'x',detail:'y',action:'z',section:'publicidad'},{area:'ventas',tone:'info',title:'  Cargá   costos ',detail:'Faltan costos',action:'',section:'costos'},{area:'stock',tone:'bad',title:'Reponé',detail:'Quedan 3 días',action:'Ver',section:'otra'},{area:'stock',tone:'bad',title:'Cuarto',detail:'No entra',action:'Ver',section:'inventario'}]});
  assert.equal(cleaned.length,3);
  assert.deepEqual(cleaned[2],{area:'ventas',tone:'info',title:'Cargá costos',detail:'Faltan costos',action:'Ver detalle',section:'costos'});
  assert.deepEqual(alertsModule.cleanAlerts('nada'),[]);
});

const sale=pg=>pg.query("INSERT INTO orders (user_id,provider,external_order_id,status,payment_status,total,source_created_at,synced_at) VALUES ('a','tiendanube','v1','open','paid',1000,'2026-12-10T15:00:00.000Z','2026-12-10T15:00:00.000Z')");
const withSale=async plan=>{const pg=await setup(plan);await sale(pg);return pg;};

test('daily alerts wait for the first sales: a store that is empty or still importing does not spend the day’s alerts',async()=>{
  const pg=await setup('pro');
  let calls=0;
  const deps={env:ENV,now:NOW,snapshot:async()=>'x',claude:async()=>{calls++;return {alerts:alertsModule.cleanAlerts(sampleAlerts),usage};}};
  assert.deepEqual(await alertsModule.dailyAlerts(owner,{lang:'es'},deps),{visible:false});
  await sale(pg);
  await pg.query("INSERT INTO sync_status (user_id,provider,status) VALUES ('a','tiendanube','running')");
  assert.deepEqual(await alertsModule.dailyAlerts(owner,{lang:'es'},deps),{visible:false});
  assert.equal(calls,0);
  assert.equal((await pg.query('SELECT count(*)::int AS n FROM ai_daily_alerts')).rows[0].n,0);
  // Terminó la primera importación: se arman ese mismo día. Las actualizaciones siguientes ya no frenan.
  await pg.query("UPDATE sync_status SET last_completed_at='2026-12-16T14:00:00Z'");
  assert.equal((await alertsModule.dailyAlerts(owner,{lang:'es'},deps)).visible,true);
  assert.equal(calls,1);
});

test('daily alerts are built once a day for paid plans and do not use the question quota',async()=>{
  const pg=await withSale('growth');
  let calls=0;
  const deps={env:ENV,now:NOW,snapshot:async()=>'# Tienda',claude:async()=>{calls++;return {alerts:alertsModule.cleanAlerts(sampleAlerts),usage};}};
  const first=await alertsModule.dailyAlerts(owner,{lang:'es'},deps);
  assert.equal(first.visible,true);assert.equal(first.pending,false);assert.equal(first.alerts.length,2);
  const again=await alertsModule.dailyAlerts(owner,{lang:'es'},deps);
  assert.deepEqual(again,first);
  assert.equal(calls,1);
  // En otro idioma se arma aparte; al día siguiente, de nuevo.
  await alertsModule.dailyAlerts(owner,{lang:'pt'},deps);
  await alertsModule.dailyAlerts(owner,{lang:'es'},{...deps,now:new Date('2026-12-17T12:00:00Z')});
  assert.equal(calls,3);
  const row=(await pg.query("SELECT questions,cost_micros FROM ai_usage WHERE user_id='a' AND day='2026-12-16'")).rows[0];
  assert.equal(row.questions,0);
  assert.equal(Number(row.cost_micros),2*14_800);
});

test('daily alerts: free plan gets none, a second tab waits and a failure retries later',async()=>{
  await setup('free');
  const deps={env:ENV,now:NOW,snapshot:async()=>'x',claude:async()=>({alerts:[],usage})};
  assert.deepEqual(await alertsModule.dailyAlerts(owner,{},deps),{visible:false});

  const pg=await withSale('pro');
  // Otra pestaña lo está armando hace un minuto.
  await pg.query(`INSERT INTO ai_daily_alerts (user_id,day,lang,status,created_at,updated_at) VALUES ('a','2026-12-16','es','pending','2026-12-16T14:59:00Z','2026-12-16T14:59:00Z')`);
  assert.deepEqual(await alertsModule.dailyAlerts(owner,{lang:'es'},{...deps,claude:async()=>{throw new Error('no debería');}}),{visible:true,pending:true});
  // Si falla, no se reintenta enseguida, pero sí a la media hora.
  const failing={...deps,claude:async()=>{throw new Error('caído');}};
  assert.deepEqual(await alertsModule.dailyAlerts(owner,{lang:'en'},failing),{visible:false});
  assert.deepEqual(await alertsModule.dailyAlerts(owner,{lang:'en'},{...deps,claude:async()=>({alerts:alertsModule.cleanAlerts(sampleAlerts),usage})}),{visible:false});
  const later=await alertsModule.dailyAlerts(owner,{lang:'en'},{...deps,now:new Date('2026-12-16T15:40:00Z'),claude:async()=>({alerts:alertsModule.cleanAlerts(sampleAlerts),usage})});
  assert.equal(later.alerts.length,2);
});

test('with Renti turned off in the store nothing is built or sent, and stored alerts are not served',async()=>{
  const pg=await setup('pro');
  await pg.query(`INSERT INTO ai_daily_alerts (user_id,day,lang,status,alerts,created_at,updated_at) VALUES ('a','2026-12-16','es','ready',$1,'2026-12-16T12:00:00Z','2026-12-16T12:00:00Z')`,[JSON.stringify(sampleAlerts.alerts)]);
  await pg.query("UPDATE accounts SET ai_enabled=false WHERE user_id='a'");
  let called=0,built=0;
  const deps={env:ENV,now:NOW,snapshot:async()=>{built++;return 'x';},claude:async()=>{called++;return {text:'ok',alerts:[],usage,refused:false};}};
  assert.deepEqual(await assistant.askAssistant(owner,{question:'hola'},deps),{ok:false,error:'disabled'});
  assert.deepEqual(await assistant.assistantStatus(owner,ENV,NOW),{available:false,visible:true,limit:50,remaining:0,disabled:true,canSwitch:true},'whoever can turn it back on still sees the button');
  assert.deepEqual(await alertsModule.dailyAlerts(owner,{lang:'es'},deps),{visible:false});
  assert.equal(called,0);assert.equal(built,0);
  // No se reservó cupo.
  assert.equal((await pg.query("SELECT count(*)::int AS n FROM ai_usage WHERE user_id='a'")).rows[0].n,0);
});

test('only the owner or an admin can turn Renti off; turning it off deletes stored alerts',async()=>{
  const pg=await setup('pro');
  await pg.query(`INSERT INTO ai_daily_alerts (user_id,day,lang,status,alerts,created_at,updated_at) VALUES ('a','2026-12-16','es','ready','[]','2026-12-16T12:00:00Z','2026-12-16T12:00:00Z'),('a','2026-12-15','en','ready','[]','2026-12-15T12:00:00Z','2026-12-15T12:00:00Z'),('otra','2026-12-16','es','ready','[]','2026-12-16T12:00:00Z','2026-12-16T12:00:00Z')`);
  assert.deepEqual(await assistant.assistantSwitch(owner,ENV),{offered:true,enabled:true,canManage:true});
  const member={...owner,role:'member',clerkUserId:'user_m',email:'m@example.invalid'};
  assert.deepEqual(await assistant.setAssistantEnabled(member,false),{ok:false,error:'forbidden'});
  assert.equal((await assistant.assistantSwitch(member,ENV)).canManage,false);
  assert.equal(await assistant.assistantEnabled('a'),true);
  const admin={...owner,role:'admin',clerkUserId:'user_x',email:'admin@example.invalid'};
  assert.deepEqual(await assistant.setAssistantEnabled(admin,false),{ok:true,enabled:false});
  const account=(await pg.query("SELECT ai_enabled,ai_updated_by,ai_updated_at FROM accounts WHERE user_id='a'")).rows[0];
  assert.equal(account.ai_enabled,false);assert.equal(account.ai_updated_by,'admin@example.invalid');assert.ok(account.ai_updated_at);
  assert.deepEqual((await pg.query("SELECT user_id FROM ai_daily_alerts ORDER BY user_id")).rows,[{user_id:'otra'}]);
  // Se vuelve a prender y Renti responde otra vez.
  assert.deepEqual(await assistant.setAssistantEnabled(owner,true),{ok:true,enabled:true});
  assert.equal((await assistant.askAssistant(owner,{question:'hola'},{env:ENV,now:NOW,snapshot:async()=>'x',claude:async()=>({text:'ok',usage,refused:false})})).ok,true);
  // Una tienda sin cuenta queda apagada.
  assert.equal(await assistant.assistantEnabled('nadie'),false);
});

test('alerts that finish after Renti was turned off are not stored nor served',async()=>{
  const pg=await withSale('pro');
  // Se apaga mientras Claude arma los avisos: no se guardan y no se muestran.
  const deps={env:ENV,now:NOW,snapshot:async()=>'x',claude:async()=>{await assistant.setAssistantEnabled(owner,false);return {alerts:alertsModule.cleanAlerts(sampleAlerts),usage};}};
  assert.deepEqual(await alertsModule.dailyAlerts(owner,{lang:'es'},deps),{visible:false});
  assert.equal((await pg.query("SELECT count(*)::int AS n FROM ai_daily_alerts WHERE user_id='a'")).rows[0].n,0);
  // Al prenderlo de nuevo el mismo día se arman de cero.
  await assistant.setAssistantEnabled(owner,true);
  const fresh=await alertsModule.dailyAlerts(owner,{lang:'es'},{...deps,claude:async()=>({alerts:alertsModule.cleanAlerts(sampleAlerts),usage})});
  assert.equal(fresh.visible,true);assert.equal(fresh.alerts.length,2);
});

test('Renti writes in the language of the panel: answers, fixed replies and alerts',async()=>{
  await setup('starter');
  const calls=[],deps={env:ENV,now:NOW,snapshot:async()=>'x',claude:async input=>{calls.push(input);return {text:'',usage,refused:true};}};
  assert.match((await assistant.askAssistant(owner,{question:'hola',lang:'en'},deps)).answer,/^I can't answer that one/);
  assert.match((await assistant.askAssistant(owner,{question:'hola',lang:'pt'},deps)).answer,/^Essa eu não consigo/);
  assert.match((await assistant.askAssistant(owner,{question:'hola'},deps)).answer,/^Esa no te la puedo/);
  assert.match(calls[0].languageNote,/everything in English/);
  assert.match(calls[1].languageNote,/português do Brasil/);
  // Las instrucciones generales no fijan un idioma: es igual para los tres y no contradice al del final.
  assert.equal(calls[0].system,calls[2].system);
  assert.doesNotMatch(calls[0].system,/rioplatense/);
  const bare={alerts:[{...sampleAlerts.alerts[0],action:''}]};
  assert.equal(alertsModule.cleanAlerts(bare,'en').at(0).action,'See details');
  assert.equal(alertsModule.cleanAlerts(bare).at(0).action,'Ver detalle');
});

test('Renti asks for the alerts again when the panel language changes and sends suggested questions translated',async()=>{
  const {readFile}=await import('node:fs/promises');
  const alerts=await readFile(new URL('../components/panel/renti-alerts.tsx',import.meta.url),'utf8');
  assert.match(alerts,/alerts\?lang=\$\{language\}/);
  assert.match(alerts,/\},\[language\]\);/);
  const chat=await readFile(new URL('../components/panel/ask-rentia.tsx',import.meta.url),'utf8');
  assert.match(chat,/askSuggested\(question,topic\.id\)/);
  assert.match(chat,/askSuggested\(text\)/);
});
