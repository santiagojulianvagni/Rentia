import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {createTestDatabase} from './helpers/postgres.mjs';

registerHooks({resolve(specifier,context,next){
  if(specifier==='next/server')return next('next/server.js',context);
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
}});

// Correcciones del QA profundo del panel (15/12/2026).
const {orderCounting}=await import('../lib/sales-channels.ts');
const {refundLoss}=await import('../lib/refund-adjustment.ts');
const {receivableKind}=await import('../lib/receivable-kind.ts');
const {cashflow,noBreakEvenReason,NO_BREAK_EVEN_TEXT}=await import('../lib/cashflow.ts');
const {buildAlerts,defaultAlertSettings}=await import('../lib/alerts.ts');
const {creativeActions,creativeRange,creativePeriodText}=await import('../lib/creative-actions.ts');
const {comparisonBase}=await import('../lib/period-compare.ts');
const {roundParts}=await import('../lib/rounding.ts');
const {niceScale}=await import('../lib/chart-scale.ts');
const {summarizeOrders}=await import('../lib/order-summary.ts');
const {costSettings}=await import('../lib/order-calculations.ts');

const money=value=>`$ ${Math.round(value).toLocaleString('es-AR')}`;

test('pending, in-process and authorized orders do not count, like cancelled ones',()=>{
  for(const status of ['pending','in_process','authorized'])assert.equal(orderCounting({payment_status:status,status:'open'}),'unpaid',status);
  for(const status of ['voided','cancelled','rejected','expired','abandoned'])assert.equal(orderCounting({payment_status:status}),'not-concreted',status);
  assert.equal(orderCounting({payment_status:'paid',status:'cancelled'}),'not-concreted','cobrada pero cancelada: tampoco suma');
  assert.equal(orderCounting({payment_status:'paid',status:'open'}),'counted');
  assert.equal(orderCounting({payment_status:'refunded'}),'refund');
});

test('a full refund with the product not recovered loses at least the product cost',()=>{
  const adjustment={version:1,kind:'full_keep_product',shipping:500,fees:0,taxes:0,extra:0,confirmedAt:'2026-12-10T12:00:00Z'};
  const order={payment_status:'refunded',product_cost:0,item_count:1,missing_product_costs:0};
  // Un costo cargado en cero en la variante no deja la pérdida en $ 0 si el producto tiene costo en otro lado.
  assert.equal(refundLoss({...order,positive_product_cost:10000},adjustment),10500);
  // Sin ningún costo positivo, queda por conciliar (null) en vez de mostrarse como $ 0.
  assert.equal(refundLoss({...order,positive_product_cost:0},adjustment),null);
  assert.equal(refundLoss({...order,product_cost:300},adjustment),800);
  assert.equal(refundLoss({...order,product_cost:300},null),null,'sin ajuste confirmado sigue por conciliar');
});

test('the positive product cost skips a zero cost loaded on the variant',async()=>{
  const {pg,driver}=await createTestDatabase();
  const {setDatabase}=await import('../db/client.ts');setDatabase(driver);
  const database=await import('../db/database.ts');
  const {ITEM_COST_JOINS,ITEM_UNIT_COST_SQL,ITEM_POSITIVE_COST_SQL}=await import('../lib/commerce-queries.ts');
  await pg.query("INSERT INTO accounts (user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES ('refunds','r@example.invalid','Owner','Store','2026-10-01','2026-10-01','2026-10-01')");
  const product=(id,sku)=>({externalId:id,name:'Pack X10',imageUrl:null,published:true,createdAt:null,updatedAt:null,variants:[{externalId:`${id}-v`,sku,price:55000,cost:0,stock:3,stockManagement:true}]});
  await database.upsertProducts('refunds','tiendanube',[product('tn1','PACK10')]);
  await database.upsertProducts('refunds','mercadolibre',[product('ml1','PACK10')]);
  await pg.query("UPDATE product_variants SET manual_cost=10000 WHERE user_id='refunds' AND provider='tiendanube'");
  await pg.query("UPDATE product_variants SET manual_cost=0 WHERE user_id='refunds' AND provider='mercadolibre'");
  await database.upsertOrders('refunds','mercadolibre',[{externalId:'2000019802234086',number:'2000019802234086',currency:'ARS',status:'cancelled',paymentStatus:'refunded',paymentMethod:null,paymentType:null,paymentInstallments:null,shippingStatus:null,shippingCost:null,total:55000,subtotal:55000,discount:0,createdAt:'2026-12-10T12:00:00Z',updatedAt:null,items:[{externalLineId:'l1',productId:'ml1',variantId:'ml1-v',name:'Pack X10',sku:'PACK10',quantity:2,unitPrice:27500,unitCost:0}]}]);
  const row=(await pg.query(`SELECT SUM(oi.quantity*${ITEM_UNIT_COST_SQL}) AS cost,SUM(oi.quantity*${ITEM_POSITIVE_COST_SQL}) AS positive FROM order_items oi ${ITEM_COST_JOINS} WHERE oi.user_id='refunds'`)).rows[0];
  assert.deepEqual([Number(row.cost),Number(row.positive)],[0,20000]);
});

