import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';

// Medios de pago (lib/payment-costs.ts): cómo se clasifica cada orden, la plata de cada fila y la prueba
// del descuento por transferencia con su descuento de equilibrio.
registerHooks({resolve(specifier,context,next){
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
}});
const pc=await import('../lib/payment-costs.ts');
const ps=await import('../lib/payment-story.ts');
const {calculateOrderCosts}=await import('../lib/cost-engine.ts');

const close=(actual,expected,message='',eps=1e-6)=>assert.ok(Math.abs(actual-expected)<eps,`${message} ${actual} != ${expected}`);
const order=(over={})=>({provider:'tiendanube',paymentMethod:'pago-nube',paymentType:'credit_card',installments:1,total:10000,productCost:4000,shipping:1000,taxes:300,commission:700,commissionSource:'Tiendanube · cargo informado',productCostMissing:false,...over});

test('kind, processor and installments come from what the platform reported',()=>{
  assert.equal(pc.paymentKind('credit_card','pago-nube'),'credit');
  assert.equal(pc.paymentKind('custom','Transferencia bancaria'),'transfer');
  assert.equal(pc.paymentKind(null,'Efectivo'),'cash');
  assert.equal(pc.paymentKind('ticket','mercadolibre'),'voucher');
  assert.equal(pc.paymentKind('account_money','mercadolibre'),'account');
  assert.equal(pc.paymentKind(null,'Tarjeta'),'card');
  assert.equal(pc.paymentKind(null,'pago-nube'),'unknown');
  assert.equal(pc.paymentKind(null,'mercado_pago'),'unknown');
  assert.equal(pc.paymentKind(null,'payu'),'other');
  assert.equal(pc.paymentKind(null,null),'unknown');
  assert.equal(pc.paymentProcessor('tiendanube','pago-nube'),'Pago Nube');
  assert.equal(pc.paymentProcessor('shopify','mercado_pago'),'Mercado Pago');
  assert.equal(pc.paymentProcessor('mercadolibre','mercadolibre'),'Mercado Libre');
  assert.equal(pc.paymentProcessor('directa_whatsapp','Transferencia'),null);
  assert.equal(pc.paymentProcessor('tiendanube','offline'),null);
  assert.equal(pc.paymentProcessor('tiendanube','payu'),'Payu');
  // Transferencia, efectivo, dinero en cuenta y débito son 1 pago; el resto, lo informado o sin dato.
  assert.equal(pc.paymentInstallments('transfer',null),1);
  assert.equal(pc.paymentInstallments('debit',null),1);
  assert.equal(pc.paymentInstallments('credit',6),6);
  assert.equal(pc.paymentInstallments('credit',null),null);
  assert.equal(pc.paymentInstallments('credit',0),null);
  assert.equal(pc.paymentChannel('directa_instagram'),'directa');
});

test('fee status: real, estimated, direct without fee, or missing (never invented)',()=>{
  assert.equal(pc.feeStatus('Tiendanube · cargo informado','credit','Pago Nube'),'real');
  assert.equal(pc.feeStatus('Costo exacto · cargado por la tienda','transfer',null),'real');
  assert.equal(pc.feeStatus('Pago Nube · calculada con tarifa pública','credit','Pago Nube'),'estimated');
  assert.equal(pc.feeStatus('Mercado Pago 6%','unknown','Mercado Pago'),'estimated');
  assert.equal(pc.feeStatus('Promedio general','credit','Pago Nube'),'estimated');
  assert.equal(pc.feeStatus('Sin costo de pago informado','transfer',null),'direct');
  assert.equal(pc.feeStatus('Sin costo de pago informado','cash',null),'direct');
  // El % general de comisión es un promedio para todas las ventas: no le pone comisión a la transferencia o el efectivo directos.
  assert.equal(pc.feeStatus('Promedio general','transfer',null),'direct');
  assert.equal(pc.feeStatus('Promedio general','cash',null),'direct');
  assert.equal(pc.feeStatus('Promedio general','transfer','Pago Nube'),'estimated');
  assert.equal(pc.feeStatus('Promedio general','unknown',null),'estimated');
  assert.equal(pc.feeStatus('Transferencias 1%','transfer',null),'estimated','una regla cargada para ese medio sí cuenta');
  assert.equal(pc.feeStatus('Sin costo de pago informado','transfer','Pago Nube'),'missing');
  assert.equal(pc.feeStatus('Sin costo de pago informado','credit','Pago Nube'),'missing');
  assert.equal(pc.feeStatus('Mercado Libre · cargo pendiente','credit','Mercado Libre'),'missing');
});

