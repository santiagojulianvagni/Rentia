import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';

registerHooks({resolve(specifier,context,next){try{return next(specifier,context);}catch(error){if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);throw error;}}});
const {calculateFixedCosts,calculateOrderCosts,fixedCostRows,orderExtras,ruleIsActive,RECENT_AVERAGE}=await import('../lib/cost-engine.ts');
const {channelCostAt,changeHistory,parseChannelCosts}=await import('../lib/channel-costs.ts');
const {dollarRule,ruleSegments,storedRule}=await import('../lib/cost-rules.ts');
const {applyCostChange}=await import('../lib/cost-change.ts');
const {costSettings,orderCosts}=await import('../lib/order-calculations.ts');
const {costOverview}=await import('../lib/cost-overview.ts');
const {cashflow,extraCostRate}=await import('../lib/cashflow.ts');

const order=(extra={})=>({provider:'tiendanube',total:10000,payment_method:'transferencia',payment_status:'paid',status:'open',source_created_at:'2026-12-10T15:00:00.000Z',product_cost:3000,...extra});
const rule=(extra={})=>({id:1,category:'additional',name:'Caja',match_value:null,calculation:'per_order',amount:300,percentage:0,starts_at:null,ends_at:null,enabled:1,history:[],...extra});
const settings=(extra={})=>costSettings({shipping_cost_ars:0,shipping_mode:'actual',commission_percent:0,...extra});

test('lo que ya estaba cargado sigue dando lo mismo',()=>{
  const old=settings({shipping_cost_ars:900,commission_percent:3});
  assert.deepEqual((({shipping,commissions,shippingSource,commissionSource})=>({shipping,commissions,shippingSource,commissionSource}))(calculateOrderCosts(order(),old,[])),{shipping:900,commissions:300,shippingSource:'promedio',commissionSource:'Promedio general'});
  assert.equal(calculateOrderCosts(order({source_shipping_cost:1200}),old,[]).shipping,1200);
  assert.equal(calculateOrderCosts(order({source_shipping_cost:1200}),settings({shipping_cost_ars:900,shipping_mode:'average_only'}),[]).shipping,900);
});

test('si falta el envío se usa el promedio real; sin ventas para promediar, falta',()=>{
  const learned={shipping:{tiendanube:850},commissions:{}};
  let result=calculateOrderCosts(order(),settings({learned}),[]);
  assert.deepEqual([result.shipping,result.shippingSource],[850,'promedio']);
  result=calculateOrderCosts(order(),settings(),[]);
  assert.deepEqual([result.shipping,result.shippingSource],[0,'falta']);
  assert.equal(calculateOrderCosts(order({source_shipping_cost:0}),settings({learned}),[]).shipping,0,'un envío gratis de verdad no se reemplaza');
  const none={tiendanube:{shipping:'none',amount:0,percent:0,history:[]}};
  result=calculateOrderCosts(order(),settings({learned,channel_costs:none}),[]);
  assert.deepEqual([result.shipping,result.shippingSource],[0,'sin_envio']);
  result=calculateOrderCosts(order({provider:'mercadolibre'}),settings({learned,channel_costs:none}),[]);
  assert.deepEqual([result.shipping,result.shippingSource],[0,'pendiente'],'Mercado Libre no toma lo de Tiendanube');
});

test('comisión: la real, la del medio, el promedio de ese medio y el porcentaje general, en ese orden',()=>{
  const learned={shipping:{},commissions:{'mercado-pago':.08}},config=settings({learned,commission_percent:5}),mp=order({payment_method:'mercado-pago'}),own=rule({category:'commission',match_value:'mercado',calculation:'hybrid',percentage:6,amount:0});
  assert.equal(calculateOrderCosts({...mp,source_commission_cost:700},config,[own]).commissions,700);
  assert.equal(calculateOrderCosts(mp,config,[own]).commissions,600);
  const average=calculateOrderCosts(mp,config,[]);
  assert.deepEqual([average.commissions,average.commissionSource],[800,RECENT_AVERAGE]);
  assert.equal(calculateOrderCosts(order(),config,[]).commissions,500);
});