test('cashflow receivables: Pago Nube without payout days and Mercado Pago are not "other methods"',()=>{
  assert.equal(receivableKind({provider:'tiendanube',payment_method:'pago-nube'},null),'pagonube-sin-plazo');
  assert.equal(receivableKind({provider:'tiendanube',payment_method:'pago-nube'},14),'pagonube');
  assert.equal(receivableKind({provider:'tiendanube',payment_method:'mercado-pago'},14),'mercadopago');
  assert.equal(receivableKind({provider:'tiendanube',payment_method:'transferencia'},14),'otro');
  assert.equal(receivableKind({provider:'mercadolibre',payment_method:'mercado-pago'},14),'mercadolibre');
});

test('with a negative margin the cashflow says there is no break-even, not "no data"',()=>{
  const rule={category:'additional',calculation:'fixed_monthly',amount:79000,percentage:0,starts_at:null,ends_at:null,enabled:1,name:'Alquiler'};
  const base={month:'2026-12',today:'2026-12-15',rules:[rule],recentDaily:[]};
  // Antes de publicidad cada venta deja 63,6 %; la publicidad se lleva más.
  const ads=cashflow({...base,metrics:{revenue:1000000,productCost:300000,shipping:36000,commissions:0,taxes:0,orders:20,totalAdSpend:700000}});
  assert.ok(ads.margin<0&&ads.marginBeforeAds>0);
  assert.equal(noBreakEvenReason(ads),'publicidad');
  assert.match(NO_BREAK_EVEN_TEXT.publicidad,/publicidad se lleva más/);
  const costs=cashflow({...base,metrics:{revenue:1000000,productCost:1100000,shipping:0,commissions:0,taxes:0,orders:20}});
  assert.equal(noBreakEvenReason(costs),'costos');
  const fine=cashflow({...base,metrics:{revenue:1000000,productCost:300000,shipping:0,commissions:0,taxes:0,orders:20}});
  assert.equal(noBreakEvenReason(fine),null);
  assert.equal(noBreakEvenReason(cashflow({...base,rules:[],metrics:{revenue:1000000,productCost:300000,shipping:0,commissions:0,taxes:0,orders:20}})),'sin-gastos-fijos');
  assert.equal(noBreakEvenReason(cashflow({...base,metrics:{revenue:0,productCost:0,shipping:0,commissions:0,taxes:0,orders:0}})),'sin-ventas');
});

const campaign=(name,active,profit)=>({key:`meta:${name}`,channel:'meta',name,active,spend:100000,revenue:100000,roas:1,breakEvenRoas:1.6,margin:0.6,profit,verdict:profit<0?'pierde':'gana',dailyBudget:null});

test('campaign alerts only talk about active campaigns; paused ones are mentioned apart',()=>{
  const base={metrics:null,previous:null,quality:null,adsConnected:true,products:[],missingCosts:0,settings:defaultAlertSettings,money};
  const alert=buildAlerts({...base,campaigns:[campaign('ABO Ganadores Mayo',false,-99054),campaign('DEOS Testing',true,-244019),campaign('Otra',true,-1000)]}).find(item=>item.id==='campaigns');
  assert.equal(alert.title,'2 campañas activas pierden plata');
  assert.match(alert.detail,/La que más pierde es DEOS Testing: \$ 244\.019\./);
  assert.match(alert.detail,/1 campaña ya pausada perdió \$ 99\.054/);
  assert.equal(buildAlerts({...base,campaigns:[campaign('ABO Ganadores Mayo',false,-99054)]}).some(item=>item.id==='campaigns'),false,'solo pausadas: no hay nada que hacer');
});

test('Acciones never says to scale an ad of a losing campaign and calls its profit an estimate',()=>{
  const ad=(id,campaignName,extra)=>({adId:id,name:id,campaign:campaignName,adset:'Frío',status:'ACTIVE',kind:'video',thumbnail:null,spend:100000,impressions:10000,linkClicks:150,purchases:5,purchaseValue:600000,purchasesClick:5,purchaseValueClick:600000,videoViews3s:3000,thruplays:600,...extra});
  const ads=[ad('UGC Sillon','DEOS Testing'),ad('Ganador','Ventas'),ad('Pausado','Ventas',{status:'PAUSED'})];
  const actions=creativeActions({ads,campaigns:[campaign('DEOS Testing',true,-244019),campaign('Ventas',true,5000)],margin:0.6,averageTicket:50000,periodText:creativePeriodText(7,false),money});
  const titles=actions.map(item=>item.title);
  assert.ok(titles.includes('Subile presupuesto a “Ganador”'));
  assert.ok(!titles.some(title=>title.includes('UGC Sillon')),'su campaña pierde plata');
  assert.ok(!titles.some(title=>title.includes('Pausado')),'solo activos');
  const scale=actions.find(item=>item.title.includes('Ganador'));
  assert.match(scale.detail,/de ganancia estimada en los últimos 7 días\.$/);
  assert.doesNotMatch(scale.detail,/ganancia real|30 días/);
});

