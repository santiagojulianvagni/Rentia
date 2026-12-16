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
const {importTotals,importOutflows,cashTotal}=await import('../lib/imports.ts');
const {weeklySchedule}=await import('../lib/cashflow.ts');
const {setDatabase}=await import('../db/client.ts');
const database=await import('../db/database.ts');

const payments=[
  {concept:'sena',amount:2750,currency:'USD',date:'2026-11-01',paid:true},
  {concept:'saldo',amount:6300,currency:'USD',date:'2026-11-25',paid:true},
  {concept:'flete',amount:1150,currency:'USD',date:'2026-12-20',paid:false},
  {concept:'impuestos',amount:2_700_000,currency:'ARS',date:null,paid:false},
];

test('the final unit cost adds every payment, in dollars and in pesos',()=>{
  const totals=importTotals({units:1800,payments},1200);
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
  const totals=importTotals({units:10,payments},null);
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

test('imports and cash accounts are saved per store and a variant must belong to the store',async()=>{
  const {pg,driver}=await createTestDatabase();setDatabase(driver);
  for(const user of ['a','b'])await pg.query(`INSERT INTO accounts (user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES ('${user}','${user}@example.invalid','Owner','Store','2026-08-01','2026-08-01','2026-08-01')`);
  const created=await database.createImport('a',{name:'Anteojos',variantId:null,units:1800,arrivalDate:'2026-12-04',received:false,payments});
  assert.equal(created.units,1800);
  assert.deepEqual(created.payments,payments);
  assert.equal((await database.listImports('b')).length,0,'other stores never see it');
  assert.equal(await database.updateImport('b',created.id,{...created,name:'robado'}),null,'other stores cannot edit it');
  const updated=await database.updateImport('a',created.id,{name:'Anteojos de sol',variantId:null,units:1700,arrivalDate:null,received:true,payments:payments.slice(0,1)});
  assert.equal(updated.name,'Anteojos de sol');
  assert.equal(updated.received,true);
  assert.equal(updated.payments.length,1);
  assert.equal(await database.variantBelongsToUser('a',999999),false);
  const applied=await database.markImportApplied('a',created.id,3168);
  assert.equal(applied.appliedCost,3168);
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