test('lines add up sales, fee and what is left only with known fees',()=>{
  const lines=pc.groupPaymentOrders([
    order(),
    order({total:20000,productCost:8000,shipping:1000,taxes:600,commission:1500}),
    order({installments:6,total:30000,productCost:12000,shipping:1000,taxes:900,commission:4800}),
    order({installments:6,total:5000,commission:0,commissionSource:'Sin costo de pago informado',productCostMissing:true}),
    order({paymentMethod:'Transferencia bancaria',paymentType:null,installments:null,total:15000,productCost:6000,shipping:1000,taxes:450,commission:0,commissionSource:'Sin costo de pago informado'}),
    order({total:0}),
  ]);
  assert.equal(lines.length,3);
  const one=lines.find(line=>line.kind==='credit'&&line.installments===1);
  assert.deepEqual({orders:one.orders,sales:one.sales,fee:one.fee,keep:one.keep,realOrders:one.realOrders},{orders:2,sales:30000,fee:2200,keep:30000-12000-2000-900-2200,realOrders:2});
  const six=lines.find(line=>line.installments===6);
  assert.deepEqual({orders:six.orders,known:six.knownOrders,sales:six.sales,knownSales:six.knownSales,fee:six.fee,missing:six.missingOrders,missingSales:six.missingSales,productMissing:six.productCostMissing},{orders:2,known:1,sales:35000,knownSales:30000,fee:4800,missing:1,missingSales:5000,productMissing:1});
  close(six.keep,30000-12000-1000-900-4800);
  const transfer=lines.find(line=>line.kind==='transfer');
  assert.deepEqual({installments:transfer.installments,fee:transfer.fee,known:transfer.knownOrders,processor:transfer.processor},{installments:1,fee:0,known:1,processor:null});
});

test('tables by method and by installments keep the same totals and rates',()=>{
  const lines=pc.groupPaymentOrders([
    order(),order({installments:3,commission:1200}),
    order({paymentType:'debit_card',installments:null,commission:200}),
    order({paymentMethod:'Transferencia',paymentType:null,installments:null,commission:0,commissionSource:'Sin costo de pago informado'}),
    order({provider:'mercadolibre',paymentMethod:'mercadolibre',paymentType:'credit_card',installments:3,commission:2500,commissionSource:'Mercado Libre · tarifa de venta informada'}),
    order({provider:'shopify',paymentMethod:'mercado_pago',paymentType:null,installments:null,commission:600,commissionSource:'Mercado Pago'}),
  ]);
  const medio=pc.paymentTable(lines,{channel:'tiendanube',by:'medio'});
  const cuotas=pc.paymentTable(lines,{channel:'tiendanube',by:'cuotas'});
  assert.deepEqual(medio.rows.map(row=>row.label),['Tarjeta de crédito','Tarjeta de débito','Transferencia']);
  assert.equal(medio.rows[0].note,'por Pago Nube');
  assert.equal(medio.rows[0].orders,2);close(medio.rows[0].feeRate,1900/20000);
  assert.deepEqual(cuotas.rows.map(row=>row.label),['1 pago','3 cuotas']);
  for(const field of ['orders','sales','fee','keep'])assert.equal(medio.total[field],cuotas.total[field],field);
  assert.equal(medio.total.sales,40000);close(medio.total.feeRate,2100/40000);
  close(medio.rows.reduce((sum,row)=>sum+row.share,0),1);
  // Shopify sin tipo ni cuotas: fila por procesador y cuotas "sin dato".
  const shop=pc.paymentTable(lines,{channel:'shopify',by:'cuotas'});
  assert.equal(shop.rows[0].label,'Sin dato de cuotas');
  assert.equal(pc.paymentTable(lines,{channel:'shopify',by:'medio'}).rows[0].label,'Mercado Pago');
  // Con todos los canales, las cuotas de Mercado Libre van aparte.
  const all=pc.paymentTable(lines,{channel:null,by:'cuotas'});
  assert.ok(all.rows.some(row=>row.label==='3 cuotas'&&row.note==='en Mercado Libre'));
  const channels=pc.paymentChannels(lines);
  assert.deepEqual(channels.map(item=>item.channel),['tiendanube','mercadolibre','shopify']);
  assert.equal(channels.find(item=>item.channel==='shopify').installmentsMissing,1);
});

