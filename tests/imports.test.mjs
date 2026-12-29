import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {createTestDatabase} from './helpers/postgres.mjs';

// Importaciones (costo final por unidad, pagos pendientes en el calendario) y plata disponible.
registerHooks({resolve(specifier,context,next){
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
}});
const {importTotals,importOutflows,cashTotal,lineCosts,splitBy,costParts,importLate,importArrivals,previousBuy}=await import('../lib/imports.ts');
const {averageCost,costMoved,costTargets,planCostChange}=await import('../lib/import-cost.ts');
const {importWorth}=await import('../lib/import-worth.ts');
const {importBook}=await import('../lib/import-book.ts');
const {withRates,needsRates}=await import('../server/import-rates.ts');
const {weeklySchedule}=await import('../lib/cashflow.ts');
const {setDatabase}=await import('../db/client.ts');
const database=await import('../db/database.ts');

const payments=[
  {concept:'sena',amount:2750,currency:'USD',date:'2026-11-01',paid:true},
  {concept:'saldo',amount:6300,currency:'USD',date:'2026-11-25',paid:true},
  {concept:'flete',amount:1150,currency:'USD',date:'2026-12-20',paid:false},
  {concept:'impuestos',amount:2_700_000,currency:'ARS',date:null,paid:false},
];

const line=(units,extra={})=>({variantId:null,name:'',units,price:null,lost:0,...extra});
const whole=(extra={})=>({name:'Anteojos',lines:[line(1800)],split:'value',planned:false,arrivalDate:null,received:false,receivedOn:null,recoversIva:null,payments,...extra});

test('the final unit cost adds every payment, in dollars and in pesos',()=>{
  const totals=importTotals({lines:[line(1800)],payments},1200);
  assert.equal(totals.totalUsd,2750+6300+1150+2250);
  assert.equal(totals.unitUsd,12450/1800);
  assert.equal(totals.totalArs,12450*1200);
  assert.equal(totals.unitArs,12450*1200/1800);
  assert.equal(totals.paidArs,9050*1200);
  assert.equal(totals.pendingArs,1150*1200+2_700_000);
  assert.equal(totals.paidCount,2);
  assert.equal(totals.nextPayment.concept,'flete','the next payment is the earliest dated pending one');
});

test('without an exchange rate, dollar payments cannot be turned into pesos',()=>{
  const totals=importTotals({lines:[line(10)],payments},null);
  assert.equal(totals.totalArs,null);
  assert.equal(totals.unitUsd,null);
  assert.deepEqual(cashTotal([{currency:'ARS',balance:500},{currency:'USD',balance:10}],null),{totalArs:500,missingRate:true});
  assert.deepEqual(cashTotal([{currency:'ARS',balance:500},{currency:'USD',balance:10}],1000),{totalArs:10500,missingRate:false});
});

test('pending import payments leave the cash calendar on their date, overdue ones this week',()=>{
  const outflows=importOutflows([{name:'Anteojos',payments}],1000,'2026-12-15');
  assert.deepEqual(outflows,[{name:'Anteojos · Impuestos',date:'2026-12-15',amount:2_700_000},{name:'Anteojos · Flete',date:'2026-12-20',amount:1_150_000}]);
  const weeks=weeklySchedule({today:'2026-12-15',weeks:2,receivables:{pagoNube:[],mercadolibre:{amount:0}},rules:[],dailySales:0,marginBeforeAds:null,dailyAds:0,openingBalance:5_000_000,importPayments:[...outflows,{name:'Más adelante',date:'2027-02-01',amount:1}]});
  assert.equal(weeks[0].imports,3_850_000,'both fall in the first week (15 to 21)');
  assert.equal(weeks[1].imports,0);
  assert.equal(weeks[0].balance,1_150_000);
});