test('cada canal con lo suyo, y cada cambio desde su día',()=>{
  const base=settings({shipping_cost_ars:900});
  const next=applyCostChange({settings:base,rules:[]},{kind:'channel',provider:'tiendanube',shipping:'fixed',amount:1500,percent:2,from:'2026-12-10'}).settings;
  assert.equal(calculateOrderCosts(order({source_created_at:'2026-12-10T02:59:00.000Z'}),next,[]).shipping,900,'23:59 del 9 en Argentina');
  assert.equal(calculateOrderCosts(order({source_created_at:'2026-12-10T03:00:00.000Z'}),next,[]).shipping,1500);
  assert.equal(calculateOrderCosts(order({provider:'shopify'}),next,[]).shipping,900,'Shopify no cambió');
  const always=applyCostChange({settings:next,rules:[]},{kind:'channel',provider:'tiendanube',shipping:'fixed',amount:2000,percent:2,from:null}).settings;
  assert.equal(calculateOrderCosts(order({source_created_at:'2026-01-01T15:00:00.000Z'}),always,[]).shipping,2000);
  assert.deepEqual(parseChannelCosts(JSON.stringify(next.channel_costs)),next.channel_costs,'se guarda y se lee igual');
  assert.deepEqual(parseChannelCosts('{"tiendanube":{"shipping":"raro","amount":1,"percent":1},"mercadolibre":{"shipping":"none","amount":0,"percent":0}}'),{});
});

test('un cambio con fecha anterior reemplaza a los que venían después',()=>{
  let history=changeHistory({amount:100},[],{amount:200},'2026-06-01');
  history=changeHistory({amount:200},history,{amount:300},'2026-09-01');
  assert.deepEqual(history,[{amount:100,until:'2026-06-01'},{amount:200,until:'2026-09-01'}]);
  assert.deepEqual(changeHistory({amount:300},history,{amount:400},'2026-07-01'),[{amount:100,until:'2026-06-01'},{amount:200,until:'2026-07-01'}]);
  assert.deepEqual(changeHistory({amount:300},history,{amount:400},'2026-06-01'),[{amount:100,until:'2026-06-01'}],'dos cambios el mismo día no pisan lo de antes');
  assert.deepEqual(changeHistory({amount:300},history,{amount:400},null),[]);
  assert.equal(channelCostAt(settings(),'directa_whatsapp','2026-12-10T15:00:00.000Z').shipping,'auto');
});

test('costo por venta: se suma en cada venta, solo en su canal y desde su día',()=>{
  const rules=[rule(),rule({id:2,calculation:'percentage_revenue',amount:0,percentage:2}),rule({id:3,amount:1000,match_value:'mercadolibre'}),rule({id:4,amount:50,match_value:'directa'}),rule({id:5,amount:7000,starts_at:'2026-12-11'}),rule({id:6,calculation:'fixed_monthly',amount:90000})];
  assert.equal(orderExtras(order(),rules),500);
  assert.equal(orderExtras(order({provider:'mercadolibre'}),rules),1500);
  assert.equal(orderExtras(order({provider:'directa_whatsapp'}),rules),550);
  assert.equal(orderCosts(order(),settings(),rules).additional_cost,500);
  assert.equal(orderCosts(order({payment_status:'pending'}),settings(),rules).additional_cost,0,'una venta sin pagar no suma');
});

test('un gasto que cambió de monto: cada mes con lo suyo y un solo renglón',()=>{
  const rent=rule({id:9,name:'Alquiler',calculation:'fixed_monthly',amount:620,history:[{until:'2026-12-01',amount:310,percentage:0}]}),segments=ruleSegments(rent);
  assert.deepEqual(segments.map(item=>[item.amount,item.starts_at,item.ends_at]),[[310,null,'2026-11-30'],[620,'2026-12-01',null]]);
  const end=new Date('2026-12-11T03:00:00.000Z');
  // 10 días de noviembre (310/30 por día) y 10 de diciembre (620/31).
  const expected=310*10/30+620*10/31;
  assert.ok(Math.abs(calculateFixedCosts(20,segments,end)-expected)<.01);
  assert.equal(fixedCostRows(20,segments,end).length,1);
  assert.ok(Math.abs(fixedCostRows(20,segments,end)[0].amount-expected)<.01);
  assert.deepEqual(ruleSegments(rule({...rent,ends_at:'2026-11-15'})).map(item=>[item.amount,item.ends_at]),[[310,'2026-11-15']],'terminó antes del cambio');
  assert.equal(ruleIsActive(rule({ends_at:'2026-11-30'}),'2026-12-01T02:59:00.000Z'),true,'el último día cuenta entero, en hora argentina');
  assert.equal(ruleIsActive(rule({ends_at:'2026-11-30'}),'2026-12-01T03:00:00.000Z'),false);
});

