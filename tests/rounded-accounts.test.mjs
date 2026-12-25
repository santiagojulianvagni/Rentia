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
const {roundAccount,roundMinus,roundTotals,roundInto}=await import('../lib/rounding.ts');
const {orderAccount}=await import('../lib/order-row-view.ts');
const {incomeStatement,roundStatement}=await import('../lib/income-statement.ts');

// Números al azar pero siempre los mismos, para que la prueba sea repetible.
let seed=7;
const random=()=>{seed=(seed*16807)%2147483647;return seed/2147483647;};
const cents=max=>Math.round(random()*max*100)/100;
const sum=values=>values.reduce((total,value)=>total+value,0);
// En pesos se ve 1; con el panel en dólares se ve 0,01 dólares (acá, a 1.487,5 pesos por dólar).
const DOLLAR=1487.5,shown=(value,unit)=>Math.round(value/unit);

for(const [name,unit] of [['pesos',1],['dólares',.01*DOLLAR]])test(`every sale adds up on screen (${name})`,()=>{
  for(let index=0;index<3000;index++){
    const costs={product_cost:random()<.1?0:cents(30000),shipping_cost:random()<.3?0:cents(9000),commission_cost:cents(8000),tax_cost:random()*3000,additional_cost:random()<.5?0:random()*1500};
    const total=cents(60000),profit=total-sum(Object.values(costs)),ads=random()*20000;
    const order={total,...costs,profit},view=orderAccount(order,ads,unit),see=value=>shown(value,unit);
    const lines=[view.product,view.shipping,view.commission,view.tax,view.additional];
    assert.equal(see(total)-sum(lines.map(see)),see(view.before),'venta − costos = antes de publicidad');
    assert.equal(see(total)-see(view.costs),see(view.before),'la fila dice lo mismo que el detalle');
    assert.equal(see(view.before)-see(view.ads),see(view.final),'antes − publicidad = final');
    assert.equal(see(view.before),Math.round(Number((profit/unit).toFixed(4))),'la ganancia no se toca');
    Object.values(costs).forEach((value,at)=>assert.ok(Math.abs(lines[at]-value)<=unit+1e-6,'ningún costo se corre más de lo mínimo'));
  }
});

test('a cost in zero stays in zero and missing data is not hidden',()=>{
  assert.deepEqual(roundAccount(1000.5,[400.3,0,100.1],500.1).costs,[401,0,100]);
  // Faltan 200 que nadie explica: cada número se redondea por su lado.
  assert.deepEqual(roundAccount(1000,[300.4],500),{start:1000,costs:[300],result:500});
  assert.ok(!Object.is(roundMinus(0,0).minus,-0));
});

test('the ad share looks the same in every sale',()=>{
  for(const before of [100.2,350.5,-40.7])assert.equal(roundMinus(before,55.4).minus,55);
  assert.deepEqual(roundMinus(100.4,55.4),{before:100,minus:55,result:45});
});

test('a shared cost looks the same in both columns and each one still adds up',()=>{
  let same=0;
  for(let index=0;index<3000;index++){
    const price=cents(90000)+5000,costs=[price*.1345,1115.3,7480.45,price*.03,price*.006,17250.45],profit=price-sum(costs),steady=[false,true,true,false,false,true];
    const view=roundAccount(price,costs,profit,1,steady);
    assert.equal(view.start-sum(view.costs),view.result);
    assert.equal(view.result,Math.round(Number(profit.toFixed(4))));
    view.costs.forEach((value,at)=>assert.ok(Math.abs(value-costs[at])<=1+1e-6));
    if(view.costs[1]===1115&&view.costs[2]===7480&&view.costs[5]===17250)same++;
  }
  assert.ok(same>2000,`iguales en ${same} de 3000`);
});

test('the period totals keep the same profits as the dashboard',()=>{
  for(let index=0;index<3000;index++){
    const before=cents(3e6)-5e5,ads=random()*2e6,view=roundTotals(before,ads);
    assert.equal(view.before-view.minus,view.result);
    assert.equal(view.result,Math.round(Number((before-ads).toFixed(4))));
    assert.equal(view.before,Math.round(Number(before.toFixed(4))));
  }
  assert.equal(roundTotals(500.4,0).minus,0);
});

test('product lines add up to the products total already shown',()=>{
  assert.deepEqual(roundInto([50.2,50.2],101),[51,50]);
  assert.deepEqual(roundInto([1500],1500),[1500]);
});

for(const [name,unit] of [['pesos',1],['dólares',.01*DOLLAR]])test(`the monthly statement adds up on screen (${name})`,()=>{
  for(let index=0;index<2000;index++){
    const m={revenue:cents(5e6),refundLoss:random()<.5?0:cents(9000),productCost:cents(1e6),shipping:cents(3e5),commissions:cents(4e5),taxes:random()*1e5,additional:random()<.5?0:random()*5e4,totalAdSpend:random()*2e6,fixedCosts:random()<.3?0:cents(4e5)};
    m.profitBeforeAds=m.revenue-m.refundLoss-m.productCost-m.shipping-m.commissions-m.taxes-m.additional;m.profit=m.profitBeforeAds-m.totalAdSpend-m.fixedCosts;
    const source=incomeStatement(m),lines=roundStatement(source,unit),of=key=>shown(lines.find(line=>line.key===key)?.amount||0,unit);
    assert.equal(of('revenue')+of('refunds')+of('productCost'),of('gross'));
    assert.equal(of('gross')+of('shipping')+of('commissions')+of('taxes')+of('additional'),of('beforeAds'));
    assert.equal(of('beforeAds')+of('ads'),of('contribution'));
    assert.equal(of('contribution')+of('fixed'),of('net'));
    assert.equal(of('net'),Math.round(Number((m.profit/unit).toFixed(4))),'el neto es la ganancia del panel');
    lines.forEach((line,at)=>assert.ok(Math.abs(line.amount-source[at].amount)<=unit+1e-6));
  }
});