test('what was already paid keeps the dollar of that day; the rest follows today',()=>{
  const item={lines:[line(100)],payments:[{concept:'sena',amount:1000,currency:'USD',date:null,paid:true,paidOn:'2026-11-01',rate:1000},{concept:'saldo',amount:1000,currency:'USD',date:null,paid:false}]};
  assert.equal(importTotals(item,1500).unitArs,(1_000_000+1_500_000)/100);
  assert.equal(importTotals(item,2000).unitArs,(1_000_000+2_000_000)/100);
  assert.equal(importTotals(item,1500).pendingArs,1_500_000);
  const rates={today:1500,on:day=>({'2026-11-01':1000,'2026-12-01':1200})[day]??null};
  const filled=withRates([{...item.payments[0],rate:null},{...item.payments[0],paidOn:null,date:'2026-12-01',rate:null},{...item.payments[0],rate:1111},{...item.payments[1],rate:9,paidOn:'2026-01-01'},{...item.payments[0],paidOn:null,date:null,rate:null}],rates,'2026-12-20');
  assert.deepEqual(filled.map(payment=>[payment.paidOn,payment.rate]),[['2026-11-01',1000],['2026-12-01',1200],['2026-11-01',1111],[null,null],[null,null]]);
  assert.equal(needsRates(filled),false,'without a day there is nothing to look up');
});

test('VAT that the store recovers is paid but is not a cost',()=>{
  const list=[...payments,{concept:'iva',amount:900_000,currency:'ARS',date:null,paid:false}],base={lines:[line(1800)],payments:list};
  const cost=importTotals({...base,recoversIva:true},1200),all=importTotals({...base,recoversIva:false},1200);
  assert.equal(cost.totalArs,all.totalArs);
  assert.equal(all.costArs-cost.costArs,900_000);
  assert.equal(cost.recoverArs,900_000);
  assert.equal(importTotals({...base,recoversIva:null},1200).costArs,all.costArs,'until they answer, it counts as a cost');
  assert.equal(costParts({...base,recoversIva:true},1200).some(row=>row.part==='iva'),false);
  assert.ok(Math.abs(costParts(base,1200).reduce((sum,row)=>sum+row.share,0)-1)<1e-9);
});

test('several products share the costs by value or by units, and lost units raise the cost of the rest',()=>{
  const lines=[line(100,{price:9}),line(100,{price:1})],cash=[{concept:'saldo',amount:1_000_000,currency:'ARS',date:null,paid:true}];
  assert.deepEqual(lineCosts({lines,payments:cash,split:'value'},null).map(row=>row.unitArs),[9000,1000]);
  assert.deepEqual(lineCosts({lines,payments:cash,split:'units'},null).map(row=>row.unitArs),[5000,5000]);
  assert.equal(splitBy({lines:[lines[0],line(5)],split:'value'}),'units','without every price it cannot be split by value');
  const lost=lineCosts({lines:[lines[0],{...lines[1],lost:20}],payments:cash,split:'value'},null);
  assert.deepEqual(lost.map(row=>[row.good,row.unitArs]),[[100,9000],[80,1250]]);
  assert.equal(lineCosts({lines:[line(10,{lost:10})],payments:cash},null)[0].unitArs,null);
});

test('evaluating an import does not touch the cash calendar; a late one is asked about',()=>{
  assert.deepEqual(importOutflows([{name:'Idea',payments,planned:true}],1000,'2026-12-15'),[]);
  const late=(arrivalDate,extra={})=>importLate({arrivalDate,received:false,planned:false,...extra},'2026-12-20');
  assert.deepEqual(late('2026-12-19'),{days:1,dropped:false});
  assert.deepEqual(late('2026-11-10'),{days:40,dropped:true});
  for(const item of [late('2026-12-20'),late(null),late('2026-12-01',{received:true}),late('2026-12-01',{planned:true})])assert.equal(item,null);
  assert.deepEqual(importArrivals([{id:3,...whole({arrivalDate:'2026-12-18'})},{id:4,...whole({arrivalDate:'2026-12-01'})}],'2026-12-20').map(row=>row.ref),['4:2026-12-01','3:2026-12-18']);
});

