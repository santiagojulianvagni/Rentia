import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createTestDatabase} from './helpers/postgres.mjs';

// Ajustes, ritmo e historial de Inventario contra la base de prueba.
const ts=(await import('typescript')).default;
registerHooks({resolve(specifier,context,next){
  if(specifier.endsWith('server/http/route'))return {url:'data:text/javascript,'+encodeURIComponent(`import {createRoute,HttpError} from ${JSON.stringify(new URL('../server/http/handler.ts',import.meta.url).href)};export {HttpError};export const route=createRoute({getUser:async()=>globalThis.testUser,canManage:user=>user.manager,configuredOrigin:()=>'https://app.test',log:()=>{}});`),shortCircuit:true};
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
},load(url,context,next){
  if(!url.startsWith('file:')||!url.endsWith('.ts'))return next(url,context);
  return {format:'module',shortCircuit:true,source:ts.transpileModule(readFileSync(fileURLToPath(url),'utf8'),{fileName:fileURLToPath(url),compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText};
}});
const {setDatabase}=await import('../db/client.ts');
const {upsertOrders}=await import('../db/database.ts');
const {saveSuppliers}=await import('../db/stock-orders.ts');
const {usersWithoutStockDay}=await import('../db/inventory-state.ts');
const {dailyStockDays}=await import('../server/stock-days.ts');
const {productAnalytics}=await import('../server/product-analytics.ts');
const {argentinaDay}=await import('../lib/local-date.ts');
const api=await import('../app/api/inventory/route.ts');

test('inventory: settings per store, real pace, one photo per day and the plan in the analytics',async()=>{
  const {pg,driver}=await createTestDatabase();setDatabase(driver);
  for(const id of ['s','v'])await pg.query("INSERT INTO accounts (user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES ($1,$1||'@b.com','Ana','Tienda','2026-01-01','2026-01-01','2026-01-01')",[id]);
  await pg.query("INSERT INTO products (user_id,provider,external_product_id,name,synced_at) VALUES ('s','tiendanube','10','Deos','2026-01-01'),('s','tiendanube','20','Cepillo','2026-01-01')");
  const ids=(await pg.query("INSERT INTO product_variants (user_id,provider,external_product_id,external_variant_id,price,cost,stock,synced_at) VALUES ('s','tiendanube','10','101',1000,300,5,'2026-01-01'),('s','tiendanube','20','201',1000,100,7,'2026-01-01') RETURNING id")).rows.map(item=>Number(item.id));
  const ago=days=>new Date(Date.now()-days*86400000).toISOString();
  const order=(id,days,quantity,values={})=>({externalId:id,number:id,currency:'ARS',status:'open',paymentStatus:'paid',paymentMethod:null,paymentType:null,paymentInstallments:null,shippingStatus:null,shippingCost:null,total:1000*quantity,subtotal:1000*quantity,discount:0,createdAt:ago(days),updatedAt:ago(days),items:[{externalLineId:`${id}-1`,productId:'10',variantId:'101',name:'Deos',sku:null,quantity,unitPrice:1000,unitCost:0}],...values});
  await upsertOrders('s','tiendanube',[order('1',2,3),order('2',40,2),order('3',1,9,{paymentStatus:'pending'}),order('4',200,1),order('5',1,4,{status:'cancelled'})]);
  globalThis.testUser={id:'s',manager:true};
  const call=async(method,body)=>{const response=await api[method](new Request('https://app.test/api/inventory',{method,headers:{origin:'https://app.test','content-type':'application/json'},...(body?{body:JSON.stringify(body)}:{})}));return {status:response.status,...await response.json()};};
  const today=argentinaDay(new Date().toISOString());

  const first=await call('GET');
  assert.equal(first.settings,null);
  assert.deepEqual({...first.pace[ids[0]],last:first.pace[ids[0]].last.slice(0,10)},{units90:5,units365:6,last:ago(2).slice(0,10)});
  assert.equal(first.pace[ids[1]],undefined);
  assert.equal(first.history.length,1);assert.equal(first.history[0].day,today);assert.equal(first.history[0].units,12);assert.equal(first.history[0].deadValue,700);
  assert.equal(first.history[0].value,5*300+700);
  assert.equal((await call('GET')).history.length,1,'una foto por día');
  assert.deepEqual(await usersWithoutStockDay(today,10),[]);

  assert.deepEqual((await call('PUT',{leadDays:45,safetyDays:3,coverDays:90})).settings,{leadDays:45,safetyDays:3,coverDays:90});
  assert.equal((await call('PUT',{leadDays:0,safetyDays:3,coverDays:90})).status,400);
  globalThis.testUser={id:'s',manager:false};assert.equal((await call('PUT',{leadDays:1,safetyDays:3,coverDays:90})).status,403);
  globalThis.testUser={id:'v',manager:true};
  const other=await call('GET');assert.equal(other.settings,null);assert.deepEqual(other.pace,{});

  await saveSuppliers('s',[{variantId:ids[0],supplier:'Norte',boxSize:1,leadDays:12}]);
  const {stockPlan}=await productAnalytics('s',new URL('https://x/?days=30'));
  assert.deepEqual(stockPlan,{settings:{leadDays:45,safetyDays:3,coverDays:90},leads:{[ids[0]]:{days:12,from:'producto'}},boxes:{}});

  // La tarea de la mañana cuenta una sola vez lo que sale del mismo stock.
  await pg.query('DELETE FROM stock_days');
  await pg.query('INSERT INTO stock_links (user_id,meli_variant_id,store_variant_id,same,units,created_at) VALUES ($1,$2,$3,TRUE,1,$4)',['s',ids[1],ids[0],ago(0)]).catch(error=>assert.fail(error.message));
  assert.deepEqual(await dailyStockDays(),{saved:1,failed:0});
  assert.deepEqual((await pg.query("SELECT units,value FROM stock_days WHERE user_id='s'")).rows.map(item=>[Number(item.units),Number(item.value)]),[[5,1500]]);
});
