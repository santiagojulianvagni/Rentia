import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';

registerHooks({resolve(specifier,context,next){
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
}});
const {buildStockPlan,leadOf,plannedStock,toOrder,DEFAULT_STOCK_PLAN}=await import('../lib/stock-plan.ts');
const {inventoryTotals,DEFAULT_PLAN}=await import('../lib/inventory-plan.ts');
const {overOffered,comboQuestions}=await import('../lib/stock-packs.ts');
const {paceByProduct,paceNote}=await import('../lib/stock-pace.ts');
const {saleCostsByChannel,exitPrice}=await import('../lib/stock-exit.ts');
const {stockHistory}=await import('../lib/stock-history.ts');
const {stockItems,inFilter,sortStock}=await import('../lib/stock-view.ts');
const {stockBook}=await import('../lib/stock-book.ts');
const {xlsxBook}=await import('../lib/xlsx-file.ts');

const row=(variant_id,product_name,stock,units_sold,effective_cost,extra={})=>({variant_id,provider:'tiendanube',product_name,stock,units_sold,effective_cost,sku:null,image_url:null,external_product_id:String(variant_id),external_variant_id:String(variant_id),price:10000,days_stock:null,sales_per_day:units_sold/30,revenue:units_sold*10000,shipping_cost:0,commission_cost:0,tax_cost:0,additional_cost:0,...extra});
const link=(meliVariantId,storeVariantId,units=1,same=true)=>({meliVariantId,storeVariantId,units,same});
const imported=(variantId,name,paid,arrivalDate)=>({lines:[{variantId}],name,arrivalDate,received:true,payments:[{date:paid}]});
const today='2026-12-29';

test('one lead time per product: its own, then its last import, then the general one',()=>{
  const plan=buildStockPlan({leadDays:20,safetyDays:5,coverDays:45},[{variantId:1,supplier:'Norte',boxSize:12,leadDays:7},{variantId:2,supplier:null,boxSize:6,leadDays:null}],[imported(1,'A','2026-09-01','2026-10-31'),imported(2,'B','2026-09-01','2026-10-31')]);
  assert.deepEqual([1,2,3].map(id=>leadOf(plan,id)),[7,60,20]);
  assert.deepEqual([plan.leads[1].from,plan.leads[2].from,plan.leads[3]],['producto','importacion',undefined]);
  assert.deepEqual(plan.boxes,{1:12,2:6});
  assert.deepEqual(buildStockPlan(null,[],[]),DEFAULT_STOCK_PLAN);
});

test('what to order now: packs add to the loose product, what is coming counts, most urgent first',()=>{
  const rows=[row(1,'Deos',60,30,100),row(2,'Pack x4',99,15,400),row(3,'Crema',0,6,100),row(4,'Parado',50,0,100),row(5,'Sérum',10,30,100)];
  const list=toOrder(rows,[link(2,1,4)],[],DEFAULT_STOCK_PLAN);
  assert.deepEqual(list.map(item=>item.name),['Crema','Sérum','Deos']);
  assert.deepEqual([list[2].stock,Math.round(list[2].days),list[2].lead],[60,20,30]);
  assert.deepEqual(toOrder(rows,[link(2,1,4)],[{variantId:5,units:200}],DEFAULT_STOCK_PLAN).map(item=>item.name),['Crema','Deos']);
  // Si Deos llega en 5 días, todavía no hace falta.
  const quick=buildStockPlan(null,[{variantId:1,supplier:null,boxSize:1,leadDays:5}],[]);
  assert.deepEqual(toOrder(rows,[link(2,1,4)],[],quick).map(item=>item.name),['Crema','Sérum']);
});

test('nothing to order: says how long the first one lasts',()=>{
  const totals=inventoryTotals(plannedStock([row(1,'Deos',373,55,7000),row(2,'Cepillo',68,0,40000)],[],[],DEFAULT_STOCK_PLAN));
  assert.equal(totals.next,null);assert.equal(totals.lasts.product_name,'Deos');assert.equal(Math.round(totals.lasts.plan.days),203);
});

test('listings that offer more than what can be put together',()=>{
  const rows=[row(1,'Deos',208,50,7000),row(2,'Pack X10',99,1,70000,{provider:'mercadolibre'}),row(3,'Kit 4',52,0,1),row(4,'Suelto ML',80,0,1),row(5,'Combo',9,0,1),row(6,'Crema',4,0,1),row(7,'En Full',300,0,1,{provider:'mercadolibre',stock_places:[{id:'full',units:300}]}),row(8,'Sin control',null,0,1),row(9,'Pack sin dato',50,0,1)];
  const links=[link(2,1,10),link(3,1,4),link(4,1),link(5,1),link(5,6,2),link(9,8,2),link(7,6)];
  assert.deepEqual(overOffered(rows,links).map(item=>[item.row.product_name,item.offers,item.canMake]),[['Pack X10',99,20],['Combo',9,2]]);
  assert.deepEqual(overOffered(rows,[]),[]);
});

test('possible combos are asked once, by name, with the most money first',()=>{
  const rows=[row(1,'Rutina Glow',28,0,15000),row(2,'Rutina Glow Completa',29,0,17500),row(3,'Crema',9,0,1000),row(4,'Kit sin stock',0,0,1000),row(5,'Rutinario',9,0,1000),row(6,'Dúo de séruns',3,0,1000)];
  assert.deepEqual(comboQuestions(rows,[]).map(item=>item.variant_id),[2,1,6]);
  assert.deepEqual(comboQuestions(rows,[link(1,1,1,false),link(2,3)]).map(item=>item.variant_id),[6]);
  // "No es un combo" no toca el stock de nadie.
  assert.equal(plannedStock(rows,[link(1,1,1,false)],[],DEFAULT_STOCK_PLAN).length,6);
});

