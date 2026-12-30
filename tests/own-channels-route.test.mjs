import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createTestDatabase} from './helpers/postgres.mjs';

// Otros canales contra la base de prueba: cargar, corregir y cobrar ventas, y los porcentajes de cada momento.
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
const {upsertProducts}=await import('../db/database.ts');
const {argentinaDay}=await import('../lib/local-date.ts');
const {allowsRequest,areaForSection}=await import('../lib/team-permissions.ts');
const {veilProfit}=await import('../lib/profit-veil.ts');
const routes=Object.fromEntries(await Promise.all(['channels','days','direct','direct/payment','stock','import'].map(async path=>[path,await import(`../app/api/sales/${path}/route.ts`)])));
const call=async(method,path,body,query='')=>{const response=await routes[path][method](new Request(`https://www.rentiaapp.com/api/sales/${path}${query}`,method==='GET'?{}:{method,headers:{'content-type':'application/json',origin:'https://www.rentiaapp.com'},body:JSON.stringify(body)}));return {status:response.status,...await response.json()};};

test('own channels: a sale with every cost, its correction, its payment and its search',async()=>{
  const {pg,driver}=await createTestDatabase();setDatabase(driver);
  await pg.query("INSERT INTO accounts (user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES ('s','s@b.com','Ana','Tienda','2026-01-01','2026-01-01','2026-01-01')");
  await pg.query("INSERT INTO store_settings (user_id,primary_channel,tax_percent,updated_at) VALUES ('s','tiendanube',10,'2026-01-01')");
  const now=new Date().toISOString(),today=argentinaDay(now);
  await upsertProducts('s','tiendanube',[{externalId:'p',name:'Crema',imageUrl:null,published:true,createdAt:now,updatedAt:now,categories:null,variants:[{externalId:'v',sku:'C',price:1000,cost:300,stock:9,stockManagement:true,name:'Grande'}]}]);
  const variantId=(await pg.query('SELECT id FROM product_variants')).rows[0].id;
  const sale={date:today,channel:'directa_whatsapp',payment:'efectivo',items:[{variantId,quantity:2,unitPrice:1000}],commission:0,shipping:100,discount:200,customer:'Laura'};
  const created=await call('POST','direct',sale);
  assert.deepEqual([created.status,created.sale.orderNumber,created.sale.total],[200,'V-1',1800]);
  let book=await call('GET','channels');
  assert.deepEqual([book.channels.length,book.channels[0].name,book.stock[0].leave,book.customers],[1,'WhatsApp',7,['Laura']]);
  let list=await call('GET','direct',null,'?q=laura');
  // 1.800 − 600 de productos − 100 de envío − 180 de impuestos.
  assert.deepEqual([list.total,list.sales[0].profit,list.sales[0].items[0].variant],[1,920,'Grande']);
  // Quien no ve la ganancia puede cargar ventas, pero no recibe ni un costo.
  const seller={ventas:'edit',publicidad:'none',productos:'none',finanzas:'none',facturacion:'none',configuracion:'none',equipo:'none'};
  assert.equal(areaForSection('facturacion'),'ventas');
  assert.equal(allowsRequest(seller,'/api/sales/direct','POST'),true);assert.equal(allowsRequest(seller,'/api/sales/channels','POST'),false);assert.equal(allowsRequest(seller,'/api/sales/channels','GET'),true);
  const covered=veilProfit('/api/sales/direct',list).sales[0];
  assert.deepEqual([covered.profit,covered.productCost,covered.taxes,covered.extraCosts,covered.shipping,covered.commission,covered.total],[null,null,null,null,null,null,1800]);
  const hidden=veilProfit('/api/sales/channels',book);
  assert.deepEqual([hidden.costs.taxPercent,hidden.costs.feePercent,hidden.channels[0].costPercent,hidden.owed],[null,null,null,[]]);
  // Al corregirla sin mandar los costos, quedan los que tenía.
  const {commission,shipping,...blind}=sale;
  assert.equal((await call('PATCH','direct',{...blind,id:created.sale.id,discount:0,paid:500})).status,200);
  list=await call('GET','direct',null,'?estado=deben');
  assert.deepEqual([list.sales[0].shipping,list.sales[0].owed,list.sales[0].profit],[100,1500,null]);
  assert.deepEqual(await call('POST','direct/payment',{id:created.sale.id,amount:99999,payment:'efectivo'}),{status:200,paid:2000,settled:true});
  assert.equal((await call('POST','direct/payment',{id:created.sale.id,amount:1,payment:'efectivo'})).error,'already_paid');
  assert.equal((await call('POST','stock',{variantIds:[variantId]})).status,200);
  book=await call('GET','channels');assert.deepEqual([book.stock,book.owed],[[],[]]);
  for(const [patch,error] of [[{date:'2099-01-01'},'invalid_date'],[{items:[]},'empty_sale'],[{discount:99999},'empty_sale'],[{items:[{variantId:9999,quantity:1,unitPrice:900}]},'invalid_products'],[{channel:'directa_local_77'},'channel_not_found'],[{channel:'mercadolibre'},'invalid_sale']])assert.equal((await call('POST','direct',{...sale,...patch})).error,error,error);
  assert.equal((await call('DELETE','direct',{id:created.sale.id})).status,200);
  assert.equal((await call('DELETE','direct',{id:created.sale.id})).status,404);
  await pg.close();
});

