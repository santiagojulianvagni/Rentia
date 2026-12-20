import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';

// Publicidad cargada a mano, una sola regla de ROAS mínimo y Productos que suma igual que Órdenes.
registerHooks({resolve(specifier,context,next){
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
}});
const manual=await import('../lib/manual-ads.ts');
const {spendRecency}=await import('../lib/counted-ads.ts');
const {productTotals,allocateProductAds,groupProducts,productAdRows,breakEvenRoas}=await import('../lib/ad-allocation.ts');
const {campaignMargins,storeMargin,campaignProfits}=await import('../lib/campaign-profit.ts');

const close=(actual,expected,message)=>assert.ok(Math.abs(actual-expected)<1e-6,`${message??''} ${actual} != ${expected}`);
const entry=(id,month,amount,currency='ARS',channel='otra')=>({id,month,channel,name:null,currency,amount});
const base={storeCurrency:'ARS',points:[],kind:'tarjeta'};

test('a past month counts in full, spread evenly over its days',()=>{
  const out=manual.spreadManualAds({...base,entries:[entry(1,'2026-11',300000)],since:'2026-11-01',until:'2026-12-01',today:'2026-12-20'});
  assert.equal(out.spend,300000);
  assert.equal(out.daily.length,30);
  for(const row of out.daily)close(row.spend,10000);
  close(out.daily.reduce((sum,row)=>sum+row.spend,0),out.spend);
  assert.deepEqual(out.entries.map(row=>[row.days,row.totalDays,row.raw,row.spend]),[[30,30,300000,300000]]);
});

test('the current month only counts the days that already passed',()=>{
  // 31.000 en diciembre: $ 1.000 por día; al 20 de diciembre suman $ 20.000, nunca los días que faltan.
  const out=manual.spreadManualAds({...base,entries:[entry(1,'2026-12',31000)],since:'2026-11-21',until:'2026-12-21',today:'2026-12-20'});
  close(out.spend,20000);
  assert.equal(out.daily.length,20);
  assert.equal(out.daily.at(-1).date,'2026-12-20');
  assert.equal(out.entries[0].days,20);assert.equal(out.entries[0].totalDays,31);
  // Una ventana que termina en el futuro tampoco suma días que no pasaron.
  close(manual.spreadManualAds({...base,entries:[entry(1,'2026-12',31000)],since:'2026-12-01',until:'2027-01-01',today:'2026-12-20'}).spend,20000);
});

test('only the days inside the period are added, and months add up across a period',()=>{
  const entries=[entry(1,'2026-10',31000),entry(2,'2026-11',60000)];
  // Del 25 de octubre al 4 de noviembre: 7 días de octubre ($ 1.000) y 4 de noviembre ($ 2.000).
  const out=manual.spreadManualAds({...base,entries,since:'2026-10-25',until:'2026-11-05',today:'2026-12-20'});
  close(out.spend,7*1000+4*2000);
  close(out.daily.reduce((sum,row)=>sum+row.spend,0),out.spend);
  // Los períodos que se tocan, sumados, dan exactamente el total de los dos meses.
  const halves=['2026-10-01','2026-10-20','2026-11-12','2026-12-01'];
  let sum=0;for(let index=0;index<3;index++)sum+=manual.spreadManualAds({...base,entries,since:halves[index],until:halves[index+1],today:'2026-12-20'}).spend;
  close(sum,91000);
  const totals=manual.manualMonthTotals({...base,entries:[...entries,entry(3,'2026-11',1000),entry(4,'2026-12',31000)],today:'2026-12-20'});
  assert.deepEqual([...totals].map(([month,value])=>[month,Math.round(value)]),[['2026-10',31000],['2026-11',61000],['2026-12',20000]]);
});