test('the creatives query follows the panel period',()=>{
  assert.deepEqual(creativeRange({days:'7'},'2026-12-15'),{since:'2026-12-09',until:'2026-12-15',days:7,custom:false});
  assert.deepEqual(creativeRange({start:'2026-11-01',end:'2026-11-30'},'2026-12-15'),{since:'2026-11-01',until:'2026-11-30',days:30,custom:true});
  assert.equal(creativeRange({start:'2026-12-01',end:'2027-01-10'},'2026-12-15').until,'2026-12-15','nunca después de hoy');
  assert.equal(creativeRange({days:'abc'},'2026-12-15').days,30);
  assert.equal(creativePeriodText(30,true),'en el período elegido');
});

test('one comparison base per period for every card',()=>{
  assert.equal(comparisonBase(undefined),'cargando');
  assert.equal(comparisonBase({totalOrders:2,totalRevenue:90000}),'no');
  assert.equal(comparisonBase({totalOrders:30,totalRevenue:900000}),'si');
});

test('the breakdown rounds so that revenue minus costs is exactly the profit shown',()=>{
  // 3.025.195 − costos = 162.308 (sin el ajuste, la resta a mano daba 162.309).
  const parts=[498000.4,315049.4,330338.4,0,0,77725.6,1641773.4];
  const revenue=3025195,profit=revenue-parts.reduce((sum,value)=>sum+value,0);
  const rounded=roundParts(parts,Math.round(revenue)-Math.round(profit));
  assert.equal(revenue-rounded.reduce((sum,value)=>sum+value,0),Math.round(profit));
  assert.deepEqual(roundParts([1.2,2.2],100),[1,2],'si no explican el total, redondeo normal');
});

test('chart axes use round numbers and never repeat a value',()=>{
  assert.deepEqual(niceScale(3,{integer:true}).values,[0,1,2,3,4]);
  assert.deepEqual(niceScale(1,{integer:true}).values,[0,1,2,3,4]);
  const money=niceScale(124500).values;
  assert.deepEqual(money,[0,40000,80000,120000,160000]);
  for(const max of [7,13,99,1234,56789,1641773]){const {values}=niceScale(max,{integer:true});assert.equal(new Set(values).size,values.length);assert.ok(values.at(-1)>=max);}
});

test('data quality is not 100 % "excellent" while taxes are $ 0 in every sale',async()=>{
  async function* source(orders){for(const order of orders)yield order;}
  const order={provider:'tiendanube',external_order_id:'1',source_created_at:'2026-12-10T12:00:00Z',payment_status:'paid',status:'open',total:1000,product_cost:400,item_count:1,missing_product_costs:0,payment_method:'transferencia',source_shipping_cost:100,currency:'ARS'};
  const run=async taxPercent=>(await summarizeOrders(source([order]),costSettings({commission_percent:3,tax_percent:taxPercent}),[],30,{orders:1,revenue:1000},true,new Date('2026-12-15T03:00:00Z'))).quality;
  const withTaxes=await run(3);
  const zero=await run(0);
  assert.ok(zero.score<=89&&zero.status!=='excellent',`score ${zero.score}`);
  assert.ok(withTaxes.score>zero.score||withTaxes.score===100,`score ${withTaxes.score}`);
});

test('new panel texts have English and Portuguese translations',async()=>{
  const {readFile}=await import('node:fs/promises');
  const {buildDictionary,translateText}=await import('../lib/ui-translate.ts');
  const en=buildDictionary('en',JSON.parse(await readFile(new URL('../lib/i18n/ui-en.json',import.meta.url),'utf8')));
  const pt=buildDictionary('pt',JSON.parse(await readFile(new URL('../lib/i18n/ui-pt.json',import.meta.url),'utf8')));
  for(const source of ['Pendiente de pago','de ganancia conocida.','ROAS Google','2 campañas activas pierden plata','Este mes la publicidad se lleva más de lo que dejan las ventas. Revisá el gasto en anuncios.',NO_BREAK_EVEN_TEXT.publicidad,'3 ventas recientes con Pago Nube todavía no tienen fecha de cobro.']){
    assert.ok(translateText(en,source),`${source} en inglés`);
    assert.ok(translateText(pt,source),`${source} en portugués`);
  }
  assert.equal(translateText(en,'Gana bien por encima de tu equilibrio: ROAS 2,4x contra 1,6x. Dejó $ 1.000 de ganancia estimada en los últimos 7 días.'),'Well above your break-even: ROAS 2.4x vs 1.6x. It left $ 1.000 of estimated profit in the last 7 days.');
});