test('a row without any known fee shows no rate instead of 0 %',()=>{
  const lines=pc.groupPaymentOrders([order({commission:0,commissionSource:'Sin costo de pago informado'})]);
  const {rows,total}=pc.paymentTable(lines,{channel:'tiendanube',by:'medio'});
  assert.equal(rows[0].feeRate,null);assert.equal(rows[0].keepRate,null);assert.equal(total.feeRate,null);
  assert.deepEqual(pc.paymentInsights(lines,'tiendanube').map(item=>item.kind),['missing']);
});

test('transfer discount: break-even leaves the same profit and the existing transfers pay the discount too',()=>{
  // Con comisión: $ 1.000.000 al 8 %; transferencia: $ 200.000 al 1 %; impuestos 3 %.
  const input={feeSales:1_000_000,feeRate:0.08,transferSales:200_000,transferFeeRate:0.01,taxRate:0.03};
  const k=1-0.01-0.03;
  const result=pc.transferDiscountResult(input,{discount:0.05,share:0.2});
  close(result.moved,200_000);
  close(result.gainFromMoved,200_000*(0.95*k-(1-0.08-0.03)),'moved',0.01);
  close(result.costOnExisting,200_000*0.05*k,'existing',0.01);
  close(result.net,result.gainFromMoved-result.costOnExisting,'net',0.011);
  // d* = s·C·(fc−ft) / (k·(s·C+T))
  const expected=0.2*1_000_000*(0.08-0.01)/(k*(0.2*1_000_000+200_000));
  close(result.breakEven,expected);
  // Al descuento de equilibrio la ganancia no cambia; un poco más, perdés; un poco menos, ganás.
  close(pc.transferDiscountResult(input,{discount:expected,share:0.2}).net,0,'equilibrio',0.02);
  assert.ok(pc.transferDiscountResult(input,{discount:expected+0.005,share:0.2}).net<0);
  assert.ok(pc.transferDiscountResult(input,{discount:expected-0.005,share:0.2}).net>0);
  // Sin transferencias previas: (fc−ft)/(1−ft−t), sin importar cuántos se pasan.
  close(pc.transferBreakEven({...input,transferSales:0},0.3),(0.08-0.01)/k);
  // Si la transferencia no es más barata, cualquier descuento pierde.
  assert.equal(pc.transferBreakEven({...input,feeRate:0.01},0.2),0);
  assert.equal(pc.transferBreakEven({...input,feeSales:0,transferSales:0},0.2),null);
  // Nadie se pasa: solo cuesta el descuento a los que ya pagaban por transferencia.
  const nobody=pc.transferDiscountResult(input,{discount:0.1,share:0});
  close(nobody.net,-200_000*0.1*k,'',0.01);assert.equal(nobody.breakEven,null,'si nadie se pasa no hay equilibrio que mostrar');
  assert.equal(pc.transferBreakEven({...input,feeRate:0.01},0),null);
  // Valores fuera de rango se acotan a 0–100 %.
  assert.equal(pc.transferDiscountResult(input,{discount:-1,share:2}).moved,1_000_000);
});