test('dollars use the dollar of each day; days without a rate are left out and reported',()=>{
  const points=[{date:'2026-11-01',sell:1000},{date:'2026-11-16',sell:2000}];
  const out=manual.spreadManualAds({...base,kind:'oficial',points,entries:[entry(1,'2026-11',30,'USD')],since:'2026-11-01',until:'2026-12-01',today:'2026-12-20'});
  // US$ 1 por día. Cada cotización sirve hasta 10 días después: la del 1 cubre del 1 al 11 ($ 1.000) y la del 16,
  // del 16 al 26 ($ 2.000). Del 12 al 15 y del 27 al 30 no hay dólar: no se suman y se avisan (8 días).
  close(out.spend,11*1000+11*2000);
  assert.equal(out.missingDays,8);
  close(out.daily.reduce((sum,row)=>sum+row.spend,0),out.spend);
  assert.equal(out.entries[0].raw,30);assert.equal(out.entries[0].converted,true);
  assert.equal(out.converted,true);
  const card=manual.spreadManualAds({...base,kind:'tarjeta',points:[{date:'2026-10-31',sell:1000}],entries:[entry(1,'2026-11',3,'USD')],since:'2026-11-01',until:'2026-11-04',today:'2026-12-20'});
  close(card.spend,3/30*3*1000*1.3);
  // Una tienda en pesos con un monto en pesos no necesita cotización.
  assert.equal(manual.spreadManualAds({...base,entries:[entry(1,'2026-11',100)],since:'2026-11-01',until:'2026-12-01',today:'2026-12-20'}).converted,false);
});

test('amounts typed the Argentine way, months allowed and overlap with connected accounts',()=>{
  assert.equal(manual.parseAmountInput('1.500.000'),1500000);
  assert.equal(manual.parseAmountInput('1500000,50'),1500000.5);
  assert.equal(manual.parseAmountInput('$ 2.300'),2300);
  assert.equal(manual.parseAmountInput('US$ 450.5'),450.5);
  assert.equal(manual.parseAmountInput('1.234,567'),1234.57);
  for(const bad of ['','0','-5','abc','1,2,3','1.2.3'])assert.equal(manual.parseAmountInput(bad),null,bad);
  // Escrito a la manera de Estados Unidos: nunca se lee 1000 veces más chico, se pide revisar el número.
  for(const bad of ['1,500.50','US$ 1,500','1,500','12,345,678','1234.567','1,234.5'])assert.equal(manual.parseAmountInput(bad),null,bad);
  assert.equal(manual.parseAmountInput('US$ 1.500'),1500);
  assert.equal(manual.parseAmountInput('US$ 1.500,50'),1500.5);
  assert.equal(manual.parseAmountInput('1,5'),1.5);
  assert.equal(manual.parseAmountInput('1,50'),1.5);
  assert.equal(manual.parseAmountInput('1500,5'),1500.5);
  assert.equal(manual.validManualMonth('2026-12','2026-12-20'),true);
  assert.equal(manual.validManualMonth('2027-01','2026-12-20'),false);
  assert.equal(manual.validManualMonth('2014-12','2026-12-20'),false);
  assert.equal(manual.validManualMonth('2026-13','2026-12-20'),false);
  const connected={'2026-11':{meta:120000,google:0}};
  assert.equal(manual.manualOverlap({month:'2026-11',channel:'meta'},connected),120000);
  assert.equal(manual.manualOverlap({month:'2026-11',channel:'google'},connected),0);
  assert.equal(manual.manualOverlap({month:'2026-11',channel:'otra'},connected),0);
  assert.equal(manual.manualOverlap({month:'2026-10',channel:'meta'},connected),0);
  assert.equal(manual.daysInMonth('2024-02'),29);assert.equal(manual.daysInMonth('2026-02'),28);
});

