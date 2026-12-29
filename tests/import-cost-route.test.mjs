import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createTestDatabase} from './helpers/postgres.mjs';

// Importaciones contra la base de prueba: guardar, el dólar de cada pago y usar el costo sin cambiar las ventas viejas.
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
const {upsertOrders,getOrdersPage,getProductCostRows,iterateAnalyticsOrders}=await import('../db/database.ts');
const {argentinaDay}=await import('../lib/local-date.ts');
const api=await import('../app/api/imports/route.ts'),applyApi=await import('../app/api/imports/apply/route.ts');

test('imports: each payment keeps its dollar and the new cost does not touch old sales',async t=>{
  const ago=days=>new Date(Date.now()-days*86400000).toISOString(),day=days=>argentinaDay(ago(days));
  // Cotizaciones de prueba: 1.000 hace un mes, 1.500 hoy.
  t.mock.method(globalThis,'fetch',async url=>{const json=body=>new Response(JSON.stringify(body));return String(url).includes('argentinadatos')?json([{casa:'oficial',fecha:day(30),venta:1000},{casa:'oficial',fecha:day(1),venta:1400}]):String(url).endsWith('/dolares')?json([{casa:'oficial',venta:1500}]):new Response('no',{status:500});});
  const {pg,driver}=await createTestDatabase();setDatabase(driver);
  for(const id of ['s','v'])await pg.query("INSERT INTO accounts (user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES ($1,$1||'@b.com','Ana','Tienda','2026-01-01','2026-01-01','2026-01-01')",[id]);
  await pg.query("INSERT INTO products (user_id,provider,external_product_id,name,synced_at) VALUES ('s','tiendanube','10','Lentes','2026-01-01'),('s','mercadolibre','ML1','Lentes x2','2026-01-01'),('s','mercadolibre','ML2','Lentes catálogo','2026-01-01'),('v','tiendanube','10','Ajeno','2026-01-01')");
  const ids=(await pg.query("INSERT INTO product_variants (user_id,provider,external_product_id,external_variant_id,price,cost,stock,sku,synced_at) VALUES ('s','tiendanube','10','101',20000,3000,40,'L1','2026-01-01'),('s','mercadolibre','ML1','ML1',38000,7000,10,NULL,'2026-01-01'),('s','mercadolibre','ML2','ML2',21000,0,10,'L1','2026-01-01'),('v','tiendanube','10','101',1,1,1,NULL,'2026-01-01') RETURNING id")).rows.map(item=>Number(item.id));
  await pg.query('INSERT INTO stock_links (user_id,meli_variant_id,store_variant_id,same,units,created_at) VALUES ($1,$2,$3,TRUE,2,$4)',['s',ids[1],ids[0],ago(0)]);
  const order=(provider,id,days,productId,variantId,sku)=>upsertOrders('s',provider,[{externalId:id,number:id,currency:'ARS',status:'open',paymentStatus:'paid',paymentMethod:null,paymentType:null,paymentInstallments:null,shippingStatus:null,shippingCost:null,total:1000,subtotal:1000,discount:0,createdAt:ago(days),updatedAt:ago(days),items:[{externalLineId:`${id}-1`,productId,variantId,name:'Lentes',sku,quantity:1,unitPrice:1000,unitCost:0}]}]);
  for(const [name,days] of [['vieja',20],['nueva',2]]){await order('tiendanube',`t-${name}`,days,'10','101','L1');await order('mercadolibre',`p-${name}`,days,'ML1','ML1',null);await order('mercadolibre',`c-${name}`,days,'ML2','ML2','L1');}
  const costs=async()=>Object.fromEntries((await getOrdersPage('s',60)).orders.map(row=>[row.external_order_id,Number(row.items[0].unit_cost)]));
  const totals=async()=>{const list={};for await(const row of iterateAnalyticsOrders('s',60))list[row.external_order_id]=Number(row.product_cost);return list;};
  const before={'t-vieja':3000,'p-vieja':7000,'c-vieja':3000,'t-nueva':3000,'p-nueva':7000,'c-nueva':3000};
  assert.deepEqual(await costs(),before);

  globalThis.testUser={id:'s',manager:true};
  const call=(target,url)=>async(method,body)=>{const response=await target[method](new Request(`https://app.test${url}`,{method,headers:{origin:'https://app.test','content-type':'application/json'},...(body?{body:JSON.stringify(body)}:{})}));return {status:response.status,...await response.json()};};
  const imports=call(api,'/api/imports'),apply=call(applyApi,'/api/imports/apply');
  const line=(variantId,units,extra={})=>({variantId,name:'Lentes',units,price:null,lost:0,...extra});
  const pay=(amount,extra={})=>({concept:'saldo',amount,currency:'USD',date:null,paid:false,...extra});
  const body=(extra={})=>({name:'Lentes · diciembre',lines:[line(ids[0],100)],split:'value',planned:false,arrivalDate:day(5),received:true,receivedOn:null,recoversIva:null,payments:[pay(200,{paid:true,paidOn:day(30)}),pay(200)],...extra});

  assert.equal((await imports('POST',body({lines:[line(ids[3],1)]}))).error,'unknown_product','un producto de otra tienda');
  assert.equal((await imports('POST',body({lines:[line(ids[0],1),line(ids[0],2)]}))).error,'repeated_product');
  assert.equal((await imports('POST',body({lines:[line(ids[0],1,{lost:2})]}))).status,400);
  const {import:saved}=await imports('POST',body());
  assert.equal(saved.receivedOn,day(5),'si no dice qué día llegó, el que se esperaba');
  assert.deepEqual(saved.payments.map(item=>[item.paidOn,item.rate]),[[day(30),1000],[null,null]]);
  assert.equal((await imports('GET')).imports[0].payments[0].rate,1000);

  // Costo nuevo desde que llegó: (200 × 1.000 + 200 × 1.500) ÷ 100 = 5.000. El pack x2, el doble.
  const use=(extra={})=>apply('POST',{id:saved.id,variantId:ids[0],mode:'desde',from:day(5),also:[ids[1]],...extra});
  assert.equal((await use({from:day(-3)})).error,'cost_from_future');
  const used=await use();
  assert.equal(used.cost,5000);
  assert.deepEqual({...used.import.applied[ids[0]],at:null},{cost:5000,unit:5000,mode:'desde',from:day(5),at:null});
  const after={...before,'t-nueva':5000,'p-nueva':10000,'c-nueva':5000};
  assert.deepEqual(await costs(),after,'las ventas de antes quedan igual, también la que toma el costo por SKU');
  assert.deepEqual(await totals(),after);
  assert.equal((await getOrdersPage('s',60)).orders.find(row=>row.external_order_id==='t-vieja').items[0].cost_source,'anterior');
  const row=(await getProductCostRows('s')).results.find(item=>Number(item.variant_id)===ids[0]);
  assert.deepEqual([Number(row.effective_cost),Number(row.cost_before),argentinaDay(row.cost_since)],[5000,3000,day(5)]);

  // Repetirlo con otra fecha o promediando parte siempre del costo que había antes de esta importación.
  assert.equal((await use({mode:'promedio',leftUnits:100})).cost,4000);
  assert.deepEqual(await costs(),{...before,'t-nueva':4000,'p-nueva':8000,'c-nueva':4000});
  await use({from:day(1)});
  assert.deepEqual(await costs(),before,'desde ayer: ninguna venta usa el costo nuevo todavía');
  assert.equal(Number((await pg.query('SELECT COUNT(*) AS n FROM product_cost_periods')).rows[0].n),2,'un costo de antes por publicación');

  // Otra compra más nueva no puede empezar antes que la anterior.
  const {import:next}=await imports('POST',body({name:'Enero',payments:[pay(600,{paid:true,paidOn:day(30)})]}));
  const late=await use({id:next.id,from:day(4)});
  assert.deepEqual([late.status,late.error,late.day],[409,'cost_from_too_early',day(1)]);
  assert.equal((await use({id:next.id,from:day(0)})).cost,6000);

  // En todas las ventas: también las de antes.
  assert.equal((await use({mode:'todas',from:null})).cost,5000);
  assert.deepEqual(await costs(),{'t-vieja':5000,'p-vieja':10000,'c-vieja':5000,'t-nueva':5000,'p-nueva':10000,'c-nueva':5000});

  // Cambiar o borrar la importación no toca los costos; otra tienda o quien solo mira no puede.
  const edited=await imports('PATCH',{...body({lines:[line(ids[0],100,{lost:10})]}),id:saved.id});
  assert.equal(edited.import.applied[ids[0]].cost,5000);
  globalThis.testUser={id:'v',manager:true};
  assert.equal((await use()).error,'import_not_found');assert.equal((await imports('GET')).imports.length,0);
  globalThis.testUser={id:'s',manager:false};
  assert.equal((await use()).status,403);
  globalThis.testUser={id:'s',manager:true};
  assert.equal((await imports('DELETE',{id:saved.id})).status,200);
  assert.equal((await costs())['t-nueva'],5000);
  await pg.close();
});