test('transfer base uses the channel mix, real transfer fee or the saved one, and skips Mercado Libre',()=>{
  const lines=pc.groupPaymentOrders([
    order({commission:800}),order({paymentType:'debit_card',installments:null,commission:200}),
    order({paymentMethod:'Transferencia',paymentType:null,installments:null,total:5000,taxes:150,commission:0,commissionSource:'Sin costo de pago informado'}),
    order({paymentMethod:'Efectivo',paymentType:null,installments:null,commission:0,commissionSource:'Sin costo de pago informado'}),
    order({commission:0,commissionSource:'Sin costo de pago informado'}),
    order({provider:'mercadolibre',paymentMethod:'mercadolibre',commission:3000,commissionSource:'Mercado Libre · tarifa de venta informada'}),
  ]);
  const base=pc.transferBase(lines,'tiendanube',0.02);
  assert.equal(base.feeSales,20000);close(base.feeRate,1000/20000);
  assert.equal(base.transferSales,5000);assert.equal(base.transferRateKnown,true);assert.equal(base.transferFeeRate,0);
  close(base.taxRate,(300+300+150+300)/35000);
  const noTransfers=pc.transferBase(pc.groupPaymentOrders([order()]),'tiendanube',0.015);
  assert.equal(noTransfers.transferRateKnown,false);assert.equal(noTransfers.transferFeeRate,0.015);
  assert.equal(pc.transferBase(lines,'mercadolibre',null).feeSales,0);
});

test('insights: losing rows and cheapest method, only with enough real sales',()=>{
  const wire=order({paymentMethod:'Transferencia',paymentType:null,installments:null,commission:0,commissionSource:'Sin costo de pago informado'});
  const lines=(times,over={})=>pc.groupPaymentOrders([...Array(5).fill(order({commission:600,...over})),...Array(times).fill(wire),order({paymentType:'debit_card',installments:null,total:3000,productCost:2500,shipping:1000,taxes:90,commission:100})]);
  const insights=pc.paymentInsights(lines(5),'tiendanube');
  const negative=insights.find(item=>item.kind==='negative');
  assert.equal(negative.label,'Tarjeta de débito por Pago Nube');close(negative.amount,3000-2500-1000-90-100);
  const cheapest=insights.find(item=>item.kind==='cheapest');
  assert.equal(cheapest.label,'Transferencia');assert.equal(cheapest.rate,0);assert.equal(cheapest.total,11);
  assert.equal(pc.paymentInsights(lines(4),'tiendanube').some(item=>item.kind==='cheapest'),false,'con cuatro ventas no se saca una conclusión');
  assert.equal(pc.paymentInsights(lines(5,{commissionSource:'Promedio general'}),'tiendanube').some(item=>item.kind==='cheapest'),false,'con comisiones estimadas tampoco');
});

test('installments: what they cost in money against one payment with the same processor',()=>{
  const mp=over=>order({paymentMethod:'mercadopago',...over});
  const cost=ps.installmentCost(pc.groupPaymentOrders([order({commission:600}),order({commission:800}),order({installments:3,total:20000,taxes:600,commission:3400}),order({installments:6,commission:2400}),
    mp({commission:800}),mp({installments:6,commission:820}),order({provider:'shopify',paymentMethod:'payu',installments:3,commission:900})]),null);
  close(cost.extra,20000*0.10+10000*0.17);assert.equal(cost.orders,2);assert.equal(cost.sales,30000);
  assert.deepEqual(cost.plans.map(plan=>[plan.processor,plan.installments,plan.paidByBuyer]),[['Pago Nube',3,false],['Pago Nube',6,false],['Mercado Pago',6,true]]);
  assert.deepEqual(cost.withoutBase,['Payu']);
  // Con ese aumento, una venta en 6 cuotas deja lo mismo que en 1 pago.
  const six=cost.plans[1];close((1+six.priceUp)*(1-0.24-0.03),1-0.07-0.03);
  assert.equal(ps.installmentCost(pc.groupPaymentOrders([order()]),null),null);
});

