import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createTestDatabase} from './helpers/postgres.mjs';

// Costo de productos contra la base de prueba: desde cuándo vale, packs, dólares y costos que cambian en la tienda.
const ts=(await import('typescript')).default;
registerHooks({resolve(specifier,context,next){
  if(specifier.endsWith('server/http/route'))return {url:'data:text/javascript,'+encodeURIComponent(`import {createRoute,HttpError} from ${JSON.stringify(new URL('../server/http/handler.ts',import.meta.url).href)};export {HttpError};export {validate} from ${JSON.stringify(new URL("../server/http/handler.ts",import.meta.url).href)};export const route=createRoute({getUser:async()=>globalThis.testUser,canManage:user=>user.manager,configuredOrigin:()=>'https://app.test',log:()=>{}});`),shortCircuit:true};
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
},load(url,context,next){
  if(!url.startsWith('file:')||!url.endsWith('.ts'))return next(url,context);
  return {format:'module',shortCircuit:true,source:ts.transpileModule(readFileSync(fileURLToPath(url),'utf8'),{fileName:fileURLToPath(url),compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText};
}});
const {setDatabase}=await import('../db/client.ts');
const {upsertOrders,upsertProducts,getOrdersPage,getProductCostRows}=await import('../db/database.ts');
const {refreshDollarCosts,usersWithDollarCosts}=await import('../db/product-costs.ts');
const {argentinaDay}=await import('../lib/local-date.ts');
const {costSheet,buildCostImport,guessCostMapping}=await import('../lib/cost-import.ts');
const {xlsxFile}=await import('../lib/xlsx-file.ts');
const api=await import('../app/api/costs/products/route.ts'),linksApi=await import('../app/api/products/stock-links/route.ts');

test('costos: valen desde un día, los packs los siguen y las ventas viejas no cambian',async t=>{
  const ago=days=>new Date(Date.now()-days*86400000).toISOString(),day=days=>argentinaDay(ago(days));
  t.mock.method(globalThis,'fetch',async url=>String(url).endsWith('/dolares')?new Response(JSON.stringify([{casa:'oficial',venta:1500}])):new Response('no',{status:500}));
  const {pg,driver}=await createTestDatabase();setDatabase(driver);
  for(const id of ['s','v'])await pg.query("INSERT INTO accounts (user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES ($1,$1||'@b.com','Ana','Tienda','2026-01-01','2026-01-01','2026-01-01')",[id]);
  const product=(id,name,variants)=>({externalId:id,name,imageUrl:null,published:true,createdAt:null,updatedAt:null,variants:variants.map(([externalId,cost,option])=>({externalId,name:option||null,sku:null,price:9000,cost,stock:5,stockManagement:true}))});
  await upsertProducts('s','tiendanube',[product('10','Crema',[['101',1000]]),product('11','Remera',[['111',0,'Rojo / M'],['112',0,'Rojo / L']])]);
  await upsertProducts('s','mercadolibre',[product('ML1','Crema x4',[['ML1',0]])]);
  await upsertProducts('v','tiendanube',[product('10','Ajena',[['101',5]])]);
  const list=async()=>Object.fromEntries((await getProductCostRows('s')).results.map(row=>[row.external_variant_id,row]));
  let rows=await list();const id=key=>Number(rows[key].variant_id);
  assert.equal(rows['111'].variant_name,'Rojo / M');
  const order=(provider,name,days,productId,variantId)=>upsertOrders('s',provider,[{externalId:name,number:name,currency:'ARS',status:'open',paymentStatus:'paid',paymentMethod:null,paymentType:null,paymentInstallments:null,shippingStatus:null,shippingCost:null,total:1000,subtotal:1000,discount:0,createdAt:ago(days),updatedAt:ago(days),items:[{externalLineId:name+'-1',productId,variantId,name:'x',sku:null,quantity:1,unitPrice:1000,unitCost:0}]}]);
  for(const [name,days] of [['vieja',20],['media',5],['hoy',0]]){await order('tiendanube','c-'+name,days,'10','101');await order('mercadolibre','p-'+name,days,'ML1','ML1');}
  const costs=async()=>Object.fromEntries((await getOrdersPage('s',60)).orders.map(row=>[row.external_order_id,Number(row.items[0].unit_cost)]));

  globalThis.testUser={id:'s',manager:true};
  const call=(target,url)=>async(method,body)=>{const response=await target[method](new Request('https://app.test'+url,{method,headers:{origin:'https://app.test','content-type':'application/json'},...(body?{body:JSON.stringify(body)}:{})}));return {status:response.status,...await response.json()};};
  const api$=call(api,'/api/costs/products'),links=call(linksApi,'/api/products/stock-links');
  // Al decir que el pack lleva 4, toma su costo solo.
  assert.equal((await links('POST',{links:[{meliVariantId:id('ML1'),storeVariantId:id('101'),same:true,units:4}]})).status,200);
  assert.deepEqual(await costs(),{'c-vieja':1000,'c-media':1000,'c-hoy':1000,'p-vieja':4000,'p-media':4000,'p-hoy':4000});
  assert.equal((await api$('GET')).links.length,1);

  assert.equal((await api$('PUT',{updates:[{variantId:id('101'),manualCost:1200}],from:day(-2)})).error,'cost_from_future');
  assert.equal((await api$('PUT',{updates:[{variantId:id('101'),manualCost:-3}]})).status,400);
  assert.equal((await api$('PUT',{updates:[{variantId:id('101'),manualCost:1200}],from:day(7)})).status,200);
  const since={'c-vieja':1000,'c-media':1200,'c-hoy':1200,'p-vieja':4000,'p-media':4800,'p-hoy':4800};
  assert.deepEqual(await costs(),since);
  rows=await list();assert.deepEqual(rows['101'].cost_history.map(item=>[argentinaDay(item.until),Number(item.cost)]),[[day(7),1000]]);
  // Revisarlo sin cambiarlo no toca nada; usarlo siempre borra la historia.
  await api$('PUT',{updates:[{variantId:id('101'),manualCost:1200}]});assert.deepEqual(await costs(),since);
  await api$('PUT',{updates:[{variantId:id('101'),manualCost:1200}],from:null,forget:true});
  assert.deepEqual(await costs(),{'c-vieja':1200,'c-media':1200,'c-hoy':1200,'p-vieja':4800,'p-media':4800,'p-hoy':4800});

  // En dólares: los pesos los pone el servidor y siguen al dólar desde hoy.
  await api$('PUT',{updates:[{variantId:id('101'),manualCost:1,usd:2}],from:null});
  rows=await list();assert.deepEqual([rows['101'].cost_usd,rows['101'].manual_cost,Number(rows['ML1'].effective_cost)],[2,3000,12000]);
  assert.deepEqual(await usersWithDollarCosts(),['s']);
  assert.equal(await refreshDollarCosts('s',1505),0);assert.equal(await refreshDollarCosts('s',1600),1);
  assert.deepEqual(await costs(),{'c-vieja':3000,'c-media':3000,'c-hoy':3200,'p-vieja':12000,'p-media':12000,'p-hoy':12800});
  await api$('PUT',{updates:[{variantId:id('101'),manualCost:3200}]});assert.equal((await list())['101'].cost_usd,2,'«sigue igual» lo deja en dólares');

  // Vuelve al costo de la tienda, y la tienda lo cambia.
  await api$('PUT',{updates:[{variantId:id('101'),manualCost:null}],from:null});
  rows=await list();assert.deepEqual([rows['101'].manual_cost,rows['101'].cost_usd,rows['101'].cost_source,Number(rows['ML1'].effective_cost)],[null,null,'tiendanube',4000]);
  await upsertProducts('s','tiendanube',[product('10','Crema',[['101',1500]])]);
  assert.deepEqual(await costs(),{'c-vieja':1000,'c-media':1000,'c-hoy':1500,'p-vieja':4000,'p-media':4000,'p-hoy':6000});
  await upsertProducts('s','tiendanube',[product('10','Crema',[['101',1500]])]);
  assert.equal(Number((await pg.query('SELECT COUNT(*) AS n FROM product_cost_periods')).rows[0].n),2,'traerlo igual no anota otro cambio');

  assert.equal((await pg.query("SELECT manual_cost FROM product_variants WHERE user_id='v'")).rows[0].manual_cost,null,'otra tienda no cambia');
  setDatabase(null);await pg.close();
});

test('la planilla de costos es un Excel que se puede volver a subir',async()=>{
  const catalog=[{variant_id:11,sku:null,product_name:'Remera',option:'Rojo / M',manual_cost:null,effective_cost:0},{variant_id:12,sku:'CR',product_name:'Crema',manual_cost:4500.5,effective_cost:4500.5}];
  const {headers,rows}=costSheet(catalog);
  assert.deepEqual(headers,['Código Rentia','Producto','Opción','SKU','Costo']);
  const file=xlsxFile('Costos',headers,rows);assert.equal(String.fromCharCode(...file.slice(0,2)),'PK');
  const {default:readXlsx}=await import('read-excel-file/node');
  const data=await readXlsx(Buffer.from(file));
  assert.deepEqual(buildCostImport(data,guessCostMapping(data),catalog).updates,[{variantId:12,cost:4500.5}]);
  assert.deepEqual(costSheet([catalog[1]]).headers,['Código Rentia','Producto','SKU','Costo']);
});