test('gasto en dólares: sigue a la cotización y los meses cerrados no cambian',()=>{
  const plan=storedRule({id:3,category:'additional',name:'Plan',calculation:'fixed_monthly',amount:29000,percentage:0,enabled:1,amount_usd:20,amount_usd_at:'2026-11-20'});
  assert.equal(dollarRule(plan,1455,'2026-12-05'),null,'menos de 1 % no se toca');
  const next=dollarRule(plan,1600,'2026-12-05');
  assert.deepEqual([next.amount,next.amount_usd_at,next.history],[32000,'2026-12-05',[{amount:29000,percentage:0,until:'2026-12-01'}]]);
  const again=dollarRule(next,1700,'2026-12-20');
  assert.deepEqual([again.amount,again.history],[34000,next.history],'en el mismo mes solo cambia el monto');
  assert.equal(dollarRule(rule(),1600,'2026-12-05'),null);
});

test('de dónde sale cada costo, por canal y por medio de pago',()=>{
  const config=settings({learned:{shipping:{tiendanube:800},commissions:{'mercado-pago':.08}}}),overview=costOverview();
  for(const item of [order({source_shipping_cost:1000,source_commission_cost:500,payment_method:'mercado-pago'}),order({payment_method:'mercado-pago'}),order(),order({provider:'mercadolibre',payment_method:'visa'}),order({payment_status:'refunded'}),order({provider:'directa_whatsapp',source_shipping_cost:0,source_commission_cost:0,payment_method:'Efectivo'})])overview.add(orderCosts(item,config,[]));
  const result=overview.done(),shop=result.find(item=>item.provider==='tiendanube');
  assert.deepEqual(result.map(item=>[item.provider,item.orders]),[['tiendanube',3],['mercadolibre',1],['directa',1]]);
  assert.deepEqual(shop.shipping,{real:1,estimated:2,missing:0,total:2600});
  assert.deepEqual(shop.methods.map(item=>[item.method,item.orders,item.counts.real,item.counts.estimated,item.how,item.direct]),[['mercado-pago',2,1,1,'promedio',false],['transferencia',1,1,0,null,true]]);
  assert.equal(result.find(item=>item.provider==='mercadolibre').shipping.missing,1);
});

test('Cashflow: lo que se suma por venta sale del período; sin ese dato, de los % que valen hoy',()=>{
  const metrics={revenue:1000,orders:10,productCost:300,shipping:0,commissions:0,taxes:0,additional:100},rules=[{category:'additional',name:'Agencia',calculation:'percentage_revenue',amount:0,percentage:5,starts_at:'2026-12-20',ends_at:null,enabled:1,due_day:null}];
  assert.equal(extraCostRate(metrics,rules,'2026-12-10'),.1);
  assert.equal(extraCostRate({...metrics,additional:undefined},rules,'2026-12-10'),0);
  assert.equal(extraCostRate({...metrics,additional:undefined},rules,'2026-12-25'),.05);
  const base={month:'2026-12',today:'2026-12-10',metrics:{...metrics,adSpend:0},reference:null,recentDaily:[100]};
  const changed=[{id:7,category:'additional',name:'Alquiler',calculation:'fixed_monthly',amount:310,percentage:0,starts_at:null,ends_at:'2026-12-10',enabled:1,due_day:null},{id:7,category:'additional',name:'Alquiler',calculation:'fixed_monthly',amount:620,percentage:0,starts_at:'2026-12-11',ends_at:null,enabled:1,due_day:null}];
  assert.equal(cashflow({...base,rules:changed}).fixed,310*10/31+620*21/31);
});
