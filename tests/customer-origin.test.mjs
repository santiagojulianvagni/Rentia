import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';

registerHooks({resolve(specifier,context,next){
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
}});
const {classifyOrigin,customerOrigins,originReport,normalizeSourceMap,normalizeWindowMonths,windowStartDay,UTM_CAPTURE_SINCE}=await import('../lib/customer-origin.ts');

const close=(actual,expected,message='')=>assert.ok(Math.abs(actual-expected)<1e-6,`${message} ${actual} != ${expected}`);
const web=(landingUtm,syncedAt='2026-12-01T00:00:00Z')=>({provider:'tiendanube',storefront:'store',landingUtm,syncedAt});

test('classifies the origin of a sale by channel, UTM source and medium',()=>{
  const key=(input,options)=>classifyOrigin(input,options).key;
  assert.equal(key({provider:'mercadolibre',storefront:null,landingUtm:'utm_source=ig&utm_medium=paid',syncedAt:null}),'mercadolibre');
  assert.equal(key({provider:'tiendanube',storefront:'meli',landingUtm:null,syncedAt:null}),'mercadolibre');
  assert.equal(key({provider:'tiendanube',storefront:'pos',landingUtm:null,syncedAt:null}),'manual');
  assert.equal(key({provider:'shopify',storefront:'shopify_draft_order',landingUtm:null,syncedAt:null}),'manual');
  assert.equal(key({provider:'directa_local',storefront:null,landingUtm:null,syncedAt:null}),'manual');
  // Meta: medio pago, clic marcado por Meta sin medio, o solo fbclid; con medio orgánico son redes sin pagar.
  assert.equal(key(web('utm_source=ig&utm_medium=paid_social&utm_campaign=DEOS')),'meta_ads');
  assert.equal(key(web('utm_source=Facebook&utm_medium=CPC')),'meta_ads');
  assert.equal(key(web('utm_source=facebook&fbclid=1')),'meta_ads');
  assert.equal(key(web('fbclid=1')),'meta_ads');
  assert.equal(key(web('utm_source=instagram&utm_medium=bio')),'social');
  assert.equal(key(web('utm_source=facebook&utm_medium=leads')),'social');
  assert.equal(key(web('utm_source=google&utm_medium=cpc')),'google_ads');
  assert.equal(key(web('utm_source=google&utm_medium=organic')),'social');
  assert.equal(key(web('gclid=1')),'google_ads');
  assert.equal(key(web('utm_source=tiktok&utm_medium=paid')),'tiktok_ads');
  assert.equal(key(web('utm_source=tiktok&utm_medium=social')),'social');
  assert.equal(key(web('utm_source=klaviyo&utm_medium=email')),'email');
  assert.equal(key(web('utm_source=whatsapp')),'email');
  assert.equal(key(web('utm_source=pinterest&utm_medium=social')),'social');
  assert.equal(key(web('utm_source=influencer_juli&utm_medium=story')),'other_utm');
  // La tienda puede decir de dónde es una utm_source que Rentia no reconoce (sin importar mayúsculas).
  assert.deepEqual(classifyOrigin(web('utm_source=Influencer_Juli&utm_medium=story'),{sourceMap:{influencer_juli:'meta_ads'}}),{key:'meta_ads',source:'influencer_juli'});
  // Sin UTM: si la venta se leyó cuando Rentia ya guardaba UTM, llegó sin UTM; si no, falta el dato.
  assert.equal(key(web(null,'2026-12-01T00:00:00Z')),'untagged');
  assert.equal(key(web(null,'2026-11-01T00:00:00Z')),'unknown');
  assert.equal(key(web(null,null)),'unknown');
  assert.equal(key(web('', UTM_CAPTURE_SINCE)),'untagged');
  // Se volvió a consultar y no tenía UTM: ya no falta el dato, aunque la venta sea vieja.
  assert.equal(key(web('','2026-11-01T00:00:00Z')),'untagged');
});

