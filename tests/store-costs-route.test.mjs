import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createTestDatabase} from './helpers/postgres.mjs';

// Envíos, impuestos y gastos contra la base de prueba: ver el resumen, probar un cambio y guardarlo.
const ts=(await import('typescript')).default;
registerHooks({resolve(specifier,context,next){
  if(specifier.endsWith('server/http/route')){const handler=JSON.stringify(new URL('../server/http/handler.ts',import.meta.url).href);return {url:'data:text/javascript,'+encodeURIComponent(`import {createRoute,HttpError} from ${handler};export {HttpError,validate} from ${handler};export const route=createRoute({getUser:async()=>({id:'s',role:'owner'}),canManage:()=>true,publicOrigin:()=>'https://www.rentiaapp.com',logError:entry=>console.error(entry)});`),shortCircuit:true};}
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
const {upsertOrders,getCostRules,getSettings}=await import('../db/database.ts');
const {refreshDollarExpenses,usersWithDollarExpenses}=await import('../db/store-costs.ts');
const {argentinaDay}=await import('../lib/local-date.ts');
const api=await import('../app/api/settings/costs/route.ts');

test('envíos, impuestos y gastos: resumen, vista previa y guardado',async t=>{
  t.mock.method(globalThis,'fetch',async url=>String(url).endsWith('/dolares')?new Response(JSON.stringify([{casa:'oficial',venta:1500}])):new Response('no',{status:500}));
  const {pg,driver}=await createTestDatabase();setDatabase(driver);
  for(const id of ['s','v'])await pg.query("INSERT INTO accounts (user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES ($1,$1||'@b.com','Ana','Tienda','2026-01-01','2026-01-01','2026-01-01')",[id]);
  await pg.query("INSERT INTO store_settings (user_id,primary_channel,updated_at) VALUES ('s','tiendanube','2026-01-01')");
  const ago=days=>new Date(Date.now()-days*86400000).toISOString(),today=argentinaDay(ago(0));
  const sale=(id,days,shippingCost)=>({externalId:id,number:id,total:10000,subtotal:10000,discount:0,currency:'ARS',status:'open',paymentStatus:'paid',paymentMethod:'mercado-pago',paymentType:null,paymentInstallments:null,shippingStatus:null,shippingCost,createdAt:ago(days),updatedAt:null,items:[]});
  await upsertOrders('s','tiendanube',[sale('1',3,800),sale('2',4,1000),sale('3',2,null)]);
  await pg.query("UPDATE orders SET source_commission_cost=CASE external_order_id WHEN '1' THEN 500 WHEN '2' THEN 700 END WHERE user_id='s'");
  const get=async()=>(await api.GET(new Request('https://www.rentiaapp.com/api/settings/costs?days=30'))).json();
  const post=async body=>{const response=await api.POST(new Request('https://www.rentiaapp.com/api/settings/costs',{method:'POST',headers:{'content-type':'application/json',origin:'https://www.rentiaapp.com'},body:JSON.stringify(body)}));return {status:response.status,...await response.json()};};

  let data=await get();
  assert.equal(data.configured,false);
  assert.deepEqual(data.averageShipping,{tiendanube:900});
  assert.deepEqual(data.channels[0].shipping,{real:2,estimated:1,missing:0,total:2700});
  assert.equal(data.channels[0].commissions.total,1800,'la que falta usa el promedio de ese medio (6 %)');
  assert.deepEqual(data.own.tiendanube,{shipping:'auto',amount:0,percent:0,history:[]});

  const channel={kind:'channel',provider:'tiendanube',shipping:'fixed',amount:1500,percent:0,from:today};
  assert.deepEqual(await post({...channel,preview:true}),{status:200,difference:-600,orders:1},'como si hubiera valido los 30 días');
  assert.equal((await get()).own.tiendanube.shipping,'auto','la vista previa no guarda');
  assert.equal((await post(channel)).status,200);
  data=await get();
  assert.equal(data.configured,true);
  assert.deepEqual(data.own.tiendanube,{shipping:'fixed',amount:1500,percent:0,history:[{shipping:'auto',amount:0,percent:0,until:today}]});
  assert.equal(data.channels[0].shipping.total,2700,'las ventas de antes de hoy no cambian');
  assert.equal((await post({...channel,amount:0})).error,'amount_required');
  assert.equal((await post({...channel,from:'2099-01-01'})).error,'future_date');

  const box={kind:'rule',id:null,category:'additional',name:'Caja',match:null,calculation:'per_order',amount:300,usd:null,percentage:0,startsAt:null,endsAt:null,dueDay:null,from:null};
  assert.deepEqual(await post({...box,startsAt:today,preview:true}),{status:200,difference:-900,orders:3});
  assert.equal((await post(box)).status,200);
  data=await get();
  assert.equal(data.channels[0].extras,900);
  const rent={...box,name:'Alquiler',calculation:'fixed_monthly',amount:90000,dueDay:10};
  assert.equal((await post(rent)).status,200);
  const id=(await get()).rules.find(rule=>rule.name==='Alquiler').id;
  assert.equal((await post({...rent,id,amount:120000,from:today})).status,200);
  assert.deepEqual((await getCostRules('s')).results.filter(rule=>rule.name==='Alquiler').map(rule=>[rule.amount,rule.starts_at,Boolean(rule.ends_at)]),[[90000,null,true],[120000,today,false]]);

  assert.ok(Math.abs((await post({...rent,name:'Aplicaciones',amount:0,usd:35,preview:true})).difference+52500)<4000,'35 dólares a $ 1.500 por mes, en los últimos 30 días');
  assert.equal((await post({...rent,id,amount:0,usd:20,from:null})).status,200);
  let saved=(await get()).rules.find(rule=>rule.id===id);
  assert.deepEqual([saved.amount,saved.amount_usd,saved.amount_usd_at,saved.history],[30000,20,today,[]]);
  assert.deepEqual(await usersWithDollarExpenses(),['s']);
  assert.equal(await refreshDollarExpenses('s',1650,today),1);
  assert.equal((await get()).rules.find(rule=>rule.id===id).amount,33000);
  assert.equal((await post({...rent,name:'Otro',usd:5,startsAt:'2099-01-01'})).error,'future_dollars');

  const fee={...box,category:'commission',name:'Mercado Pago',match:'mercado-pago',calculation:'hybrid',amount:0,percentage:4};
  assert.equal((await post(fee)).status,200);
  assert.equal((await post(fee)).error,'duplicate');
  assert.equal((await get()).channels[0].commissions.total,1600);
  assert.equal((await post({...fee,match:null})).error,'invalid_change');
  assert.equal((await post({...fee,name:'x',calculation:'per_order'})).error,'invalid_change');

  assert.deepEqual(await post({kind:'tax',percent:3.5,from:null,preview:true}),{status:200,difference:-1050,orders:3});
  assert.equal((await getSettings('s')).tax_percent,0);
  assert.deepEqual(await post({kind:'tax',percent:3.5,from:null}),{status:200,ok:true,percent:3.5});
  assert.equal((await post({kind:'tax',percent:5,from:today})).percent,5);
  assert.equal((await get()).channels[0].taxes,1050,'las ventas de antes quedan con 3,5 %');

  await pg.query("INSERT INTO cost_rules (user_id,category,name,calculation,amount,percentage,enabled,managed_by,created_at,updated_at) VALUES ('s','additional','Cuota del monotributo','fixed_monthly',50000,0,1,'tax_setup:cuota','x','x'),('v','additional','Ajeno','fixed_monthly',1,0,1,NULL,'x','x')");
  const ids=(await pg.query("SELECT id,name FROM cost_rules WHERE name IN ('Cuota del monotributo','Ajeno')")).rows;
  for(const row of ids)assert.equal((await post({kind:'remove',id:Number(row.id)})).error,'not_found',row.name);
  assert.equal((await post({kind:'remove',id})).status,200);
  assert.equal((await get()).rules.some(rule=>rule.id===id),false);

  assert.equal((await post({kind:'pago_nube',plan:'impulso',days:7})).status,200);
  assert.deepEqual([(await getSettings('s')).pago_nube_payout_days,(await getSettings('s')).pago_nube_plan_override],[7,'impulso']);
  assert.equal((await post({kind:'pago_nube',plan:null,days:3})).error,'invalid_change');
});
