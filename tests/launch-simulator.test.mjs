import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';

registerHooks({resolve(specifier,context,next){
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
}});
const sim=await import('../lib/launch-simulator.ts'),{channelRates,simulateLaunch,priceForMargin}=sim;
const labels=await import('../lib/plain-labels.ts');

// Canal con 100 órdenes: comisiones 10 %, impuestos 5 %, envío promedio $ 2.000, margen 30 %.
const rates=channelRates({orders:100,revenue:1000000,commissions:100000,taxes:50000,additional:0,shipping:200000,profitBeforeAds:300000});

test('the simulator uses the real rates of the channel',()=>{
  assert.deepEqual(rates,{commissionRate:0.1,taxRate:0.05,otherRate:0,shippingPerOrder:2000,marginBeforeAds:0.3,orders:100});
  assert.equal(channelRates({orders:0,revenue:0}),null);
});

test('profit per sale, maximum ad cost and break-even ROAS of a new product',()=>{
  const result=simulateLaunch({price:20000,unitCost:8000,discount:0,freeShipping:true,installmentSurcharge:0},rates);
  // 20.000 − 8.000 − 2.000 (comisión) − 1.000 (impuestos) − 2.000 (envío) = 7.000.
  assert.equal(result.profit,7000);
  assert.equal(result.margin,0.35);
  assert.equal(result.maxCpa,7000);
  assert.ok(Math.abs(result.breakEvenRoas-20000/7000)<1e-9);
  assert.ok(Math.abs(result.vsAverage-0.05)<1e-9);
  const discounted=simulateLaunch({price:20000,unitCost:8000,discount:10,freeShipping:false,installmentSurcharge:5},rates);
  // 18.000 − 8.000 − 1.800 − 900 (cuotas) − 900 = 6.400.
  assert.equal(discounted.price,18000);assert.equal(discounted.profit,6400);
  assert.ok(discounted.lines.some(line=>line.key==='installments'));
  assert.ok(!discounted.lines.some(line=>line.key==='shipping'));
});

test('the price needed for a target margin',()=>{
  const input={price:20000,unitCost:8000,discount:0,freeShipping:true,installmentSurcharge:0};
  const price=priceForMargin(0.4,input,rates);
  // (8.000 + 2.000) / (1 − 0,15 − 0,40) = 22.222 → se redondea a 22.300.
  assert.equal(price,22300);
  assert.ok(simulateLaunch({...input,price},rates).margin>=0.4);
  assert.equal(priceForMargin(0.9,input,rates),null);
});

// ── Mercado Libre, cuotas, publicidad, lanzamiento y cambio de precio ─────────────────────────
const close=(actual,expected,message='')=>assert.ok(Math.abs(actual-expected)<1e-6,`${message} ${actual} != ${expected}`);
const base={price:20000,unitCost:8000,discount:0,freeShipping:true,installmentSurcharge:0};
// Tarifa de ejemplo: 15 %; por debajo de 33.000 hay costo fijo y no hay envío; desde ahí, envío obligatorio de 6.000.
const tariff=price=>price>=33000?{price,saleFee:price*0.15,percentage:15,fixedFee:0,freeShipping:true,mandatoryFree:true,shipping:6000,shippingKnown:true,billableWeight:1}
  :{price,saleFee:price*0.15+2000,percentage:15,fixedFee:2000,freeShipping:false,mandatoryFree:false,shipping:0,shippingKnown:true,billableWeight:1};

test('Mercado Libre uses the official fee of a similar listing, not the store averages',()=>{
  const result=sim.simulateMeliLaunch(base,tariff(20000),{taxRate:0.05,otherRate:0,marginBeforeAds:null});
  // 20.000 − 8.000 − 3.000 − 2.000 (fijo) − 1.000 (impuestos) = 6.000.
  close(result.profit,6000);assert.equal(result.lines.find(line=>line.key==='commission').label,'Cargo por venta (15 %)');
  assert.ok(!result.lines.some(line=>line.key==='shipping'));assert.equal(result.vsAverage,null);
  close(result.lines.reduce((sum,line)=>sum+line.amount,result.price),result.profit);
});

test('the Mercado Libre price for a margin follows the fee of that price',async()=>{
  const rates={taxRate:0,otherRate:0},quote=async price=>tariff(price);
  // Sin envío: (8.000 + 2.000) / (1 − 0,15 − 0,40) = 22.222 → 22.300.
  assert.equal(await sim.meliPriceForMargin(0.4,base,rates,tariff(50000),quote),22300,'arranca con la tarifa cara y encuentra el precio bajo');
  // Con costo 16.000 el precio cruza los 33.000: (16.000 + 6.000) / 0,45 = 48.889 → 48.900.
  const price=await sim.meliPriceForMargin(0.4,{...base,unitCost:16000},rates,tariff(20000),quote);
  assert.equal(price,48900);assert.ok(sim.simulateMeliLaunch({...base,unitCost:16000,price},tariff(price),{...rates,marginBeforeAds:null}).margin>=0.4);
  assert.equal(await sim.meliPriceForMargin(0.9,base,rates,tariff(20000),quote),null);
});