// Ventas de prueba. A los "te deja" (ganancia) les ponemos números redondos para seguir la cuenta a mano.
const NOW='2026-12-20T15:00:00.000Z',START='2025-12-20T03:00:00.000Z';
const META='utm_source=ig&utm_medium=paid_social';
const sale=(customerKey,createdAt,total,profit,extra={})=>({...web(META),customerKey,createdAt,total,profit,...extra});
const orders=[
  // A: Meta, vuelve a los 19 días y a los 92 días.
  sale('A','2026-03-01T15:00:00Z',10000,3000),sale('A','2026-03-20T15:00:00Z',5000,1500),sale('A','2026-06-01T15:00:00Z',4000,1000),
  // B a E: Meta, una sola compra.
  ...['B','C','D','E'].map((key,index)=>sale(key,`2026-03-0${index+2}T15:00:00Z`,8000,2000)),
  // U: compra importada antes de que Rentia guardara UTM (origen desconocido).
  sale('U','2026-01-10T15:00:00Z',9000,2700,{landingUtm:null,syncedAt:'2026-01-11T00:00:00Z'}),
  // F y G: llegaron sin UTM (leídas cuando ya se guardaban UTM).
  sale('F','2026-11-01T15:00:00Z',6000,1800,{landingUtm:null}),sale('G','2026-12-10T15:00:00Z',7000,2100,{landingUtm:null,costsMissing:true}),
  // P: ya había comprado antes del plazo, no es nuevo.
  sale('P','2026-05-01T15:00:00Z',3000,900),
  // Mercado Libre: sin cliente identificado.
  {provider:'mercadolibre',storefront:null,landingUtm:null,syncedAt:'2026-12-01T00:00:00Z',customerKey:null,createdAt:'2026-08-01T15:00:00Z',total:20000,profit:4000},
  // H: link con UTM de un influencer.
  sale('H','2026-09-01T15:00:00Z',5000,1000,{landingUtm:'utm_source=influencer_juli&utm_medium=story'}),
  // Antes del plazo: no cuenta.
  sale('Z','2025-12-01T15:00:00Z',99999,99999),
];

test('groups new customers by the origin of their first purchase, with value, repeat, cost and payback',()=>{
  const data=customerOrigins({orders,priorCustomers:new Set(['P']),windowStart:START,now:NOW});
  assert.deepEqual(data.coverage,{orders:13,withUtm:9,channel:1,untagged:2,unknown:1,anonymous:1,costsMissing:1});
  assert.equal(data.returningOrders,1);
  // El costo se calcula desde el día siguiente a la última primera compra sin origen (U, 10/01).
  assert.equal(data.costSince,'2026-01-11');
  const report=originReport(data,{meta:12500,google:5000,tiktok:0},{meta:true,google:true});
  assert.equal(report.newCustomers,9);assert.equal(report.unknownCustomers,1);
  assert.deepEqual(report.origins.map(origin=>origin.key),['meta_ads','google_ads','untagged','other_utm','mercadolibre']);
  const meta=report.origins[0];
  assert.equal(meta.customers,5);
  close(meta.first.revenue,8400,'first revenue');close(meta.first.profit,2200,'first profit');
  // A los 30 días A suma 4.500 (sale a los 19 días); a los 90, igual (la tercera es a los 92); a los 180, 5.500.
  assert.deepEqual(meta.horizons.map(item=>[item.days,item.eligible,item.profit,item.revenue]),[[30,5,2500,9400],[90,5,2500,9400],[180,5,2700,10200]]);
  assert.deepEqual(meta.repeat.map(item=>[item.days,item.returned,item.rate]),[[30,1,.2],[90,1,.2],[180,1,.2]]);
  assert.equal(meta.repeatShown.days,180);assert.equal(meta.valueShown.days,180);
  // Costo: $ 12.500 de Meta desde el 11/01 ÷ 5 clientes nuevos = $ 2.500. La primera compra deja 2.200, a los 30 días 2.500.
  assert.deepEqual({status:meta.cost.status,customers:meta.cost.customers,perCustomer:meta.cost.perCustomer},{status:'ok',customers:5,perCustomer:2500});
  assert.deepEqual(meta.payback,{status:'days',days:30,checkedDays:270});
  assert.equal(meta.breakEvenCost,2200);
  assert.equal(meta.curve[0].days,0);assert.equal(meta.curve.at(-1).days,270);
  // Google: gastó y no trajo clientes con UTM de Google.
  const google=report.origins[1];
  assert.deepEqual({customers:google.customers,status:google.cost.status,spend:google.cost.spend,payback:google.payback},{customers:0,status:'no_customers',spend:5000,payback:null});
  // Sin UTM: 2 clientes, pocos para promediar a 30 días.
  const untagged=report.origins.find(origin=>origin.key==='untagged');
  assert.equal(untagged.customers,2);close(untagged.first.profit,1950);
  assert.equal(untagged.horizons[0].eligible,1);assert.equal(untagged.valueShown,null);assert.equal(untagged.repeatShown,null);
  assert.equal(untagged.cost.status,'not_ad');
  const meli=report.origins.find(origin=>origin.key==='mercadolibre');
  assert.deepEqual({customers:meli.customers,anonymous:meli.anonymous},{customers:0,anonymous:{orders:1,revenue:20000,profitPerOrder:4000}});
  assert.deepEqual(report.sources,[{source:'ig',customers:5,origin:'meta_ads'},{source:'influencer_juli',customers:1,origin:'other_utm'}]);
});