test('processors: the same payment charged by two gateways, without Mercado Libre and with how long the money takes',()=>{
  const mp=over=>order({paymentMethod:'mercadopago',releaseDays:0,...over}),meli=order({provider:'mercadolibre',paymentMethod:'mercadolibre',commission:2500,commissionSource:'Mercado Libre · tarifa de venta informada'});
  const lines=pc.groupPaymentOrders([...Array(5).fill(order({commission:700})),...Array(5).fill(mp({commission:850})),mp({installments:3,commission:850}),order({installments:3,commission:1700}),meli]);
  const result=ps.compareProcessors(lines,null);
  assert.deepEqual(result.processors.map(item=>[item.processor,item.orders,item.releaseDays]),[['Pago Nube',6,null],['Mercado Pago',6,0]]);
  const [one,three]=result.rows;
  assert.equal(one.label,'Tarjeta de crédito en 1 pago');assert.equal(one.cheapest,'Pago Nube');close(one.saving,50000*0.015);assert.equal(one.few,false);
  assert.equal(three.cheapest,'Mercado Pago');assert.equal(three.few,true);
  assert.equal(result.best,'Pago Nube');close(result.saving,750);
  assert.equal(ps.compareProcessors(pc.groupPaymentOrders([order(),meli]),null),null);
});

test('fee story: share of sales, change against the previous period and the method that explains it',()=>{
  const six=order({installments:6,commission:2400}),one=order({commission:700});
  const now=pc.groupPaymentOrders([...Array(5).fill(one),...Array(5).fill(six)]),before=pc.groupPaymentOrders([...Array(9).fill(one),six]);
  const story=ps.feeStory(now,before,'tiendanube');
  close(story.rate,0.155);close(story.before,0.087);assert.equal(story.few,false);
  assert.equal(story.cause.name,'Tarjeta de crédito en 6 cuotas por Pago Nube');assert.equal(story.cause.by,'share');close(story.cause.shareNow,0.5);close(story.cause.shareBefore,0.1);
  const dearer=ps.feeStory(pc.groupPaymentOrders(Array(5).fill(order({commission:900,commissionSource:'Pago Nube · calculada con lo que ya te cobró'}))),pc.groupPaymentOrders(Array(5).fill(one)),null);
  assert.equal(dearer.cause.by,'rate');assert.equal(dearer.estimatedOrders,5);close(dearer.estimatedFee,4500);
  assert.equal(ps.feeStory(pc.groupPaymentOrders([one]),before,null).few,true);
  assert.equal(ps.feeStory(now,null,null).before,null);assert.equal(ps.feeStory([],before,null),null);
});

test('Mercado Pago completes how each sale was paid, without touching what the store already detailed',()=>{
  const sale=order({paymentMethod:'mercadopago',paymentType:null,installments:1}),detail=over=>({method:'visa',type:null,installments:null,releaseDays:10,...over});
  const line=(over,from=sale)=>pc.groupPaymentOrders([pc.withMercadoPago(from,detail(over))])[0];
  assert.deepEqual([line({}).kind,line({}).installments],['credit',null],'sin las cuotas no se inventan');
  assert.deepEqual([line({installments:6}).installments,line({installments:6}).releaseDays],[6,10]);
  assert.equal(line({method:'debvisa'}).kind,'debit');assert.equal(line({method:'account_money'}).kind,'account');assert.equal(line({method:'pagofacil'}).kind,'voucher');
  assert.equal(line({method:'consumer_credits',type:'digital_currency'}).kind,'credits');assert.equal(line({method:'otra'}).kind,'unknown');
  assert.equal(line({method:'debvisa'},order({paymentMethod:'mercadopago'})).kind,'credit');
  assert.equal(pc.withMercadoPago(sale,undefined),sale);
});