test('compares with the previous purchase of the same product',()=>{
  const cash=amount=>[{concept:'saldo',amount,currency:'USD',date:null,paid:true,rate:1000}];
  const list=[{id:1,...whole({name:'Mayo',lines:[line(100,{variantId:7})],received:true,receivedOn:'2026-05-10',payments:cash(500)})},{id:2,...whole({name:'Agosto',lines:[line(100,{variantId:7})],received:true,receivedOn:'2026-08-10',payments:cash(600)})},{id:3,...whole({name:'Idea',planned:true,lines:[line(1,{variantId:7})],arrivalDate:'2026-09-01'})},{id:4,...whole({name:'Hoy',lines:[line(100,{variantId:7})],arrivalDate:'2027-01-10',payments:cash(660)})}];
  assert.deepEqual(previousBuy(list,list[3],7,1000),{name:'Agosto',date:'2026-08-10',unitUsd:6});
  assert.equal(previousBuy(list,list[0],7,1000),null);
  assert.equal(previousBuy(list,list[3],8,1000),null);
});

test('is it worth it: what each sale leaves, how long it lasts and when the money comes back',()=>{
  const base={unit:5000,spend:1_000_000,units:200,price:20_000,costs:{rate:.2,shipping:1000},adRate:.1,perDay:2,stock:40};
  const good=importWorth(base);
  assert.deepEqual([good.perSale,good.afterAds,good.state,good.lasts],[10_000,8000,'conviene',120]);
  assert.equal(good.recoverUnits,Math.ceil(1_000_000/13_000));
  assert.equal(good.recoverDays,(40+77)/2);
  assert.deepEqual([good.enough,importWorth({...base,units:800}).state,importWorth({...base,units:800}).enough],[null,'lento',320]);
  assert.equal(importWorth({...base,units:800,stock:900}).enough,0);
  assert.equal(importWorth({...base,unit:14_000}).state,'justo');
  assert.equal(importWorth({...base,unit:15_500}).state,'pierde');
  assert.equal(importWorth({...base,units:50}).recoverUnits,null,'not even selling everything');
  assert.equal(importWorth({...base,perDay:0}).lasts,null);
  assert.equal(importWorth({...base,costs:null}),null);
});

test('using the cost: average, linked listings and keeping what the old sales cost',()=>{
  assert.equal(averageCost({units:100,cost:1000},{units:300,cost:2000}),1750);
  assert.equal(averageCost({units:100,cost:0},{units:300,cost:2000}),2000);
  assert.equal(costMoved(1000,1009),false);assert.equal(costMoved(1000,1010),true);assert.equal(costMoved(1000,null),false);
  const rows=[1,2,3,4,5].map(variant_id=>({variant_id})),link=(from,to,units)=>({meliVariantId:from,storeVariantId:to,same:true,units});
  const links=[link(2,1,1),link(3,1,4),link(4,1,1),link(4,5,1)];
  assert.deepEqual(costTargets(rows,links,1),[{variantId:2,units:1},{variantId:3,units:4}],'a combo with other products stays out');
  assert.deepEqual(costTargets(rows,links,3),[{variantId:1,units:.25},{variantId:2,units:.25}]);
  const plan=(extra={})=>planCostChange({variantId:1,importId:9,now:2000,from:'2026-12-10',periods:[],...extra});
  const mine={variantId:1,until:'2026-12-10',cost:1500,importId:9},other={variantId:1,until:'2026-06-01',cost:900,importId:4};
  assert.deepEqual(plan(),{remove:[],add:{variantId:1,until:'2026-12-10',cost:2000,importId:9},before:2000});
  assert.deepEqual(plan({now:0}),{remove:[],add:null,before:0},'without a previous cost, the new one is used everywhere');
  assert.deepEqual(plan({periods:[other,mine],from:'2026-12-05'}),{remove:[mine],add:{...mine,until:'2026-12-05'},before:1500},'doing it again starts from the cost before this import');
  assert.deepEqual(plan({periods:[other],from:'2026-05-01'}),{error:'cost_from_too_early',day:'2026-06-01'});
  assert.deepEqual(plan({periods:[other],from:'2026-06-01'}),{remove:[],add:null,before:2000});
  assert.deepEqual(plan({periods:[other,mine],from:null}),{remove:[other,mine],add:null,before:1500});
});

