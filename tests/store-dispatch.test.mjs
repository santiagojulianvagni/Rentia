import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createTestDatabase} from './helpers/postgres.mjs';

// Despachos de Tiendanube y Shopify: plazo en días hábiles, lo que hay que revisar, avisos y botones.
const ts=(await import('typescript')).default;
registerHooks({resolve(specifier,context,next){
  try{return next(specifier,context);}catch(error){if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);throw error;}
},load(url,context,next){
  if(!url.startsWith('file:')||!url.endsWith('.ts'))return next(url,context);
  return {format:'module',shortCircuit:true,source:ts.transpileModule(readFileSync(fileURLToPath(url),'utf8'),{fileName:fileURLToPath(url),compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText};
}});
const {addBusinessDays,holidays,isBusinessDay}=await import('../lib/business-days.ts');
const lib=await import('../lib/store-dispatch.ts');
const {buildAlerts,defaultAlertSettings}=await import('../lib/alerts.ts');
const {setDatabase}=await import('../db/client.ts');
const db=await import('../db/dispatch.ts');
const {upsertOrders}=await import('../db/database.ts');
const {dispatchView}=await import('../server/dispatch-view.ts');
const {dispatchNotices,dailyDispatchNotices,toDispatchRows}=await import('../lib/dispatch-notices.ts');

test('business days skip weekends and national holidays',()=>{
  assert.equal(addBusinessDays('2026-12-24',1),'2026-12-28','Navidad es viernes: sigue el lunes');
  assert.equal(addBusinessDays('2026-12-29',2),'2026-12-31');
  assert.equal(addBusinessDays('2026-12-30',2),'2027-01-04','1 de enero y fin de semana');
  assert.equal(addBusinessDays('2026-12-26',0),'2026-12-28','el mismo día, si es hábil');
  assert.equal(addBusinessDays('2026-12-29',0),'2026-12-29');
  const year=holidays(2026);
  for(const day of ['2026-02-16','2026-02-17','2026-04-03','2026-06-15','2026-08-17','2026-10-12','2026-11-23'])assert.ok(year.has(day),day);
  assert.equal(isBusinessDay('2026-11-20'),true,'el feriado del 20 pasa al lunes 23');
});

const now=new Date('2026-12-29T15:00:00Z');
const row=(id,extra={})=>({provider:'tiendanube',external_order_id:id,order_number:id,status:'open',shipping_status:'unpacked',shipping_method:null,source_created_at:'2026-12-28T15:00:00Z',paid_at:null,shipped_at:null,item_name:'Crema',items:1,...extra});
const stats=(extra={})=>[{provider:'tiendanube',settled:20,sent:19,arrivable:10,arrived:9,...extra}];

test('store sales: what is left to send, what to review and when nothing can be known',()=>{
  const view=lib.storeDispatch([
    row('1'),row('2',{paid_at:'2026-12-23T15:00:00Z'}),row('3',{status:'closed',source_created_at:'2026-10-01T15:00:00Z'}),row('4',{source_created_at:'2026-10-20T15:00:00Z'}),
    row('5',{shipping_status:'shipped',source_created_at:'2026-12-10T15:00:00Z'}),row('6',{shipping_status:'shipped',source_created_at:'2026-12-10T15:00:00Z',shipped_at:'2026-12-24T15:00:00Z'}),
    row('7',{provider:'mercadolibre',shipping_status:'shipped',source_created_at:'2026-12-01T15:00:00Z',shipped_at:'2026-12-02T15:00:00Z'}),
  ],stats(),{days:2,now});
  assert.deepEqual(view.pending.map(item=>[item.orderId,item.shipBy,item.dayOnly]),[['1','2026-12-30T23:59:59-03:00',true],['2','2026-12-28T23:59:59-03:00',true]]);
  assert.deepEqual(view.review.map(item=>[item.orderId,item.reason,item.days,item.sincePaid]),[['4','unsent',70,true],['3','unsent',89,true],['5','stuck',19,true],['7','stuck',27,false]]);
  // Si nunca marca sus envíos, no se le inventan atrasos; si el correo casi no avisa entregas, no hay trabados.
  const silent=lib.storeDispatch([row('1'),row('5',{shipping_status:'shipped',source_created_at:'2026-12-01T15:00:00Z'})],stats({sent:0,arrived:1}),{days:2,now});
  assert.deepEqual([silent.pending.length,silent.review.length,silent.unmarked,silent.noNews],[0,0,['tiendanube'],['tiendanube']]);
  assert.equal(lib.storeNeedsDispatch('on_hold'),false);assert.equal(lib.storeNeedsDispatch('fulfilled'),false);assert.equal(lib.storeNeedsDispatch(null),false);
  assert.equal(lib.saleLink('tiendanube','9','casa.mitiendanube.com'),'https://casa.mitiendanube.com/admin/v2/orders/9');
  assert.equal(lib.saleLink('shopify','9','casa.myshopify.com'),'https://casa.myshopify.com/admin/orders/9');
  assert.equal(lib.saleLink('tiendanube','9',null),null);
});

test('several Mercado Libre sales in one package count as one dispatch',()=>{
  const sale=(id,shipment)=>({external_order_id:id,order_number:id,meli_shipment_id:shipment,meli_ship_by:'2026-12-29T21:00:00Z',meli_ship_sla:null,meli_ship_substatus:null,item_name:'Remera',items:2});
  assert.deepEqual(toDispatchRows([sale('1','9'),sale('2','9'),sale('3',null)]).map(item=>[item.orderId,item.orders,item.items]),[['1',2,4],['3',1,2]]);
});

test('the bell names the channel of each late or due sale',()=>{
  const alerts=buildAlerts({metrics:null,previous:null,adsConnected:true,products:[],missingCosts:0,campaigns:[],settings:defaultAlertSettings,money:String,storeDispatch:[{channel:'tiendanube',name:'Tiendanube',overdue:1,today:2},{channel:'shopify',name:'Shopify',overdue:0,today:0}]});
  assert.deepEqual(alerts.map(alert=>[alert.id,alert.title,alert.section]),[['dispatch-overdue-tiendanube','1 venta de Tiendanube atrasada para despachar','despachos'],['dispatch-today-tiendanube','Hoy vencen 2 despachos de Tiendanube','despachos']]);
});

async function store() {
  const {pg,driver}=await createTestDatabase();setDatabase(driver);
  await pg.query("INSERT INTO accounts (user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES ('s','dueno@tienda.com','Ana','Casa','2026-11-01','2026-11-01','2026-11-01'),('t','otra@tienda.com','Bea','Otra','2026-11-01','2026-11-01','2026-11-01')");
  await pg.query("INSERT INTO integrations (user_id,provider,external_store_id,encrypted_access_token,token_iv,status,connected_at,updated_at) VALUES ('s','tiendanube','77','x','y','connected','2026-11-01','2026-11-01'),('s','shopify','casa.myshopify.com','x','y','connected','2026-11-01','2026-11-01')");
  const order=(provider,id,extra={})=>upsertOrders('s',provider,[{externalId:id,number:id,currency:'ARS',status:'open',paymentStatus:'paid',paymentMethod:null,paymentType:null,paymentInstallments:null,shippingStatus:'unpacked',shippingCost:null,total:1000,subtotal:1000,discount:0,createdAt:'2026-12-28T15:00:00.000Z',updatedAt:null,items:[{externalLineId:'1',productId:null,variantId:null,name:'Crema',sku:null,quantity:2,unitPrice:500,unitCost:0}],...extra}]);
  return {pg,order};
}

test('the screen shows each channel, its links, the saved deadline and the manual marks',async()=>{
  const {pg,order}=await store();
  await db.saveAdminHost('s','77','casa.mitiendanube.com');
  await order('tiendanube','1',{paidAt:'2026-12-29T12:00:00.000Z'});
  await order('tiendanube','2',{paymentStatus:'pending'});await order('tiendanube','3',{status:'cancelled'});
  await order('shopify','4',{shippingStatus:'unfulfilled'});await order('shopify','5',{shippingStatus:'fulfilled'});
  let view=await dispatchView('s',now);
  assert.deepEqual(view.channels,['tiendanube','shopify']);assert.equal(view.connected,false);assert.equal(view.reputation,null);
  assert.deepEqual(view.dispatch.map(item=>[item.channel,item.orderId,item.shipBy.slice(0,10),item.items,item.url]).sort(),[['shopify','4','2026-12-30',2,'https://casa.myshopify.com/admin/orders/4'],['tiendanube','1','2026-12-31',2,'https://casa.mitiendanube.com/admin/v2/orders/1']]);
  assert.deepEqual(view.settings,{days:2,mail:true,tips:[]});
  assert.deepEqual(await db.saveDispatchSettings('s',{days:0}),{days:0,mail:true,tips:[]});
  assert.deepEqual(await db.saveDispatchSettings('s',{mail:false,tips:['stock']}),{days:0,mail:false,tips:['stock']});
  assert.equal(await db.markDispatchDone('t','tiendanube','1',true),false,'otra tienda no puede marcar la venta');
  assert.equal(await db.markDispatchDone('s','tiendanube','1',true),true);
  // La marca sobrevive a la próxima actualización de la venta, y se puede deshacer.
  await order('tiendanube','1');
  view=await dispatchView('s',now);
  assert.deepEqual(view.dispatch.map(item=>[item.orderId,item.shipBy.slice(0,10)]),[['4','2026-12-28']]);
  await db.markDispatchDone('s','tiendanube','1',false);
  assert.equal((await dispatchView('s',now)).dispatch.length,2);
  // El día que pasa a enviada queda anotado una sola vez.
  await order('tiendanube','1',{shippingStatus:'shipped'});
  const first=(await pg.query("SELECT shipped_at,paid_at FROM orders WHERE external_order_id='1'")).rows[0];
  assert.ok(first.shipped_at);assert.equal(first.paid_at,'2026-12-29T12:00:00.000Z');
  await order('tiendanube','1',{shippingStatus:'shipped'});
  assert.equal((await pg.query("SELECT shipped_at FROM orders WHERE external_order_id='1'")).rows[0].shipped_at,first.shipped_at);
  await order('tiendanube','9',{shippingStatus:'shipped'});
  assert.equal((await pg.query("SELECT shipped_at FROM orders WHERE external_order_id='9'")).rows[0].shipped_at,null,'si ya llegó enviada no se inventa el día');
});

test('one morning mail with the stores, never repeated, and none for old history or when turned off',async()=>{
  const {order}=await store(),sent=[];
  const send=async(to,email)=>{sent.push(email);return {sent:true,id:`m${sent.length}`};};
  const morning=new Date('2026-12-29T09:00:00Z');
  await order('tiendanube','old',{createdAt:'2026-12-10T15:00:00.000Z'});
  await dailyDispatchNotices(morning,send);
  assert.equal(sent.length,0,'lo atrasado de hace rato no dispara un mail');
  await order('tiendanube','1',{createdAt:'2026-12-24T12:00:00.000Z'});await order('shopify','2',{shippingStatus:'unfulfilled',createdAt:'2026-12-23T12:00:00.000Z'});
  await dailyDispatchNotices(morning,send);
  assert.equal(sent.length,1);assert.equal(sent[0].subject,'Hoy vence 1 despacho');
  assert.match(sent[0].text,/Tiendanube/);assert.match(sent[0].text,/#1 · Crema: Tenés hasta hoy/);assert.match(sent[0].text,/#2 · Crema: Atrasada: era hasta ayer/);assert.match(sent[0].text,/#old/);
  await dailyDispatchNotices(morning,send);
  assert.equal(sent.length,1);
  await dispatchNotices('s',{now:new Date('2026-12-30T15:00:00Z'),send});
  assert.equal(sent.length,1,'las tiendas solo avisan a la mañana');
  await db.saveDispatchSettings('s',{mail:false});
  await dailyDispatchNotices(new Date('2026-12-30T09:00:00Z'),send);
  assert.equal(sent.length,1);
});