test('ads are subtracted from each sale and the store average depends on the channel',()=>{
  const result=sim.simulateLaunch({...base,adCost:9000},rates);
  assert.equal(result.profit,7000);assert.equal(result.profitAfterAds,-2000);close(result.marginAfterAds,-0.1);assert.equal(result.maxCpa,7000);
  // Precio para ganar 20 % después de pagar 9.000 de publicidad: (8.000 + 2.000 + 9.000) / 0,65.
  assert.equal(sim.priceForMargin(0.2,{...base,adCost:9000},rates),29300);
  const channels=[{provider:'tiendanube',orders:38},{provider:'directa_whatsapp',orders:2},{provider:'mercadolibre',orders:10},{provider:'directa_local_1',orders:50}],metrics={totalAdSpend:500_000,meliAdSpend:100_000};
  assert.equal(sim.adCostPerSale('tiendanube',metrics,channels),10_000);assert.equal(sim.adCostPerSale('mercadolibre',metrics,channels),10_000);
  assert.equal(sim.adCostPerSale('directa_local_1',metrics,channels),0);assert.equal(sim.adCostPerSale('mercadolibre',metrics,channels.slice(0,2)),0);
});

test('payment options come from what each way of paying really cost',()=>{
  const line=(kind,installments,knownOrders,knownSales,fee,channel='tiendanube')=>({channel,kind,installments,knownOrders,knownSales,fee});
  const options=sim.payOptions([line('credit',6,3,300_000,72_000),line('credit',6,1,100_000,24_000),line('debit',1,4,400_000,28_000),line('credit',1,4,400_000,32_000),line('transfer',1,5,500_000,6_000),line('credit',null,2,1e5,1e4),line('credit',3,0,0,0),line('credit',12,9,1e6,3e5,'mercadolibre')],'tiendanube');
  assert.deepEqual(options.map(row=>[row.key,row.label,Math.round(row.rate*1000)/1000,row.orders]),[['transfer','Transferencia o efectivo',0.012,5],['1','1 pago',0.075,8],['6','6 cuotas',0.24,4]]);
});

test('a channel with one sale never wins the comparison',()=>{
  const row=(provider,profit,reliable)=>({provider,profit,reliable});
  assert.equal(sim.bestChannel([row('directa_whatsapp',9000,false),row('tiendanube',5000,true),row('mercadolibre',3000,true)]),'tiendanube');
  assert.equal(sim.bestChannel([row('directa_whatsapp',9000,false),row('tiendanube',5000,true)]),null);
});

test('launch plan: units to get the investment back',()=>{
  // 100 unidades a 7.000 + 200.000 de gastos = 900.000; cada venta devuelve 11.000 + 7.000.
  assert.deepEqual(sim.launchPlan({units:100,extra:200_000},7_000,11_000),{investment:900_000,recover:50,total:900_000});
  assert.equal(sim.launchPlan({units:100,extra:200_000},7_000,500).recover,null,'ni vendiendo todo');
  assert.equal(sim.launchPlan({units:100,extra:0},7_000,-7_000).recover,null);assert.equal(sim.launchPlan({units:0,extra:0},7_000,1).recover,null);
});

test('changing a price: how many sales match the same profit',()=>{
  const up=sim.salesToMatch(8_000,10_000,82);assert.equal(up.kind,'fewer');close(up.percent,0.2);assert.equal(up.units,66);
  const down=sim.salesToMatch(10_000,8_000,82);assert.equal(down.kind,'more');close(down.percent,0.25);assert.equal(down.units,103);
  assert.equal(sim.salesToMatch(10_000,10_000,82),null);assert.equal(sim.salesToMatch(-1,5,82),null);assert.equal(sim.salesToMatch(5_000,-5,82),null);assert.equal(sim.salesToMatch(1000,2000,0).units,null);
});

test('typed amounts: dots and commas, with or without cents',()=>{
  for(const [text,value] of [['51.802,4',51802.4],['51802.4',51802.4],['51802,40',51802.4],['51.802',51802],['1.250.000',1250000],['12.5',12.5],['12,5',12.5],['$ 9.999',9999],['',0]])assert.equal(labels.amountFromText(text),value,text);
  for(const value of [51802.4,12.5,59796,0.35])assert.equal(labels.amountFromText(labels.priceInputText(value)),value);
});

test('the usual order may carry several units: one shipping and one ad cost for all of them',()=>{
  assert.equal(sim.usualUnits({orders:40,revenue:3546550},54999),2);
  assert.equal(sim.usualUnits({orders:40,revenue:3546550},88000),null);assert.equal(sim.usualUnits({orders:40,revenue:3546550},100),null);
  assert.equal(sim.usualUnits({orders:4,revenue:400000},50000),null,'pocas ventas');assert.equal(sim.usualUnits(null,50000),null);
});
