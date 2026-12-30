import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {createTestDatabase} from './helpers/postgres.mjs';

// Ventas sueltas (WhatsApp, Instagram, en persona): entran como órdenes con el costo real del catálogo, se pueden
// corregir, cobrar de a partes y descuentan el stock hasta que la persona lo baja en su tienda.
registerHooks({resolve(specifier,context,next){
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
}});
const {setDatabase}=await import('../db/client.ts');
const database=await import('../db/database.ts');
const sales=await import('../db/direct-sales.ts');
const channels=await import('../db/own-channels.ts');
const {calculateOrderCosts}=await import('../lib/cost-engine.ts');
const {directSaleProfit,directKindOf,discountAmount,saleAmounts,saleOwed}=await import('../lib/direct-sales.ts');
const account=pg=>pg.query("INSERT INTO accounts (user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES ('s','s@example.invalid','Owner','Store','2026-08-01','2026-08-01','2026-08-01')");
const now=new Date('2026-11-22T18:00:00.000Z');
const variant=(id,extra={})=>({externalId:id,sku:id.toUpperCase(),price:54999,cost:7000,stock:5,stockManagement:true,name:null,...extra});
const product=(stock,id='v1')=>({externalId:'p1',name:'Deos',imageUrl:null,published:true,createdAt:'2026-01-01',updatedAt:'2026-01-01',categories:null,variants:[variant(id,{stock})]});
async function store() {
  const {pg,driver}=await createTestDatabase();setDatabase(driver);await account(pg);
  await database.upsertProducts('s','tiendanube',[{...product(5),variants:[variant('v1'),variant('v2',{stock:null})]}]);
  const ids=(await pg.query('SELECT id,external_variant_id AS key FROM product_variants')).rows,idOf=key=>ids.find(row=>row.key===key).id;
  const stock=async(key='v1')=>(await pg.query('SELECT stock FROM product_variants WHERE external_variant_id=$1',[key])).rows[0].stock;
  return {pg,idOf,stock};
}
const input=(patch={})=>({date:'2026-11-22',provider:'directa_whatsapp',paymentLabel:'Transferencia',commission:0,shipping:0,customer:null,note:null,items:[],amount:null,productCost:null,discount:0,paid:null,stockDone:false,...patch});

test('a direct sale uses catalog costs and stays out of the plan quota; its number never repeats',async()=>{
  const {pg,idOf}=await store();
  const sale=await sales.createDirectSale('s',input({shipping:1500,customer:'Laura',items:[{variantId:idOf('v1'),quantity:2,unitPrice:50000}],discount:10000}),now);
  assert.deepEqual([sale.total,sale.orderNumber,sale.createdAt,sale.pending],[90000,'V-1',now.toISOString(),false]);
  const orders=[];for await(const row of database.iterateAnalyticsOrders('s',30,0,{start:'2026-11-01',end:'2026-11-22'}))orders.push(row);
  assert.deepEqual([orders.length,Number(orders[0].product_cost),Number(orders[0].missing_product_costs),Number(orders[0].total)],[1,14000,0,90000]);
  // Un producto que no es de la tienda: no se guarda nada.
  assert.equal(await sales.createDirectSale('s',input({items:[{variantId:999999,quantity:1,unitPrice:10}]}),now),null);
  const plain=await sales.createDirectSale('s',input({date:'2026-11-20',provider:'directa_local',amount:20000,productCost:8000}),now);
  assert.deepEqual([plain.createdAt,plain.orderNumber],['2026-11-20T15:00:00.000Z','V-2']);
  assert.equal((await database.getOrderQuota('s',now)).used,0);
  assert.equal(await sales.deleteDirectSale('s',plain.id),true);
  assert.equal(await sales.deleteDirectSale('s',plain.id),false);
  assert.equal((await sales.createDirectSale('s',input({amount:100}),now)).orderNumber,'V-3','the number of a deleted sale is not reused');
  await pg.close();
});