test('all channels together: one row per channel and the new sales a discount would need',()=>{
  const lines=pc.groupPaymentOrders([order(),order({provider:'mercadolibre',paymentMethod:'mercadolibre',commission:2500,commissionSource:'Mercado Libre · tarifa de venta informada'})]);
  const table=pc.paymentTable(lines,{channel:null,by:'canal'});
  assert.deepEqual(table.rows.map(row=>row.label).sort(),['Mercado Libre','Tiendanube']);assert.equal(table.total.fee,3200);
  assert.equal(pc.transferBase(lines,null,0.01).feeSales,10000,'Mercado Libre no cuenta para el descuento');
  const input={feeSales:100_000,feeRate:0.08,transferSales:0,transferFeeRate:0.01,taxRate:0,costRate:0.5,ticket:10_000};
  const result=pc.transferDiscountResult(input,{discount:0.2,share:0.5});
  // Pierde 50.000 × (0,92 − 0,8 × 0,99) = 6.400; cada venta nueva deja 10.000 × (0,792 − 0,5) = 2.920.
  close(result.net,-6400);assert.equal(result.newSales,3);
  assert.equal(pc.transferDiscountResult(input,{discount:0.05,share:0.5}).newSales,0);
  assert.equal(pc.transferDiscountResult({...input,costRate:0.9},{discount:0.2,share:0.5}).newSales,null);
});

test('a waiting Pago Nube sale is estimated with what the store was already charged for that plan',()=>{
  const settings={shipping_cost_ars:0,shipping_mode:'average',commission_percent:10,tax_percent:0,tiendanube_plan_name:'Plan Esencial',pago_nube_payout_days:14,pago_nube_learned:[{type:'credit',installments:3,rate:0.19,orders:4},{type:'transfer',installments:1,rate:0.012,orders:2}]};
  const cost=over=>calculateOrderCosts({provider:'tiendanube',total:10000,payment_method:'pago-nube',payment_type:'credit_card',payment_installments:3,source_created_at:'2026-12-10T15:00:00.000Z',...over},settings,[]);
  assert.deepEqual([cost({}).commissions,cost({}).commissionSource],[1900,'Pago Nube · calculada con lo que ya te cobró']);
  assert.equal(cost({payment_type:'transfer',payment_installments:null}).commissions,120);
  assert.equal(cost({source_commission_cost:1650}).commissions,1650);assert.equal(cost({manual_commission_cost:5}).commissions,5);
  assert.equal(cost({payment_installments:1}).commissionSource,'Pago Nube · calculada con tarifa pública');
  assert.equal(cost({payment_installments:12}).commissions,1000,'sin antecedentes, el promedio general');
  assert.equal(cost({payment_method:'mercadopago'}).commissionSource,'Promedio general');
});

