import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {registerHooks} from 'node:module';
import {createTestDatabase} from './helpers/postgres.mjs';

// Estado de resultados: comparación pareja, meses que se muestran, qué cambió, detalle de cada renglón, el
// Excel de varias hojas, la hoja del año y la ruta /api/finance/statement contra Postgres en memoria.
registerHooks({resolve(specifier,context,next){
  if(specifier==='next/server')return next('next/server.js',context);
  if(/\/lib\/session$/.test(specifier))return {url:'data:text/javascript,export async function getRentiaUser(){return globalThis.__stUser;}export function canManageRentia(user){return user.role!=="member";}',shortCircuit:true};
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
}});
const view=await import('../lib/statement-view.ts');
const {incomeStatement,roundStatement}=await import('../lib/income-statement.ts');
const {xlsxBook}=await import('../lib/xlsx-file.ts');
const {yearHtml}=await import('../lib/statement-print.ts');
const {demoIncomeMonth,demoIncomeDetail}=await import('../lib/panel-demo-data.ts');
const {default:readXlsx,readSheetNames}=await import('read-excel-file/node');
const {setDatabase}=await import('../db/client.ts');
const endpoint=await import('../app/api/finance/statement/route.ts');
const {getDashboardData}=await import('../db/database.ts');
const {summarizeOrders}=await import('../lib/order-summary.ts');
const {costSettings}=await import('../lib/order-calculations.ts');

const metrics=(over={})=>{const m={revenue:0,refundLoss:0,productCost:0,shipping:0,commissions:0,taxes:0,additional:0,totalAdSpend:0,fixedCosts:0,...over};const profitBeforeAds=m.revenue-m.refundLoss-m.productCost-m.shipping-m.commissions-m.taxes-m.additional;return {...m,profitBeforeAds,profit:profitBeforeAds-m.totalAdSpend-m.fixedCosts};};
const lines=over=>roundStatement(incomeStatement(metrics(over)));

test('a month in progress is compared with the same days, a finished one with the whole previous month',()=>{
  assert.deepEqual(view.comparison('2026-12','2026-12-28'),{month:'2026-11',until:'2026-11-28',sameDays:true});
  assert.deepEqual(view.comparison('2027-01','2027-01-01'),{month:'2026-12',until:'2026-12-01',sameDays:true});
  assert.deepEqual(view.comparison('2026-11','2026-12-28'),{month:'2026-10',until:null,sameDays:false});
  // Último día del mes: ya está completo. 30 de diciembre contra noviembre entero.
  assert.deepEqual(view.comparison('2026-12','2026-12-31'),{month:'2026-11',until:null,sameDays:false});
  assert.deepEqual(view.comparison('2026-12','2026-12-30'),{month:'2026-11',until:null,sameDays:true});
  assert.deepEqual(view.comparison('2027-03','2027-03-30'),{month:'2027-02',until:null,sameDays:true});
});

test('months before the first sale and months cut by the plan are left out',()=>{
  const today='2026-12-28';
  assert.deepEqual(view.monthChoices(today,'2026-10',null),['2026-12','2026-11','2026-10']);
  assert.equal(view.monthChoices(today,null,null).length,12);
  assert.equal(view.monthChoices(today,'2024-05',null).length,32);
  // Con 12 meses de historial, diciembre de 2025 se vería desde el 28: no se ofrece.
  assert.equal(view.monthChoices(today,'2024-05','2025-12-28').at(-1),'2026-01');
  assert.equal(view.monthChoices('2026-12-01','2024-05','2025-12-01').at(-1),'2025-12');
  assert.equal(view.noComparison('2026-02','2026-02',null),'first');
  assert.equal(view.noComparison('2026-01','2024-05','2025-12-28'),'plan');
  assert.equal(view.noComparison('2026-12','2026-02','2025-12-28'),null);
  assert.deepEqual(view.spanMonths('2026',today,'2026-10',null),['2026-10','2026-11','2026-12']);
  assert.deepEqual(view.spanMonths('2025',today,'2025-11',null),['2025-11','2025-12']);
  assert.equal(view.spanMonths('12',today,'2024-01',null)[0],'2026-01');
  assert.deepEqual(view.spanYears(today,'2025-11',null),['2026','2025']);
  assert.deepEqual(view.spanMonths('12','2027-01-01','2027-01',null),['2027-01']);
});

