import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {createTestDatabase} from './helpers/postgres.mjs';

registerHooks({resolve(specifier,context,next){
  if(specifier.endsWith('server/http/route'))return {url:'data:text/javascript,'+encodeURIComponent(`import {createRoute,HttpError} from ${JSON.stringify(new URL('../server/http/handler.ts',import.meta.url).href)};export {HttpError};export const route=createRoute({getUser:async()=>globalThis.testUser,canManage:user=>user.manager,configuredOrigin:()=>'https://app.test',log:()=>{}});`),shortCircuit:true};
  if(specifier.endsWith('server/team-permissions'))return {url:'data:text/javascript,export const permissionsFor=async user=>({finanzas:user.finanzas});',shortCircuit:true};
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
}});
const {inventoryPlan,orderNow,DEFAULT_PLAN}=await import('../lib/inventory-plan.ts');
const {incomingUnits,incomingByProduct,fitBudget,orderMessage,orderPayment,toBoxes}=await import('../lib/stock-orders.ts');
const {weeklySchedule}=await import('../lib/cashflow.ts');
const {setDatabase}=await import('../db/client.ts');
const ordersApi=await import('../app/api/products/orders/route.ts');
const suppliersApi=await import('../app/api/products/suppliers/route.ts');

const line=(variantId,units,unitCost=1000,dailyUnits=1,name=`P${variantId}`)=>({variantId,name,units,unitCost,dailyUnits});
const order=(lines,extra={})=>({id:1,supplier:null,lines,orderedAt:'2026-12-01',expectedAt:null,receivedAt:null,paymentId:null,...extra});

test('what is on the way counts for when and how much to order, not for the stock of today',()=>{
  // 2 por día, 40 en stock: con 37 días de llegada + colchón hay que pedir ya.
  const alone=inventoryPlan({stock:40,unitsSold:60,unitCost:100});
  assert.equal(orderNow(alone),true);assert.equal(alone.orderQty,2*97-40);
  const some=inventoryPlan({stock:40,unitsSold:60,unitCost:100,incoming:20});
  assert.equal(orderNow(some),true);assert.equal(some.orderQty,2*97-60);assert.equal(some.stock,40);assert.equal(some.days,20);assert.equal(some.value,4000);
  const enough=inventoryPlan({stock:0,unitsSold:60,unitCost:100,incoming:200});
  assert.equal(enough.status,'sin_stock');assert.equal(orderNow(enough),false,'sin stock, pero ya viene suficiente');
  assert.equal(orderNow(inventoryPlan({stock:0,unitsSold:60,unitCost:100})),true);
  assert.equal(orderNow(inventoryPlan({stock:0,unitsSold:60,unitCost:100},{leadDays:0,safetyDays:0,coverDays:30})),true);
  assert.equal(inventoryPlan({stock:40,unitsSold:60,unitCost:100,boxSize:12}).orderQty,156,'154 → 13 cajas de 12');
  assert.equal(inventoryPlan({stock:40,unitsSold:0,unitCost:100,boxSize:12}).orderQty,0);
  const rows=[{stock:40,units_sold:60,effective_cost:1},{stock:40,units_sold:60,effective_cost:1,incoming:200}];
  assert.deepEqual(rows.map(row=>orderNow(inventoryPlan({stock:row.stock,unitsSold:row.units_sold,unitCost:1,incoming:row.incoming}))),[true,false]);
});

test('on the way: pending orders and imports, through packs, without stale imports',()=>{
  const orders=[order([line(1,10),line(2,5)]),order([line(1,7)],{receivedAt:'2026-12-20'})];
  const item=(variantId,units,arrivalDate,extra={})=>({lines:[{variantId,units}],arrivalDate,received:false,payments:[],...extra});
  const imports=[item(1,100,'2027-01-10'),item(3,50,'2026-12-10'),item(4,50,'2026-10-01'),item(5,50,null),item(6,50,null,{payments:[{paid:true}]}),item(7,50,'2027-01-10',{received:true}),item(null,50,'2027-01-10'),item(8,50,'2027-01-10',{planned:true})];
  const incoming=incomingUnits(orders,imports,'2026-12-26');
  assert.deepEqual(incoming,[{variantId:1,units:110},{variantId:2,units:5},{variantId:3,units:50},{variantId:6,units:50}]);
  const rows=[1,2,3,6].map(variant_id=>({variant_id}));
  assert.deepEqual([...incomingByProduct(rows,[{meliVariantId:2,storeVariantId:1,same:true,units:4}],incoming)],[[1,130],[3,50],[6,50]]);
});