test('with the real cost engine: Pago Nube real charge, public rate estimate and direct transfer',()=>{
  const settings={shipping_cost_ars:1000,shipping_mode:'average',commission_percent:0,tax_percent:3,tiendanube_plan_name:'Plan Esencial',pago_nube_payout_days:14};
  const at='2026-12-10T15:00:00.000Z';
  const real=calculateOrderCosts({provider:'tiendanube',total:10000,payment_method:'pago-nube',payment_type:'credit_card',payment_installments:6,source_commission_cost:1650,source_created_at:at},settings,[]);
  const estimated=calculateOrderCosts({provider:'tiendanube',total:10000,payment_method:'pago-nube',payment_type:'credit_card',payment_installments:1,source_created_at:at},settings,[]);
  const transfer=calculateOrderCosts({provider:'tiendanube',total:10000,payment_method:'Transferencia bancaria',payment_type:'custom',source_created_at:at},settings,[]);
  const lines=pc.groupPaymentOrders([
    {...order({installments:6}),commission:real.commissions,commissionSource:real.commissionSource,taxes:real.taxes,shipping:real.shipping},
    {...order({installments:1}),commission:estimated.commissions,commissionSource:estimated.commissionSource,taxes:estimated.taxes,shipping:estimated.shipping},
    {...order({paymentMethod:'Transferencia bancaria',paymentType:'custom',installments:null}),commission:transfer.commissions,commissionSource:transfer.commissionSource,taxes:transfer.taxes,shipping:transfer.shipping},
  ]);
  const six=lines.find(line=>line.installments===6),one=lines.find(line=>line.kind==='credit'&&line.installments===1),tr=lines.find(line=>line.kind==='transfer');
  assert.equal(six.realOrders,1);assert.equal(six.fee,1650);
  assert.equal(one.estimatedOrders,1);close(one.fee,Math.round(10000*3.49/100*1.21*100)/100);
  assert.equal(tr.fee,0);assert.equal(tr.missingOrders,0);close(tr.keep,10000-4000-1000-300);
});

test('with a general fee %, direct transfers and cash stay at $ 0 and transfers are still the cheap option',()=>{
  // Tienda sin Pago Nube con «Promedio general» 6 %: el motor le pone 6 % a todo, pero la transferencia directa no paga comisión.
  const settings={shipping_cost_ars:0,shipping_mode:'average',commission_percent:6,tax_percent:0};
  const at='2026-12-10T15:00:00.000Z';
  const cost=(extra)=>calculateOrderCosts({provider:'tiendanube',total:10000,source_created_at:at,...extra},settings,[]);
  const transfer=cost({payment_method:'Transferencia bancaria',payment_type:'custom'}),cash=cost({payment_method:'Efectivo',payment_type:'custom'}),card=cost({payment_method:'Tarjeta (offline)',payment_type:'credit_card'});
  assert.equal(transfer.commissionSource,'Promedio general');assert.equal(transfer.commissions,600);
  const lines=pc.groupPaymentOrders([
    {...order({paymentMethod:'Transferencia bancaria',paymentType:'custom',installments:null}),commission:transfer.commissions,commissionSource:transfer.commissionSource,taxes:0,shipping:0},
    {...order({paymentMethod:'Efectivo',paymentType:'custom',installments:null}),commission:cash.commissions,commissionSource:cash.commissionSource,taxes:0,shipping:0},
    {...order({paymentMethod:'Tarjeta (offline)',paymentType:'credit_card',installments:1}),commission:card.commissions,commissionSource:card.commissionSource,taxes:0,shipping:0},
  ]);
  const tr=lines.find(line=>line.kind==='transfer'),ca=lines.find(line=>line.kind==='cash'),cr=lines.find(line=>line.kind==='credit');
  assert.equal(tr.fee,0);assert.equal(tr.estimatedOrders,0);assert.equal(ca.fee,0);
  assert.equal(cr.fee,600);assert.equal(cr.estimatedOrders,1);
  const base=pc.transferBase(lines,'tiendanube',null);
  close(base.transferFeeRate,0);close(base.feeRate,0.06);
  assert.ok(pc.transferBreakEven(base,0.2)>0,'la transferencia sale más barata: hay un descuento que conviene');
});

test('in Mercado Libre there is no cheapest-method advice (the store does not choose the checkout)',()=>{
  const meli=(over)=>order({provider:'mercadolibre',paymentMethod:'mercadolibre',commissionSource:'Mercado Libre · tarifa de venta informada',...over});
  const lines=pc.groupPaymentOrders([meli({commission:1600}),meli({paymentType:'account_money',commission:1500}),meli({installments:6,commission:2600})]);
  const insights=pc.paymentInsights(lines,'mercadolibre');
  assert.equal(insights.some(item=>item.kind==='cheapest'),false);
});