test('Excel: one row per product and one per payment, all with the same columns',()=>{
  const item={id:1,applied:{7:{cost:5000,unit:5000,mode:'desde',from:'2026-12-10',at:null}},...whole({lines:[line(10,{variantId:7,price:2}),line(5,{name:'Estuche',price:1})]})};
  const [goods,paid]=importBook([item],{usdRate:1000,product:id=>id===7?{name:'Lentes',sku:'L-1'}:undefined},text=>text);
  assert.equal(goods.rows.length,2);assert.equal(paid.rows.length,4);
  for(const sheet of [goods,paid])for(const row of sheet.rows)assert.equal(row.length,sheet.headers.length);
  assert.equal(goods.rows[0][2],'Lentes');assert.equal(goods.rows[1][2],'Estuche');
});

test('imports and cash accounts are saved per store and a variant must belong to the store',async()=>{
  const {pg,driver}=await createTestDatabase();setDatabase(driver);
  for(const user of ['a','b'])await pg.query(`INSERT INTO accounts (user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES ('${user}','${user}@example.invalid','Owner','Store','2026-08-01','2026-08-01','2026-08-01')`);
  const created=await database.createImport('a',whole({arrivalDate:'2026-12-04'}));
  assert.deepEqual(created.lines,[line(1800)]);
  assert.equal(created.recoversIva,null);
  assert.deepEqual(created.payments,payments);
  assert.equal((await database.listImports('b')).length,0,'other stores never see it');
  assert.equal(await database.updateImport('b',created.id,{...created,name:'robado'}),null,'other stores cannot edit it');
  const updated=await database.updateImport('a',created.id,whole({name:'Anteojos de sol',lines:[line(1000,{name:'Lentes',price:2.5}),line(700,{name:'Estuche',lost:3})],received:true,receivedOn:'2026-12-05',recoversIva:true,payments:payments.slice(0,1)}));
  assert.equal(updated.name,'Anteojos de sol');
  assert.equal(updated.received,true);
  assert.equal(updated.receivedOn,'2026-12-05');
  assert.equal(updated.recoversIva,true);
  assert.deepEqual(updated.lines.map(item=>[item.name,item.units,item.price,item.lost]),[['Lentes',1000,2.5,0],['Estuche',700,null,3]]);
  assert.equal(updated.payments.length,1);
  // Las cargadas antes de poder poner varios productos se siguen leyendo igual.
  await pg.query("INSERT INTO imports (user_id,name,variant_id,units,payments,applied_cost,applied_at,created_at,updated_at) VALUES ('b','Vieja',77,500,'[]',3168,'2026-12-01','2026-12-01','2026-12-01')");
  const [old]=await database.listImports('b');
  assert.deepEqual(old.lines,[line(500,{variantId:77})]);
  assert.deepEqual(old.applied,{77:{cost:3168,unit:3168,mode:'todas',from:null,at:'2026-12-01'}});
  assert.equal(await database.variantBelongsToUser('a',999999),false);
  assert.equal(await database.deleteImport('b',created.id),false);
  assert.equal(await database.deleteImport('a',created.id),true);

  const account=await database.createCashAccount('a',{name:'Mercado Pago',kind:'mercadopago',currency:'ARS',balance:318400});
  assert.equal(account.balance,318400);
  assert.equal(await database.createCashAccount('a',{name:'Mercado Pago',kind:'mercadopago',currency:'ARS',balance:1}),null,'names are unique per store');
  assert.ok(await database.createCashAccount('b',{name:'Mercado Pago',kind:'mercadopago',currency:'ARS',balance:1}),'another store can use the same name');
  const dollars=await database.createCashAccount('a',{name:'Dólares',kind:'dolares',currency:'USD',balance:1000});
  assert.equal((await database.updateCashAccount('a',dollars.id,{name:'Dólares',kind:'dolares',currency:'USD',balance:1500})).balance,1500);
  assert.equal(await database.updateCashAccount('b',dollars.id,{name:'x',kind:'otro',currency:'ARS',balance:0}),null);
  assert.deepEqual((await database.listCashAccounts('a')).map(row=>row.name),['Mercado Pago','Dólares']);
  assert.equal(await database.deleteCashAccount('a',account.id),true);
  await pg.close();
});