test('stock stays discounted after a sync until the person lowers it in the store',async()=>{
  const {pg,idOf,stock}=await store(),sync=value=>database.upsertProducts('s','tiendanube',[{...product(value),variants:[variant('v1',{stock:value}),variant('v2',{stock:null})]}]);
  const sale=await sales.createDirectSale('s',input({items:[{variantId:idOf('v1'),quantity:2,unitPrice:10},{variantId:idOf('v2'),quantity:1,unitPrice:10}]}),now);
  assert.equal(await stock(),3);assert.equal(await stock('v2'),null);
  await sync(5);assert.equal(await stock(),3,'the store still has it, Rentia keeps the sale in mind');
  assert.deepEqual((await sales.pendingStock('s')).map(({store:has,units,leave})=>({has,units,leave})),[{has:5,units:2,leave:3}]);
  // Más unidades de las que hay: queda en cero y, al borrar, vuelve exactamente lo que tiene la tienda.
  const big=await sales.createDirectSale('s',input({items:[{variantId:idOf('v1'),quantity:9,unitPrice:10}]}),now);
  assert.equal(await stock(),0);
  await sales.deleteDirectSale('s',big.id);assert.equal(await stock(),3);
  // La baja en la tienda y lo marca: no se descuenta dos veces.
  await sync(3);assert.equal(await stock(),1);
  await sales.stockDiscounted('s',[idOf('v1')]);
  assert.equal(await stock(),3);assert.deepEqual(await sales.pendingStock('s'),[]);
  // Al corregir una venta ya descontada en la tienda, solo faltan las unidades de más.
  await sales.updateDirectSale('s',sale.id,input({items:[{variantId:idOf('v1'),quantity:3,unitPrice:10}]}),now);
  assert.deepEqual((await sales.pendingStock('s')).map(row=>row.units),[1]);assert.equal(await stock(),2);
  await sales.createDirectSale('s',input({items:[{variantId:idOf('v1'),quantity:1,unitPrice:10}],stockDone:true}),now);
  assert.equal(await stock(),2);
  await pg.close();
});

test('a sale can be corrected: channel, date, products and price, keeping its number and its own cost',async()=>{
  const {pg,idOf}=await store();
  const sale=await sales.createDirectSale('s',input({items:[{variantId:idOf('v1'),quantity:1,unitPrice:100},{variantId:idOf('v2'),quantity:1,unitPrice:50}]}),now);
  const [before]=await sales.directSalesById('s',[sale.id]);
  await database.saveOrderItemCost('s','directa_whatsapp',sale.id,before.items[1].line,33);
  await sales.updateDirectSale('s',sale.id,input({date:'2026-11-10',provider:'directa_feria',customer:'Ana',items:[{variantId:idOf('v2'),quantity:3,unitPrice:40}]}),now);
  const [after]=await sales.directSalesById('s',[sale.id]);
  assert.deepEqual([after.number,after.provider,after.createdAt,after.total,after.customer,after.items.length,after.items[0].line],['V-1','directa_feria','2026-11-10T15:00:00.000Z',120,'Ana',1,before.items[1].line]);
  assert.deepEqual((await pg.query('SELECT provider,external_line_id AS line,unit_cost FROM order_item_cost_overrides')).rows,[{provider:'directa_feria',line:before.items[1].line,unit_cost:33}]);
  assert.equal((await pg.query('SELECT COUNT(*) AS n FROM order_items')).rows[0].n,1);
  assert.equal(await sales.updateDirectSale('s','d-no',input({amount:1}),now),'missing');
  await pg.close();
});

test('a sale that is owed counts only when it is fully paid',async()=>{
  const {pg}=await store(),paidTotal=async()=>(await database.getPaidOrderTotals('s',30,{start:'2026-11-01',end:'2026-11-30'})).revenue;
  const sale=await sales.createDirectSale('s',input({amount:1000,customer:'Mayorista Sur',paid:300}),now);
  assert.equal(sale.pending,true);assert.equal(await paidTotal(),0);
  assert.deepEqual((await sales.owedSales('s')).map(row=>[row.customer,saleOwed(row)]),[['Mayorista Sur',700]]);
  assert.deepEqual(await sales.addSalePayment('s',sale.id,{amount:200,label:'Efectivo',commission:0},now),{paid:500,settled:false});
  assert.deepEqual(await sales.addSalePayment('s',sale.id,{amount:500,label:'Tarjeta',commission:25},now),{paid:1000,settled:true});
  assert.equal(await paidTotal(),1000);assert.deepEqual(await sales.owedSales('s'),[]);
  const [done]=await sales.directSalesById('s',[sale.id]);
  assert.deepEqual([done.pending,done.paid,done.payment,done.commission],[false,null,'Tarjeta',25]);
  assert.equal(await sales.addSalePayment('s',sale.id,{amount:1,label:'Efectivo',commission:0},now),'settled');
  await pg.close();
});

