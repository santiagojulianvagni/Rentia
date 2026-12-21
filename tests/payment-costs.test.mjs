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

test('insights: costliest installments vs 1 card payment, losing rows and cheapest method',()=>{
  const lines=pc.groupPaymentOrders([
    order({commission:600}),order({commission:600}),
    order({installments:6,commission:1800}),order({installments:3,commission:1100}),
    order({paymentMethod:'Transferencia',paymentType:null,installments:null,commission:0,commissionSource:'Sin costo de pago informado'}),
    order({paymentType:'debit_card',installments:null,total:3000,productCost:2500,shipping:1000,taxes:90,commission:100}),
  ]);
  const insights=pc.paymentInsights(lines,'tiendanube');
  const plan=insights.find(item=>item.kind==='installments');
  assert.equal(plan.label,'6 cuotas');close(plan.rate,0.18);close(plan.baseRate,1200/20000);close(plan.extraRate,0.18-0.06);
  close(plan.ticket,53000/6);close(plan.extraPerTicket,53000/6*0.12);
  const negative=insights.find(item=>item.kind==='negative');
  assert.equal(negative.label,'Tarjeta de débito por Pago Nube');close(negative.amount,3000-2500-1000-90-100);
  const cheapest=insights.find(item=>item.kind==='cheapest');
  assert.equal(cheapest.label,'Transferencia');assert.equal(cheapest.rate,0);assert.equal(cheapest.total,6);
  assert.equal(insights.some(item=>item.kind==='missing'),false);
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
  const plan=insights.find(item=>item.kind==='installments');
  assert.equal(plan.label,'6 cuotas en Mercado Libre');close(plan.extraRate,0.1);
});