test('own channels: percentages from a day on, day totals and the amount-only sale',async()=>{
  const {pg,driver}=await createTestDatabase();setDatabase(driver);
  await pg.query("INSERT INTO accounts (user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES ('s','s@b.com','Ana','Tienda','2026-01-01','2026-01-01','2026-01-01')");
  await pg.query("INSERT INTO store_settings (user_id,primary_channel,updated_at) VALUES ('s','tiendanube','2026-01-01')");
  const today=argentinaDay(new Date().toISOString()),{channel}=await call('POST','channels',{name:'Feria',kind:'feria',costPercent:40,feePercent:5});
  assert.equal((await call('POST','channels',{name:'Feria',kind:'local',costPercent:0,feePercent:0})).error,'name_taken');
  assert.equal((await call('PATCH','channels',{id:channel.id,name:'Feria',costPercent:50,feePercent:5,from:'2099-01-01'})).error,'invalid_date');
  const saved=await call('PATCH','channels',{id:channel.id,name:'Feria del sábado',costPercent:50,feePercent:5,from:today});
  assert.deepEqual([saved.channel.name,saved.channel.history],['Feria del sábado',[{costPercent:40,feePercent:5,until:today}]]);
  // Solo el monto: el costo sale del % del canal y la comisión, del medio de pago.
  await call('POST','direct',{date:today,channel:channel.provider,payment:'tarjeta',items:[],amount:1000,commission:null,productCost:null});
  await call('POST','direct',{date:'2026-10-01',channel:channel.provider,payment:'efectivo',items:[],amount:1000});
  const list=await call('GET','direct');
  assert.deepEqual(list.sales.map(sale=>[sale.productCost,sale.commission,sale.profit]),[[500,50,450],[400,0,600]]);
  assert.equal((await call('PUT','days',{channel:channel.provider,days:[{date:today,orders:3,revenue:5000}]})).status,200);
  const month=await call('GET','days',null,`?channel=${channel.provider}&month=${today.slice(0,7)}`);
  assert.deepEqual([month.days.length,month.singles],[1,[{date:today,sales:1,total:1000}]]);
  assert.equal((await call('GET','channels')).channels[0].repeated.length,1);
  assert.equal((await call('POST','import',{id:channel.id,file:'x.csv',days:[{date:today,orders:1,revenue:1,productCost:null}]})).status,200);
  assert.deepEqual(await call('DELETE','import',{id:channel.id}),{status:200,undone:1,kept:0});
  assert.equal((await call('DELETE','channels',{id:channel.id})).status,200);
  assert.deepEqual([(await call('GET','direct')).total,(await call('GET','channels')).channels],[0,[]]);
  await pg.close();
});