test('sales are found by customer, product, number, channel and date',async()=>{
  const {pg,idOf}=await store(),find=(patch,page)=>sales.findDirectSales('s',{query:'',provider:'',since:null,until:null,owed:false,...patch},page);
  await sales.createDirectSale('s',input({date:'2026-10-01',items:[{variantId:idOf('v1'),quantity:1,unitPrice:10}],customer:'Lucía Gómez'}),now);
  await sales.createDirectSale('s',input({provider:'directa_feria',amount:500,note:'pagó con billete grande',paid:0}),now);
  for(const [patch,total] of [[{query:'lucia'},1],[{query:'deos'},1],[{query:'V-2'},1],[{query:'2'},1],[{query:'v 1'},1],[{query:'BILLETE'},1],[{provider:'directa_feria'},1],[{since:'2026-11-01T03:00:00.000Z'},1],[{until:'2026-11-01T03:00:00.000Z'},1],[{owed:true},1],[{query:'nada'},0],[{},2]])assert.equal((await find(patch)).total,total,JSON.stringify(patch));
  assert.equal((await find({},2)).rows.length,0);
  assert.deepEqual(await sales.saleCustomers('s'),['Lucía Gómez']);
  await pg.close();
});

test('the channel list shows single sales and day totals together, and warns when a day has both',async()=>{
  const {pg}=await store();
  const local=await channels.channelForSale('s','directa_local');
  assert.deepEqual([local.name,local.kind,(await channels.channelForSale('s','directa_local')).id],['Local físico','local',local.id]);
  assert.equal(await channels.channelForSale('s','directa_local_99'),null);
  await sales.createDirectSale('s',input({provider:'directa_local',amount:700}),now);
  await channels.saveChannelDays('s',local.id,[{date:'2026-11-22',orders:4,revenue:5000},{date:'2026-11-21',orders:1,revenue:100}]);
  const [row]=(await channels.channelBook('s')).channels;
  assert.deepEqual([row.sales,row.days,row.first,row.last,row.repeated],[1,2,'2026-11-21','2026-11-22',[{date:'2026-11-22',sales:1,single:700,dayTotal:5000}]]);
  await sales.deleteChannel('s',row);
  assert.equal((await pg.query('SELECT (SELECT COUNT(*) FROM orders)+(SELECT COUNT(*) FROM order_items)+(SELECT COUNT(*) FROM external_revenue)+(SELECT COUNT(*) FROM physical_stores) AS n')).rows[0].n,0);
  await pg.close();
});

test('amounts: discounts, profit with every cost, and the shipping the store entered',()=>{
  assert.deepEqual(saleAmounts({items:[{quantity:2,unitPrice:50}],amount:null,discount:15}),{subtotal:100,discount:15,total:85});
  assert.deepEqual(saleAmounts({items:[],amount:80,discount:500}),{subtotal:80,discount:80,total:0});
  assert.equal(discountAmount(200,15,true),30);assert.equal(discountAmount(200,15,false),15);
  const result=directSaleProfit({total:100000,productCost:14000,shipping:1500,commission:0,taxPercent:3,extras:550});
  assert.deepEqual([result.taxes,result.profit],[3000,80950]);
  assert.equal(directKindOf('directa_feria_4'),'feria');assert.equal(directKindOf('tiendanube'),null);
  const costs=calculateOrderCosts({provider:'directa_whatsapp',total:100000,currency:'ARS',payment_method:'Transferencia',source_shipping_cost:0,manual_commission_cost:0},{shipping_cost_ars:8349,shipping_mode:'average_only',commission_percent:5,tax_percent:0},[]);
  assert.deepEqual([costs.shipping,costs.commissions],[0,0]);
});