test('pace: 90 days with packs, sales that stopped and real changes, not noise',()=>{
  const rows=[row(1,'Deos',373,55,7000),row(2,'Pack x4',10,0,1)],pace=paceByProduct(rows,[link(2,1,4)],{1:{units90:85,units365:595,last:'2026-12-20T10:00:00Z'},2:{units90:2,units365:5,last:'2026-12-21T15:00:00Z'}});
  assert.deepEqual(pace.get(1),{units90:93,units365:615,last:'2026-12-21T15:00:00Z'});
  assert.deepEqual(paceNote(55,pace.get(1),today),{kind:'freno',days:8});
  const at=(units90,last='2026-12-28T15:00:00Z')=>({units90,units365:units90,last});
  assert.equal(paceNote(30,at(90),today),null);
  assert.equal(paceNote(60,at(120),today).kind,'sube');
  assert.equal(paceNote(10,at(90),today).kind,'baja');
  assert.equal(paceNote(3,at(9),today),null,'muy pocas ventas para comparar');
  assert.equal(paceNote(3,at(9,'2026-12-20T15:00:00Z'),today),null,'vende poco: 9 días sin ventas es normal');
  assert.equal(paceNote(5,undefined,today),null);
});

test('floor price: covers cost, shipping, commission and taxes of that channel',()=>{
  const costs=saleCostsByChannel([row(1,'A',1,10,1,{revenue:100000,shipping_cost:5000,commission_cost:8000,tax_cost:2000}),row(2,'B',1,0,1,{provider:'mercadolibre'})]);
  assert.deepEqual([...costs.keys()],['tiendanube']);assert.equal(costs.get('tiendanube').rate,.1);assert.equal(costs.get('tiendanube').shipping,500);
  const exit=exitPrice({cost:40000,price:139000},costs.get('tiendanube'));
  assert.deepEqual(exit,{floor:45000,room:'baja'});
  assert.ok(exit.floor*.9-500>=40000);
  assert.equal(exitPrice({cost:40000,price:45000},costs.get('tiendanube')).room,'justo');
  assert.equal(exitPrice({cost:0,price:100},costs.get('tiendanube')),null);assert.equal(exitPrice({cost:1,price:1},undefined),null);
});

test('history: today comes from the screen and compares with a month ago or the first day saved',()=>{
  const day=(value,at)=>({day:at,value,units:value/10,deadValue:0}),now={value:900,units:90,deadValue:100};
  assert.equal(stockHistory([],now,today).change,null);
  assert.deepEqual(stockHistory([day(1000,'2026-12-27'),day(5,today)],now,today).change,{day:'2026-12-27',days:2,before:1000,amount:-100,units:-10});
  const long=stockHistory([day(1,'2026-01-01'),day(700,'2026-11-28'),day(800,'2026-11-29'),day(1000,'2026-12-20')],now,today);
  assert.deepEqual([long.days.length,long.change.before,long.change.days],[4,800,30]);
});

test('filters, order and Excel tell the same story',()=>{
  const rows=[row(1,'Deos',373,55,7000,{revenue:550000,commission_cost:55000}),row(2,'Cepillo',68,0,40000,{price:139000}),row(3,'Crema',5,30,1000),row(4,'Agotado',0,0,1000),row(5,'Pack x10',99,0,1)];
  const links=[link(5,1,10)],pace={1:{units90:85,units365:595,last:'2026-12-28T10:00:00Z'},2:{units90:0,units365:2,last:'2026-05-04T10:00:00Z'}};
  const items=stockItems(rows,plannedStock(rows,links,[],DEFAULT_STOCK_PLAN),links,pace,saleCostsByChannel(rows),today);
  const names=list=>list.map(item=>item.row.product_name);
  assert.deepEqual(names(sortStock(items,'estado',false)),['Crema','Deos','Cepillo','Agotado']);
  assert.deepEqual(names(sortStock(items,'value',false)).slice(0,2),['Cepillo','Deos']);
  assert.deepEqual(names(sortStock(items,'days',true)).slice(0,2),['Crema','Deos'],'sin ventas, al final');
  assert.deepEqual(['todos','pedir','sobre','sinmov'].map(id=>items.filter(item=>inFilter(item,id)).length),[4,1,1,1]);
  const over=overOffered(rows,links),book=stockBook(sortStock(items,'estado',false),{plan:DEFAULT_STOCK_PLAN,suppliers:new Map([[1,'Norte']]),over,history:[{day:'2026-12-28',value:1,units:1,deadValue:0},{day:today,value:2,units:2,deadValue:0}],orderOn:()=>today,lastSale:item=>item.pace?.last?.slice(0,10)||null},text=>text);
  assert.deepEqual(book.map(sheet=>sheet.name),['Stock','Publicado de más','Historial']);
  for(const sheet of book)for(const line of sheet.rows)assert.equal(line.length,sheet.headers.length);
  const cepillo=book[0].rows.find(line=>line[0]==='Cepillo'),total=book[0].rows.at(-1);
  assert.equal(cepillo[book[0].headers.indexOf('Precio mínimo sin perder')].value,42800,'40.000 y el 6,5 % que le cuesta vender en ese canal');
  assert.equal(cepillo[book[0].headers.indexOf('Cuánto pedir')],null);
  assert.equal(total[book[0].headers.indexOf('Plata en stock')].value,373*7000+68*40000+5000);
  assert.deepEqual(book[1].rows[0],['Pack x10','Tiendanube',99,37]);
  assert.ok(xlsxBook(book).length>1000);
  assert.equal(DEFAULT_PLAN.leadDays,30);
});
