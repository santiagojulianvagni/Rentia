import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

registerHooks({resolve(specifier,context,next){
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
}});
const { isStaleCost, missingImpact, olderGroups, orderGaps, pendingOrder, qualityIssues, sourceChecks, splitByPeriod, staleCosts }=await import('../lib/data-quality.ts');

const NOW=Date.parse('2026-12-28T20:00:00Z'),ago=days=>new Date(NOW-days*86400000).toISOString();
const money=value=>`$ ${Math.round(value).toLocaleString('es-AR')}`;
const raw={provider:'tiendanube',item_count:1,missing_product_costs:0,source_shipping_cost:5000};
const real={shipping_source:'real',commission_source:'Mercado Pago · cargo informado'};
const none={products:{missing:0},shipping:{missing:0},commissions:{missing:0}};
const base={quality:{totalOrders:32,configurationSaved:true,taxesUnconfirmed:false,dimensions:none},taxSetup:{base:2795058,current:0},taxRate:3.5,orders:[],sources:[],missingAccounts:[],missingRateDays:0,stale:{rows:[],sold:0,cost:0,oldest:null},money};
const order=(extra={})=>({...raw,...real,external_order_id:'1',order_number:'101',source_created_at:'2026-02-26T23:25:48Z',total:50460,currency:'ARS',status:'open',payment_status:'paid',product_cost:7000,commission_cost:4000,refund_loss:null,post_sale:null,...extra});

test('un promedio cuenta como estimado, no como dato real',()=>{
  assert.deepEqual(orderGaps(raw,real,true),{missing:[],estimated:{products:false,shipping:false,commissions:false}});
  assert.deepEqual(orderGaps({...raw,source_shipping_cost:null},{shipping_source:'promedio',commission_source:'Promedio general'},true),{missing:[],estimated:{products:false,shipping:true,commissions:true}});
  assert.deepEqual(orderGaps(raw,{...real,commission_source:'Pago Nube · calculada con lo que ya te cobró'},true).missing,['commissions']);
  assert.deepEqual(orderGaps({...raw,provider:'mercadolibre',source_shipping_cost:null},{shipping_source:'pendiente',commission_source:'Mercado Libre · cargo pendiente'},true).missing,['shipping','commissions']);
  assert.ok(orderGaps(raw,real,false).missing.includes('taxes'));
});

test('lo que falta se estima con lo que pesa ese costo en las otras ventas, sin inventar',()=>{
  assert.equal(missingImpact({revenue:1000,cost:200},{revenue:300,cost:0}),60);
  assert.equal(missingImpact({revenue:1000,cost:200},{revenue:0,cost:0}),0);
  assert.equal(missingImpact({revenue:0,cost:0},{revenue:300,cost:0}),null);
});

test('ventas pendientes: comisión calculada, reembolsos y devoluciones de la tienda',()=>{
  assert.equal(pendingOrder(order(),true,false),null);
  const fee=pendingOrder(order({commission_source:'Pago Nube · calculada con lo que ya te cobró'}),true,false);
  assert.deepEqual([fee.kinds,fee.calculated],[['commissions'],true]);
  assert.deepEqual(pendingOrder(order({provider:'mercadolibre',payment_status:'refunded'}),true,true).kinds,['refund']);
  assert.equal(pendingOrder(order({provider:'mercadolibre',payment_status:'refunded'}),true,true).atRisk,7000);
  assert.deepEqual(pendingOrder(order({payment_status:'refunded'}),true,true).kinds,['refund'],'las de la tienda también se cierran en Rentia');
  assert.deepEqual(pendingOrder(order({payment_status:'partially_refunded'}),true,true).kinds,['store_refund']);
  assert.equal(pendingOrder(order({provider:'mercadolibre',payment_status:'refunded',refund_loss:0}),true,true),null);
  // Una venta sin cobrar no tiene costos que reclamar.
  assert.equal(pendingOrder(order({payment_status:'pending',missing_product_costs:1}),true,false),null);
});