test('the total adds what each column shows',()=>{
  const a=lines({revenue:100.4,productCost:30.3,fixedCosts:10}),b=lines({revenue:200.4,productCost:50.3,refundLoss:7,fixedCosts:10}),total=view.sumStatements([a,b]);
  for(const line of total)assert.equal(line.amount,[a,b].reduce((sum,list)=>sum+(list.find(row=>row.key===line.key)?.amount||0),0),line.key);
  assert.equal(total.some(line=>line.key==='refunds'),true);
  assert.equal(total.some(line=>line.key==='additional'),false);
  assert.equal(total[0].key,'revenue');assert.equal(total.at(-1).key,'net');
});

test('what changed names the cost that moved the most',()=>{
  const before={revenue:1000,productCost:200,totalAdSpend:300},story=view.explainChange(lines({revenue:1800,productCost:350,totalAdSpend:1100}),lines(before));
  assert.equal(story.revenue,800);assert.equal(story.profit,-150);
  assert.deepEqual(story.cost,{key:'ads',up:true,difference:800,before:300,now:1100});
  const better=view.explainChange(lines({revenue:2000,productCost:400,totalAdSpend:300}),lines(before));
  assert.equal(better.cost.key,'productCost');assert.equal(better.keptNow,.65);assert.equal(better.keptBefore,.5);
  assert.equal(view.explainChange(lines(before),lines(before)).cost,null);
  assert.equal(view.explainChange(lines(before),lines({})),null,'no sales before: nothing to compare');
});

test('a month with nothing but fixed costs is told apart',()=>{
  assert.equal(view.onlyFixedCosts(lines({fixedCosts:79000})),true);
  assert.equal(view.onlyFixedCosts(lines({fixedCosts:79000,totalAdSpend:5})),false);
  assert.equal(view.onlyFixedCosts(lines({revenue:10,fixedCosts:79000})),false);
  assert.equal(view.onlyFixedCosts(lines({})),false);
});

test('the parts of a line add up to the line',()=>{
  const rows=view.fitDetail([{label:'a',amount:10.4},{label:'b',amount:20.4}],-31);
  assert.deepEqual(rows.map(row=>row.amount),[10,21]);
  // Una diferencia real no se tapa.
  assert.deepEqual(view.fitDetail([{label:'a',amount:10}],50).map(row=>row.amount),[10]);
  const detail=view.statementDetail({...metrics({revenue:100,commissions:12,totalAdSpend:30}),metaAdSpend:20,manualAdSpend:10,meliAdSpend:99,meliAdsComparable:false},[{label:'Tiendanube',orders:2,revenue:100}],[{label:'Mercado Pago',amount:8,estimated:0}],[{name:'Alquiler',amount:5}]);
  assert.deepEqual(detail.revenue,[],'one channel does not open');
  assert.deepEqual(detail.commissions.map(row=>[row.label,row.amount]),[['Mercado Pago',8],['Locales físicos y otras',4]]);
  assert.deepEqual(detail.ads.map(row=>row.label),['Meta Ads','Publicidad cargada a mano']);
  assert.deepEqual(detail.fixed,[{label:'Alquiler',amount:5,own:true}]);
});

test('the Excel has several sheets with real numbers',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'rentia-st-')),path=join(dir,'a.xlsx');
  try{
    writeFileSync(path,xlsxBook([{name:'Resultado',headers:['Concepto','%','Dic'],rows:[['Facturación',{value:1,format:'percent'},{value:2349108,format:'money'}],['Impuestos',null,'Sin cargar']],bold:[0]},{name:'Mes a mes',headers:['Concepto','Total'],rows:[['Neto',{value:-5,format:'money'}]]}]));
    assert.deepEqual(await readSheetNames(path),['Resultado','Mes a mes']);
    assert.deepEqual(await readXlsx(path,{sheet:1}),[['Concepto','%','Dic'],['Facturación',1,2349108],['Impuestos',null,'Sin cargar']]);
    assert.deepEqual((await readXlsx(path,{sheet:'Mes a mes'}))[1],['Neto',-5]);
  }finally{rmSync(dir,{recursive:true,force:true});}
});

test('the printed year has every month, the total and «sin cargar»',()=>{
  const months=['2026-11','2026-12'].map((month,index)=>({month,partial:index===1,lines:lines({revenue:1000*(index+1)})}));
  const html=yearHtml({language:'es',storeName:'A <b>',name:'2026',months,total:view.sumStatements(months.map(item=>item.lines)),taxPending:true,money:value=>`$${value}`,translate:text=>text});
  assert.match(html,/NOV 26<\/th><th>DIC 26 \(EN CURSO\)<\/th><th>TOTAL/);assert.match(html,/<b>\$3000<\/b>/);assert.match(html,/Sin cargar/);assert.match(html,/A &lt;b&gt;/);assert.match(html,/landscape/);
});

