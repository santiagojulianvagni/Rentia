import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createTestDatabase} from './helpers/postgres.mjs';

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
const {redactCustomerOrders,redactStoreCustomerData}=await import('../db/database.ts');
const {customerBook}=await import('../lib/customer-book.ts'),{xlsxBook}=await import('../lib/xlsx-file.ts');
const {lifetimeView}=await import('../server/lifetime-view.ts');
const {peopleView,customersView}=await import('../server/customers-view.ts');
const contact=await import('../app/api/insights/customers/contact/route.ts'),contacted=await import('../app/api/insights/customers/contacted/route.ts'),settings=await import('../app/api/insights/customers/settings/route.ts');

// Clientes contra la base de prueba: el perfil, la lista de personas, la marca de "ya le escribí" y su borrado.
test('customers: the list never carries who they are, and the mark belongs to one store',async()=>{
  const {pg,driver}=await createTestDatabase();setDatabase(driver);
  const ago=days=>new Date(Date.now()-days*86400000).toISOString();
  for(const id of ['s','v'])await pg.query("INSERT INTO accounts (user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES ($1,$1||'@b.com','Ana','Tienda','2026-01-01','2026-01-01','2026-01-01')",[id]);
  await pg.query("INSERT INTO products (user_id,provider,external_product_id,name,image_url,synced_at) VALUES ('s','tiendanube','10','Crema','https://x.mitiendanube.com/a.png','2026-01-01')");
  await pg.query("INSERT INTO product_variants (user_id,provider,external_product_id,external_variant_id,price,cost,stock,synced_at) VALUES ('s','tiendanube','10','101',1000,300,0,'2026-01-01')");
  const order=async(user,id,key,days,provider='tiendanube')=>{
    await pg.query("INSERT INTO orders (user_id,provider,external_order_id,order_number,status,payment_status,total,subtotal,discount,source_created_at,synced_at,customer_key,ship_province,ship_city,storefront) VALUES ($1,$2,$3,$3,'open','paid',1000,1000,0,$4,$4,$5,'Santa Fe','Roldan','mobile')",[user,provider,id,ago(days),key]);
    await pg.query("INSERT INTO order_items (user_id,provider,external_order_id,external_line_id,external_product_id,external_variant_id,name,quantity,unit_price,unit_cost) VALUES ($1,$2,$3,'1','10','101','Crema vieja',1,1000,300)",[user,provider,id]);
  };
  await order('s','1','clave-a',100);await order('s','2','clave-a',60);await order('s','3','clave-b',50);await order('v','9','clave-z',60);

  const view=await peopleView('s',{canContact:true});
  assert.equal(view.count,2);
  assert.deepEqual(view.write.now.map(person=>[person.number,person.orders,person.product,person.outOfStock]),[['2',2,'Crema',true],['3',1,'Crema',true]]);
  // El Excel: todas las personas, sin el código ni datos de contacto, y el total de columnas parejo.
  const full=await peopleView('s',{canContact:true,all:true}),sheets=customerBook(full.all,full.products,[{id:'santa-fe',name:'Santa Fe',orders:3,revenue:3000,share:1,profitPerOrder:700}],text=>text);
  assert.deepEqual(sheets.map(sheet=>sheet.rows.length),[2,1,1]);
  assert.ok(sheets.every(sheet=>sheet.rows.every(row=>row.length===sheet.headers.length)));
  assert.ok(xlsxBook(sheets).length>1000&&!JSON.stringify(sheets).includes('clave-'));
  assert.ok(!JSON.stringify(view).includes('clave-'),'el código del comprador no sale del servidor');
  const profile=await customersView('s',365);
  assert.deepEqual([profile.customers.newCount,profile.customers.returningCount],[2,1]);
  assert.equal(profile.geo.cities[0].name,'Roldán');
  assert.equal(profile.devices[0].name,'Desde el celular');
  assert.ok(profile.customers.first.profit>0&&profile.customers.first.profit<=1400);

  // Cuánto vale un cliente: las mismas ventas contra la publicidad cargada, con cada mes por separado.
  const month=ago(60).slice(0,7);
  await pg.query("INSERT INTO manual_ad_spend (user_id,month,channel,currency,amount,created_at,updated_at) VALUES ('s',$1,'meta','ARS',600,'2026-01-01','2026-01-01')",[month]);
  const life=await lifetimeView('s');
  assert.equal(life.total.customers,2);assert.equal(Math.round(life.total.spend),600);assert.equal(Math.round(life.total.cost),300);
  assert.equal(life.repeat.customers,1);assert.ok(life.total.worth>0&&life.total.worth<=1050);
  assert.equal(Math.round(life.months.find(row=>row.month===month)?.spend||0),600);
  assert.deepEqual([life.ads.connected,life.ads.missingDays],[true,0]);
  assert.ok(!JSON.stringify(life).includes('clave-'));

  globalThis.testUser={id:'s',name:'Ana',manager:true};
  const call=async(target,body)=>{const response=await target.POST(new Request('https://app.test/api/x',{method:'POST',headers:{origin:'https://app.test','content-type':'application/json'},body:JSON.stringify(body)}));return {status:response.status,...await response.json()};};
  assert.equal((await call(contacted,{provider:'tiendanube',orderId:'2',via:'whatsapp'})).ok,true);
  assert.equal((await call(contacted,{provider:'tiendanube',orderId:'9',via:'whatsapp'})).status,404);
  assert.equal((await call(contact,{orderIds:['9']})).status,404);
  assert.equal((await call(contact,{orderIds:Array(11).fill('2')})).status,400);
  // Tiendanube no está conectada en la prueba: no hay contactos que devolver.
  assert.deepEqual((await call(contact,{orderIds:['2']})).contacts,[]);
  const after=await peopleView('s',{canContact:true});
  assert.deepEqual([after.write.nowCount,after.writtenCount,after.written[0].mark.by],[1,1,'Ana']);
  assert.equal((await call(settings,{message:'Hola {nombre}'})).message,'Hola {nombre}');
  assert.equal((await peopleView('s',{canContact:true})).message,'Hola {nombre}');
  assert.match((await call(settings,{message:' '})).message,/^¡Hola \{nombre\}!/);
  await call(contacted,{provider:'tiendanube',orderId:'2',via:null});
  assert.equal((await peopleView('s',{canContact:true})).writtenCount,0);
  globalThis.testUser={id:'s',manager:false};
  assert.equal((await call(contact,{orderIds:['2']})).status,403);

  // Si el comprador o la tienda piden borrar los datos, también se borra la marca.
  globalThis.testUser={id:'s',name:'Ana',manager:true};
  for(const orderId of ['2','3'])await call(contacted,{provider:'tiendanube',orderId,via:'otro'});
  const marks=async()=>(await pg.query('SELECT COUNT(*)::int AS n FROM customer_contacts')).rows[0].n;
  assert.equal(await marks(),2);
  await redactCustomerOrders('s','tiendanube',['clave-a'],[]);assert.equal(await marks(),1);
  await redactStoreCustomerData('s','tiendanube','1');assert.equal(await marks(),0);
});