test('an account last used 21 days ago says so, instead of "con gasto desde"',()=>{
  assert.deepEqual(spendRecency('2025-06-03','2026-11-29','2026-12-20'),{kind:'recent',days:21});
  assert.deepEqual(spendRecency('2025-06-03','2026-12-19','2026-12-20'),{kind:'active',since:'2025-06-03'});
  assert.deepEqual(spendRecency('2025-06-03','2026-05-31','2026-12-20'),{kind:'old',until:'2026-05-31'});
  assert.deepEqual(spendRecency(null,null,'2026-12-20'),{kind:'none'});
});

test('Productos subtracts the period return losses like Órdenes, so both screens add up',()=>{
  const rows=[{revenue:2000000,profit:900000,units_sold:40},{revenue:500000,profit:150000,units_sold:10},{revenue:0,profit:0,units_sold:0}];
  // Órdenes: ganancia antes de publicidad = la de las ventas menos las pérdidas por devoluciones (29.400).
  const dashboardBeforeAds=900000+150000-29400,ads=400000;
  const totals=productTotals(rows,ads,29400);
  assert.equal(totals.products,1050000);assert.equal(totals.refunds,29400);
  assert.equal(totals.beforeAds,dashboardBeforeAds);
  assert.equal(totals.final,dashboardBeforeAds-ads);
  close(totals.margin,dashboardBeforeAds/2500000);close(totals.finalMargin,(dashboardBeforeAds-ads)/2500000);
  assert.equal(productTotals(rows,ads).beforeAds,1050000);
  assert.equal(productTotals(rows,ads,-5).refunds,0);
});

test('one break-even ROAS: campaigns use the same store margin as "Para no perder plata"',()=>{
  const dashboard={metrics:{revenue:3165407,profitBeforeAds:1168000},quality:{completeOrders:30,totalOrders:36},channels:[{provider:'tiendanube',revenue:3000000,orders:30,completeOrders:30,profit:1150000,profitBeforeAds:1150000},{provider:'mercadolibre',revenue:165407,orders:6,completeOrders:6,profit:18000,profitBeforeAds:18000}]};
  const margins=campaignMargins(dashboard);
  close(1/margins.meta,breakEvenRoas(3165407,1168000));
  close(1/margins.overall,breakEvenRoas(3165407,1168000));
  close(margins.mercadolibre,18000/165407);
  const rows=campaignProfits({meta:[{external_campaign_id:'1',name:'DEOS',status:'ACTIVE',effective_status:'ACTIVE',spend:100000,purchases:3,purchase_value:300000}],tiktok:[{external_campaign_id:'t',name:'TT',spend:1000,purchases:1,purchase_value:5000}],metaMargin:margins.meta,meliMargin:margins.mercadolibre});
  for(const row of rows)close(row.breakEvenRoas,breakEvenRoas(3165407,1168000));
  // Sin ninguna orden con costos completos no hay margen confiable.
  assert.equal(storeMargin({...dashboard,quality:{completeOrders:0,totalOrders:36}}),null);
  assert.equal(storeMargin({metrics:{revenue:0,profitBeforeAds:0}}),null);
});

test('split by sales, every product gets the store ROAS (so that column is replaced)',()=>{
  const variants=[
    {provider:'tn',external_product_id:'a',product_name:'Desodorante Deos',revenue:3140120,profit:1980145,units_sold:72,orders:36},
    {provider:'tn',external_product_id:'b',product_name:'Mascara hidrogel',revenue:15099,profit:7866,units_sold:4,orders:1},
    {provider:'tn',external_product_id:'c',product_name:'Mascara x4',revenue:10188,profit:2546,units_sold:1,orders:1},
  ];
  const grouped=groupProducts(variants),total=1764181;
  const allocation=allocateProductAds(grouped.map(row=>({key:row.key,name:row.name,revenue:row.revenue})),[],total,'ventas');
  const rows=productAdRows(grouped,allocation.ads);
  const store=grouped.reduce((sum,row)=>sum+row.revenue,0)/total;
  for(const row of rows)close(row.roas,store);
  close(rows.reduce((sum,row)=>sum+row.ads,0),total);
});