test('budget: whole boxes, never over, and the shortest coverage is as long as it can be',()=>{
  const items=[{id:1,cost:100,rate:3,stock:10,units:200,box:12},{id:2,cost:50,rate:1,stock:40,units:80,box:1},{id:3,cost:700,rate:.5,stock:0,units:30,box:5}];
  const cost=map=>items.reduce((sum,item)=>sum+map.get(item.id)*item.cost,0);
  const full=items.reduce((sum,item)=>sum+item.units*item.cost,0);
  assert.deepEqual([...fitBudget(items,full)],[[1,200],[2,80],[3,30]]);
  assert.deepEqual([...fitBudget(items,0)],[[1,0],[2,0],[3,0]]);
  const cover=map=>Math.min(...items.map(item=>map.get(item.id)>=item.units?Infinity:(item.stock+map.get(item.id))/item.rate));
  for(const budget of [1500,4000,9000,20000,30000]){
    const fit=fitBudget(items,budget);
    assert.ok(cost(fit)<=budget,`${budget}: ${cost(fit)}`);
    for(const item of items){const units=fit.get(item.id);assert.ok(units<=item.units&&(units%item.box===0||units===item.units));}
    // Fuerza bruta: ninguna otra combinación hace durar más al que menos dura.
    let best=0;
    for(let a=0;a<=200;a=a===200?201:Math.min(200,a+12))for(let c=0;c<=30;c+=5)for(let b=0;b<=80;b++){
      const map=new Map([[1,a],[2,b],[3,c]]);if(cost(map)<=budget)best=Math.max(best,cover(map));
    }
    assert.ok(cover(fit)>=best-1e-6,`${budget}: ${cover(fit)} < ${best}`);
  }
  // Sin costo no entra; lo que no se vende, solo con lo que sobra.
  const mixed=fitBudget([{id:1,cost:0,rate:5,stock:0,units:10,box:1},{id:2,cost:100,rate:0,stock:0,units:10,box:2},{id:3,cost:100,rate:1,stock:0,units:5,box:1}],950);
  assert.deepEqual([...mixed],[[1,0],[2,4],[3,5]]);
  const many=Array.from({length:3000},(_,index)=>({id:index,cost:100+index%50,rate:.1+index%9,stock:index%30,units:100,box:1+index%6}));
  const start=performance.now();fitBudget(many,5_000_000);assert.ok(performance.now()-start<2500);
});

test('message without prices and one payment per supplier that covers what each product sells',()=>{
  const text=orderMessage([{name:'Crema',sku:'C1',units:24,box:12},{name:'Sérum',sku:null,units:1200,box:1},{name:'Jabón',sku:null,units:10,box:10}]);
  assert.match(text,/• 24 u\. \(2 cajas de 12\) · Crema · SKU C1\n• 1\.200 u\. · Sérum\n• 10 u\. \(1 caja de 10\) · Jabón\n\nTotal: 1\.234 unidades\./);
  assert.doesNotMatch(text,/\$/);
  const input={supplier:'Norte',expectedAt:null,lines:[line(1,60,1000,2),line(2,30,4000,1),line(3,99,0,5)]};
  const payment=orderPayment(input,'2026-12-27');
  assert.equal(payment.name,'Pedido · Norte (90 u.)');assert.equal(payment.amount,180000);assert.equal(payment.variantId,null);
  assert.ok(Math.abs(payment.amount/payment.units*payment.dailyUnits-(2*1000+1*4000))<1,'plata de mercadería por día');
  assert.equal(orderPayment({...input,lines:[line(3,99,0)]},'2026-12-27'),null);
  // En el calendario: el pago sale en su fecha y esa mercadería no se descuenta otra vez.
  const base={today:'2026-12-27',weeks:4,receivables:{pagoNube:[],mercadolibre:{amount:0}},rules:[],dailySales:20000,marginBeforeAds:.5,goodsRate:.3,dailyAds:0};
  const [week,next]=weeklySchedule({...base,plannedPayments:[payment]});
  assert.equal(week.planned,180000);assert.ok(Math.abs(next.stockCovered-7*6000)<2,`${next.stockCovered}`);
  assert.equal(toBoxes(20,12),24);assert.equal(toBoxes(24,12),24);
});