test('the landing demo opens the same detail and compares the same days',()=>{
  const now=new Date('2026-12-15T17:30:00Z'),full=demoIncomeMonth('2026-11',now),part=demoIncomeMonth('2026-11',now,'2026-11-15');
  assert.ok(part.metrics.revenue<full.metrics.revenue);
  const extra=demoIncomeDetail('2026-11',now),detail=view.statementDetail(full.metrics,full.channels,extra.commissions,extra.fixed);
  for(const [key,value] of [['commissions',full.metrics.commissions],['ads',full.metrics.totalAdSpend],['fixed',full.metrics.fixedCosts],['revenue',full.metrics.revenue]])
    assert.ok(Math.abs(detail[key].reduce((sum,row)=>sum+row.amount,0)-value)<1,key);
});

test('the route tells the first month, who charged, each fixed cost and what was withheld',async()=>{
  const {pg,driver}=await createTestDatabase();setDatabase(driver);
  const stamp='2026-01-01T00:00:00Z';
  try {
    for(const id of ['s','other','new'])await pg.query("INSERT INTO accounts (user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES ($1,$2,'Owner','Store',$3,$3,$3)",[id,`${id}@example.invalid`,stamp]);
    await pg.query("INSERT INTO store_settings (user_id,shipping_mode,shipping_cost_ars,tax_percent,onboarding_complete,updated_at) VALUES ('s','average',0,0,1,$1)",[stamp]);
    let next=0;
    const order=async(user,at,total,{method='mercado-pago',fee=null,mp=null,withheld=null,status='open',payment='paid'}={})=>pg.query('INSERT INTO orders (user_id,provider,external_order_id,currency,status,payment_status,payment_method,payment_type,source_commission_cost,mp_commission_cost,mp_withheld,total,subtotal,source_created_at,synced_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$12,$13,$13)',[user,'tiendanube',`o${++next}`,'ARS',status,payment,method,'credit_card',fee,mp,withheld,total,at]);
    // 1 de marzo a la 01:00 UTC todavía es 28 de febrero en Argentina.
    await order('s','2026-03-01T01:00:00.000Z',5000,{fee:300});
    await order('s','2026-01-10T12:00:00.000Z',5000,{status:'cancelled'});
    await order('s','2026-11-05T12:00:00.000Z',10000,{mp:900,withheld:150});
    await order('s','2026-11-06T12:00:00.000Z',20000,{method:'pago-nube',fee:1000});
    await order('s','2026-11-29T12:00:00.000Z',7000,{mp:500,withheld:99});
    await order('other','2025-02-05T12:00:00.000Z',10000,{withheld:7777});
    await pg.query("INSERT INTO cost_rules (user_id,category,name,calculation,amount,percentage,enabled,starts_at,created_at,updated_at) VALUES ('s','additional','Alquiler','fixed_monthly',30000,0,1,NULL,$1,$1),('s','additional','Sueldo','fixed_monthly',60000,0,1,'2027-01-01',$1,$1),('s','additional','Bolsas','percentage',0,2,1,NULL,$1,$1)",[stamp]);
    globalThis.__stUser={id:'s',role:'owner',email:'s@example.invalid',clerkUserId:'user_s',name:'Owner',organizationId:null};
    const url='https://rentia.example.invalid/api/finance/statement?start=2026-11-01&end=2026-11-15';
    const response=await endpoint.GET(new Request(url));assert.equal(response.status,200);
    const body=await response.json();
    assert.equal(body.firstMonth,'2026-02');assert.equal(body.visibleFrom,null);
    assert.deepEqual(body.commissions,[{label:'Pago Nube',amount:1000,estimated:0},{label:'Mercado Pago',amount:900,estimated:0}]);
    assert.deepEqual(body.fixed,[{name:'Alquiler',amount:15000}]);
    assert.equal(body.withheld,150);
    // El detalle suma lo mismo que el panel.
    const data=await getDashboardData('s',15,0,{start:'2026-11-01',end:'2026-11-15'});
    const {totals}=await summarizeOrders(data.orders,costSettings(data.settings),data.costRules,15,data.paidTotals,true,new Date('2026-11-16T03:00:00.000Z'));
    assert.equal(totals.commissions,1900);assert.ok(Math.abs(totals.fixed-15000)<.01);
    globalThis.__stUser={...globalThis.__stUser,id:'new'};
    assert.equal((await (await endpoint.GET(new Request(url))).json()).firstMonth,null);
  } finally {setDatabase(null);await pg.close();}
});