test('conexiones: al día, atrasadas, sin permiso y desconectadas',()=>{
  const checks=sourceChecks([
    {provider:'tiendanube',status:'connected',last_completed_at:ago(5),last_webhook_at:ago(.1)},
    {provider:'meta',status:'connected',last_completed_at:ago(4),last_webhook_at:null},
    {provider:'mercadolibre',status:'reauthorization_required',last_completed_at:ago(1),last_webhook_at:null},
    {provider:'google_ads',status:'disconnected',last_completed_at:ago(30),last_webhook_at:null},
    {provider:'tiktok',status:'connected',last_completed_at:null,last_webhook_at:null},
  ],NOW);
  assert.deepEqual(checks.map(row=>[row.provider,row.state]),[['tiendanube','ok'],['mercadolibre','reconnect'],['meta','late'],['tiktok','importing']]);
});

test('costos viejos: solo los cargados a mano hace más de 3 meses y con ventas',()=>{
  const rows=[{variant_id:1,sku:'A',manual_cost:7000,manual_cost_updated_at:ago(120)},{variant_id:2,sku:'B',manual_cost:500,manual_cost_updated_at:ago(10)},{variant_id:3,sku:'C',manual_cost:900,manual_cost_updated_at:null},{variant_id:4,sku:'D',manual_cost:900,manual_cost_updated_at:ago(200),rentia_archived:1}];
  assert.deepEqual(rows.map(row=>isStaleCost(row,NOW)),[true,false,false,false]);
  const found=staleCosts(rows,[{variant_id:1,sku:'A',units_sold:3,effective_cost:7000},{variant_id:9,sku:'A',cost_source:'mismo_sku',units_sold:2,effective_cost:7000},{variant_id:2,sku:'B',units_sold:5,effective_cost:500}],NOW);
  assert.deepEqual([found.rows.length,found.sold,found.cost],[1,2,35000]);
});

test('la lista: primero lo que afecta a todo y después lo que más plata mueve',()=>{
  assert.deepEqual(qualityIssues(base),[]);
  const sale=(id,kinds,extra={})=>({provider:'mercadolibre',externalOrderId:id,orderNumber:null,date:'2026-12-20T12:00:00Z',total:10000,currency:'ARS',kinds,calculated:false,atRisk:0,...extra});
  const issues=qualityIssues({...base,quality:{...base.quality,taxesUnconfirmed:true,dimensions:{products:{missing:2,impact:31000},shipping:{missing:0},commissions:{missing:1,impact:0}}},
    orders:[sale('1',['products']),sale('2',['products']),sale('3',['commissions'],{calculated:true}),sale('4',['refund'],{atRisk:7000}),sale('5',['claim'])],
    sources:sourceChecks([{provider:'meta',status:'connected',last_completed_at:ago(4),last_webhook_at:null}],NOW)});
  assert.deepEqual(issues.map(issue=>issue.id),['source-meta','taxes','products','refunds','claims','commissions']);
  assert.equal(issues[0].title,'Falta el gasto de Meta Ads desde el 24 de diciembre');
  assert.equal(Math.round(issues[1].impact),97827);
  assert.equal(issues[2].title,'2 ventas sin el costo del producto');
  // La comisión calculada ya está descontada: no suma a lo que podría bajar.
  assert.equal(issues.at(-1).amount,undefined);assert.match(issues.at(-1).detail,/calculada/);
});

test('sin la configuración guardada se avisa una sola vez',()=>{
  const issues=qualityIssues({...base,quality:{...base.quality,configurationSaved:false,taxesUnconfirmed:true,dimensions:{products:{missing:0},shipping:{missing:32},commissions:{missing:32}}}});
  assert.deepEqual(issues.map(issue=>issue.id),['setup']);
});

test('lo pendiente de antes del período va aparte',()=>{
  const row=(id,date,kinds)=>({provider:'mercadolibre',externalOrderId:id,orderNumber:null,date,total:1,currency:'ARS',kinds,calculated:false,atRisk:0});
  const {inside,older}=splitByPeriod([row('a','2026-12-10T10:00:00Z',['refund']),row('b','2026-05-25T10:00:00Z',['refund']),row('c','2026-05-14T10:00:00Z',['refund']),row('d','2026-02-26T10:00:00Z',['commissions'])],{start:'2026-11-29',end:'2026-12-28'},iso=>iso.slice(0,10));
  assert.deepEqual([inside.length,older.length],[1,3]);
  assert.deepEqual(olderGroups(older).map(group=>group.title),['1 venta sin la comisión real','2 reembolsos sin cerrar']);
});