test('orders and suppliers routes: one order per supplier, payment tied to the order, permissions and owner',async()=>{
  const {pg,driver}=await createTestDatabase();setDatabase(driver);
  for(const id of ['u','v'])await pg.query("INSERT INTO accounts (user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES ($1,$1||'@example.invalid','Owner','Store','2026-09-01','2026-09-01','2026-09-01')",[id]);
  const variant=async(user,id)=>Number((await pg.query("INSERT INTO product_variants (user_id,provider,external_product_id,external_variant_id,synced_at) VALUES ($1,'tiendanube',$2,$2,'2026-09-01') RETURNING id",[user,id])).rows[0].id);
  const a=await variant('u','1'),b=await variant('u','2'),foreign=await variant('v','9');
  const owner={id:'u',manager:true,finanzas:'edit'};globalThis.testUser=owner;
  const call=async(api,method,body,origin='https://app.test')=>{const response=await api[method](new Request('https://app.test/api/products/orders',{method,headers:{origin,'content-type':'application/json'},...(body?{body:JSON.stringify(body)}:{})}));return {status:response.status,...await response.json()};};
  const orders=(method,body,origin)=>call(ordersApi,method,body,origin),suppliers=body=>call(suppliersApi,'PUT',body);
  const payments=async()=>(await pg.query('SELECT name,amount,due_date FROM planned_payments ORDER BY id')).rows;

  assert.deepEqual((await suppliers({items:[{variantId:a,supplier:' Norte ',boxSize:12},{variantId:b,supplier:'',boxSize:6}]})).suppliers,[{variantId:a,supplier:'Norte',boxSize:12,leadDays:null},{variantId:b,supplier:null,boxSize:6,leadDays:null}]);
  assert.deepEqual((await suppliers({items:[{variantId:b,supplier:null,boxSize:1}]})).suppliers,[{variantId:a,supplier:'Norte',boxSize:12,leadDays:null}]);
  // Un tiempo de llegada propio alcanza para guardar la fila.
  assert.deepEqual((await suppliers({items:[{variantId:b,supplier:null,boxSize:1,leadDays:75}]})).suppliers.find(item=>item.variantId===b),{variantId:b,supplier:null,boxSize:1,leadDays:75});
  assert.equal((await suppliers({items:[{variantId:b,supplier:null,boxSize:1,leadDays:0}]})).error,'invalid_supplier');
  await suppliers({items:[{variantId:b,supplier:null,boxSize:1,leadDays:null}]});
  assert.equal((await suppliers({items:[{variantId:foreign,supplier:'X',boxSize:1}]})).error,'unknown_product');
  assert.equal((await suppliers({items:[{variantId:a,supplier:'X',boxSize:0}]})).error,'invalid_supplier');

  const body={payOn:'2027-01-05',orders:[{supplier:'Norte',expectedAt:'2027-01-30',lines:[line(a,24,1000,1,'Crema')]},{supplier:null,expectedAt:null,lines:[line(b,3,0,0,'Sin costo')]}]};
  const created=await orders('POST',body);
  assert.equal(created.status,200);assert.equal(created.paid,1);assert.equal(created.orders.length,2);assert.equal(created.payments.length,1);
  const norte=created.orders.find(item=>item.supplier==='Norte'),other=created.orders.find(item=>!item.supplier);
  assert.equal(norte.expectedAt,'2027-01-30');assert.equal(norte.receivedAt,null);assert.equal(norte.paymentId,created.payments[0].id);assert.deepEqual(norte.lines,[line(a,24,1000,1,'Crema')]);
  assert.equal(other.paymentId,null);
  assert.deepEqual(await payments(),[{name:'Pedido · Norte (24 u.)',amount:24000,due_date:'2027-01-05'}]);

  const received=await orders('PATCH',{id:other.id,received:true});
  assert.match(received.orders.find(item=>item.id===other.id).receivedAt,/^\d{4}-\d{2}-\d{2}$/);
  assert.equal((await orders('PATCH',{id:other.id,received:false})).orders.find(item=>item.id===other.id).receivedAt,null);

  // Otra cuenta, sin permiso, otro origen y datos malos.
  globalThis.testUser={id:'v',manager:true,finanzas:'edit'};
  assert.equal((await orders('DELETE',{id:norte.id})).status,404);assert.equal((await orders('PATCH',{id:norte.id,received:true})).status,404);
  assert.deepEqual((await orders('GET')).orders,[]);
  globalThis.testUser={...owner,manager:false};assert.equal((await orders('POST',body)).status,403);
  globalThis.testUser=owner;assert.equal((await orders('POST',body,'https://otro.test')).status,403);
  assert.equal((await orders('POST',{...body,orders:[{supplier:'X',expectedAt:null,lines:[line(foreign,1)]}]})).error,'unknown_product');
  assert.equal((await orders('POST',{...body,orders:[{supplier:'X',expectedAt:null,lines:[line(a,0)]}]})).error,'invalid_order');
  assert.equal((await payments()).length,1,'nada a medias');

  // Sin permiso en Finanzas, el pedido se guarda sin tocar el Cashflow ni mostrarlo.
  globalThis.testUser={...owner,finanzas:'none'};
  const quiet=await orders('POST',{...body,orders:body.orders.slice(0,1)});
  assert.equal(quiet.paid,0);assert.equal('payments' in quiet,false);assert.equal((await payments()).length,1);
  // Borrar el pedido borra su pago.
  globalThis.testUser=owner;
  const removed=await orders('DELETE',{id:norte.id});
  assert.equal(removed.status,200);assert.deepEqual(removed.payments,[]);assert.deepEqual(await payments(),[]);
});