test('a store mapping moves a UTM source to an ad origin and changes its cost per customer',()=>{
  const data=customerOrigins({orders,priorCustomers:new Set(['P']),windowStart:START,now:NOW,sourceMap:{influencer_juli:'meta_ads'}});
  const meta=originReport(data,{meta:12000}).origins.find(origin=>origin.key==='meta_ads');
  assert.equal(meta.customers,6);assert.equal(meta.cost.perCustomer,2000);
  // La primera compra deja (3.000 + 4×2.000 + 1.000) / 6 = 2.000: alcanza para recuperar en la primera compra.
  close(meta.first.profit,2000);assert.equal(meta.payback.status,'first');assert.equal(meta.payback.days,0);
});

test('payback says too early or not yet when the money is not recovered',()=>{
  const data=customerOrigins({orders,priorCustomers:new Set(['P']),windowStart:START,now:NOW});
  assert.equal(originReport(data,{meta:50000}).origins[0].payback.status,'not_yet');
  // Clientes de hace menos de 30 días (o menos de 5): todavía no se puede saber.
  const fresh=customerOrigins({orders:['a','b','c','d','e'].map(key=>sale(key,'2026-12-05T15:00:00Z',8000,1000)),priorCustomers:new Set(),windowStart:START,now:NOW});
  assert.deepEqual(originReport(fresh,{meta:50000}).origins[0].payback,{status:'too_early',days:null,checkedDays:0});
  // Sin gasto: no hay costo por cliente ni recupero.
  const free=originReport(fresh,{}).origins[0];
  assert.equal(free.cost.status,'no_spend');assert.equal(free.payback,null);
  // Sin clientes desconocidos, el costo arranca el primer día del plazo.
  assert.equal(fresh.costSince,'2025-12-20');
});

test('settings are cleaned and the window starts N calendar months back',()=>{
  assert.deepEqual(normalizeSourceMap({' Perfit ':'email',bad:'nope',ig:'other_utm',x:3}),{perfit:'email',ig:'other_utm'});
  // Una fuente conocida se puede forzar a «otro link».
  assert.equal(classifyOrigin(web('utm_source=ig&utm_medium=paid'),{sourceMap:{ig:'other_utm'}}).key,'other_utm');
  assert.deepEqual(normalizeSourceMap(null),{});
  assert.equal(normalizeWindowMonths(6),6);assert.equal(normalizeWindowMonths('24'),12);
  assert.equal(windowStartDay('2026-12-20',6),'2026-06-20');
  assert.equal(windowStartDay('2026-03-31',1),'2026-02-28');
  assert.equal(windowStartDay('2026-01-15',12),'2025-01-15');
});
