import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';

// Los módulos de lib importan sin extensión ('./rounding'): se resuelven a .ts.
registerHooks({resolve(specifier,context,next){
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
}});
const {incomeStatement,share,lineShare,recentMonths,monthRange,previousMonth}=await import('../lib/income-statement.ts');

test('the income statement ends exactly at the panel profit',()=>{
  const metrics={revenue:1000,refundLoss:20,productCost:350,shipping:80,commissions:40,taxes:60,additional:0,profitBeforeAds:450,totalAdSpend:230,fixedCosts:70,profit:150};
  const lines=incomeStatement(metrics);
  const byKey=Object.fromEntries(lines.map(line=>[line.key,line.amount]));
  assert.equal(byKey.gross,630);
  assert.equal(byKey.beforeAds,450);
  assert.equal(byKey.contribution,220);
  assert.equal(byKey.net,150);
  // Los costos sumados desde la facturación llegan al resultado neto.
  const costs=lines.filter(line=>line.kind==='cost').reduce((sum,line)=>sum+line.amount,0);
  assert.equal(metrics.revenue+costs,byKey.net);
  assert.equal(lines.some(line=>line.key==='additional'),false);
  assert.equal(share(-350,1000),0.35);assert.equal(share(10,0),null);
});

test('result rows keep their sign in the % of revenue, cost rows stay positive',()=>{
  const lines=incomeStatement({revenue:1000,productCost:350,shipping:0,commissions:0,taxes:0,additional:0,profitBeforeAds:650,totalAdSpend:653,fixedCosts:21,profit:-24});
  const byKey=Object.fromEntries(lines.map(line=>[line.key,lineShare(line,1000)]));
  assert.equal(byKey.productCost,0.35);
  assert.equal(byKey.ads,0.653);
  assert.ok(Math.abs(byKey.contribution-(-0.003))<1e-9);
  assert.equal(byKey.net,-0.024);
  assert.equal(byKey.gross,0.65);
  assert.equal(lineShare({amount:-5,kind:'total'},0),null);
});

test('months to choose and their date ranges, never past today',()=>{
  assert.deepEqual(recentMonths('2026-02',3),['2026-02','2026-01','2025-12']);
  assert.deepEqual(monthRange('2026-11','2026-11-21'),{start:'2026-11-01',end:'2026-11-21'});
  assert.deepEqual(monthRange('2026-10','2026-11-21'),{start:'2026-10-01',end:'2026-10-31'});
  assert.equal(previousMonth('2026-01'),'2025-12');
});
