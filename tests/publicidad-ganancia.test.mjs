import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';

// Los módulos de lib importan sin extensión ('./ad-currency'): se resuelven a .ts.
registerHooks({resolve(specifier,context,next){
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
}});
const {rateOn,usdRateOn,conversionFactor,convertDaily,periodFactors,adSpendGaps,parseRateHistory,asUsdRateKind,CARD_SURCHARGE}=await import('../lib/ad-currency.ts');
const {countAccountsAds,countPlatformAds}=await import('../lib/counted-ads.ts');
const {orderAdShare,perOrder,breakEvenRoas,roasForTarget,roasVerdict,nameTokens,allocateProductAds,groupProducts,productAdRows}=await import('../lib/ad-allocation.ts');
const {refundView}=await import('../lib/refund-display.ts');

const close=(actual,expected,message)=>assert.ok(Math.abs(actual-expected)<1e-6,`${message??''} ${actual} != ${expected}`);
const points=[{date:'2026-12-12',sell:1450},{date:'2026-12-15',sell:1455},{date:'2026-12-16',sell:1460}];

test('each day uses its own dollar, or the last business day before it',()=>{
  assert.equal(rateOn(points,'2026-12-15'),1455);
  // Sábado y domingo: el viernes 12.
  assert.equal(rateOn(points,'2026-12-14'),1450);
  // Más nuevo que la lista: el último, hasta 10 días.
  assert.equal(rateOn(points,'2026-12-26'),1460);
  assert.equal(rateOn(points,'2026-12-27'),null);
  // Más viejo que la lista: el primero, hasta 10 días.
  assert.equal(rateOn(points,'2026-12-05'),1450);
  assert.equal(rateOn(points,'2026-11-20'),null);
  assert.equal(rateOn([],'2026-12-15'),null);
  close(usdRateOn(points,'2026-12-15','tarjeta'),1455*(1+CARD_SURCHARGE));
  assert.equal(usdRateOn(points,'2026-12-15','oficial'),1455);
  assert.equal(asUsdRateKind('mep'),'mep');assert.equal(asUsdRateKind('blue'),'tarjeta');
});

test('spend is converted only between ARS and USD, never guessed',()=>{
  assert.equal(conversionFactor('ARS','ARS','2026-12-15',[],'oficial'),1);
  assert.equal(conversionFactor('USD','ARS','2026-12-15',points,'oficial'),1455);
  close(conversionFactor('ARS','USD','2026-12-15',points,'oficial'),1/1455);
  assert.equal(conversionFactor('EUR','ARS','2026-12-15',points,'oficial'),null);
  assert.equal(conversionFactor('','ARS','2026-12-15',points,'oficial'),null);
  assert.equal(conversionFactor('USD','ARS','2026-12-15',[],'oficial'),null);
});

test('daily conversion uses the rate of each day and reports days without a rate',()=>{
  const result=convertDaily([{date:'2026-12-15',spend:10,value:30},{date:'2026-12-16',spend:20,value:0},{date:'2027-02-01',spend:5}],'USD','ARS',points,'oficial');
  close(result.spend,10*1455+20*1460);
  close(result.value,30*1455);
  assert.equal(result.rawSpend,35);
  assert.deepEqual(result.missingDays,['2027-02-01']);
  // Campañas: factor promedio ponderado, así la suma de campañas da el total convertido.
  const factors=periodFactors(result,1500);
  close(factors.spend*result.rawSpend,result.spend);
  assert.equal(periodFactors({spend:0,value:0,rawSpend:0,rawValue:0},1500).spend,1500);
});

test('rate history keeps valid positive quotes from the house, sorted',()=>{
  const raw=[{casa:'oficial',fecha:'2026-12-16',venta:1460},{casa:'oficial',fecha:'2026-12-15',venta:'1455'},{casa:'blue',fecha:'2026-12-15',venta:1500},{casa:'oficial',fecha:'2026-02-30',venta:1},{casa:'oficial',fecha:'2026-12-14',venta:0},{casa:'oficial',fecha:'2020-01-01',venta:60}];
  assert.deepEqual(parseRateHistory(raw,'oficial','2025-01-01','2026-12-20'),[{date:'2026-12-15',sell:1455},{date:'2026-12-16',sell:1460}]);
  assert.throws(()=>parseRateHistory({},'oficial','2025-01-01','2026-12-20'));
});

test('all counted Meta accounts are summed in store currency, campaigns add up to the total',()=>{
  const accounts=[{external_account_id:'act_ars',name:'Pesos',currency:'ARS'},{external_account_id:'act_usd',name:'Dólares',currency:'USD'}];
  const daily=[{account:'act_ars',date:'2026-12-15',spend:1000,value:3000,purchases:2},{account:'act_usd',date:'2026-12-15',spend:10,value:20,purchases:1},{account:'act_usd',date:'2026-12-16',spend:5,value:0}];
  const campaign=(account,id,spend,value)=>({account,external_campaign_id:id,name:id,status:'ACTIVE',effective_status:'ACTIVE',daily_budget:2,adset_daily_budget:0,spend,purchases:0,purchase_value:value});
  const result=countAccountsAds({accounts,daily,campaigns:[campaign('act_ars','a',1000,3000),campaign('act_usd','u1',9,20),campaign('act_usd','u2',6,0)],storeCurrency:'ARS',points,kind:'oficial',today:'2026-12-16'});
  close(result.spend,1000+10*1455+5*1460);
  close(result.value,3000+20*1455);
  assert.equal(result.purchases,3);
  assert.equal(result.converted,true);assert.equal(result.missingDays,0);
  close(result.campaigns.reduce((sum,row)=>sum+row.spend,0),result.spend);
  close(result.campaigns.reduce((sum,row)=>sum+row.purchase_value,0),result.value);
  // El presupuesto diario se pasa con el dólar de hoy.
  assert.equal(result.campaigns.find(row=>row.external_campaign_id==='u1').daily_budget,2*1460);
  assert.deepEqual(result.daily.map(row=>row.date),['2026-12-15','2026-12-16']);
  close(result.daily[0].spend,1000+10*1455);
  // Sin cotizaciones, la cuenta en dólares no suma nada (ni sus campañas) y se avisa.
  const none=countAccountsAds({accounts,daily,campaigns:[campaign('act_usd','u1',9,20)],storeCurrency:'ARS',points:[],kind:'oficial',today:'2026-12-16'});
  assert.equal(none.spend,1000);assert.equal(none.missingDays,2);assert.equal(none.campaigns.length,0);
});

test('TikTok or Google in dollars are converted the same way; same currency is untouched',()=>{
  const usd=countPlatformAds({currency:'USD',daily:[{date:'2026-12-15',spend:10,value:40}],storeCurrency:'ARS',points,kind:'tarjeta',today:'2026-12-16'});
  close(usd.spend,10*1455*1.3);assert.equal(usd.converted,true);
  close(usd.factors.spend*10,usd.spend);
  const ars=countPlatformAds({currency:'ARS',daily:[{date:'2026-12-15',spend:700}],storeCurrency:'ARS',points:[],kind:'tarjeta',today:'2026-12-16'});
  assert.equal(ars.spend,700);assert.equal(ars.converted,false);assert.equal(ars.factors.spend,1);
  const unknown=countPlatformAds({currency:'',daily:[{date:'2026-12-15',spend:700}],storeCurrency:'ARS',points,kind:'tarjeta',today:'2026-12-16'});
  assert.equal(unknown.spend,0);assert.equal(unknown.missingDays,1);
});

test('months with sales and $0 ads are flagged only when other months spent over 10 %',()=>{
  const months=[{month:'2026-04',revenue:5365531,adSpend:0},{month:'2026-05',revenue:7218235,adSpend:0},{month:'2026-11',revenue:3000000,adSpend:1110000},{month:'2026-12',revenue:3165407,adSpend:1764181},{month:'2026-03',revenue:0,adSpend:0}];
  const gaps=adSpendGaps(months);
  assert.deepEqual(gaps.flagged,['2026-04','2026-05']);
  assert.deepEqual(gaps.reference.map(row=>row.month),['2026-12','2026-11']);
  close(gaps.reference[1].share,0.37);
  const reviewed=adSpendGaps(months,['2026-04']);
  assert.deepEqual(reviewed.flagged,['2026-05']);assert.deepEqual(reviewed.reviewed,['2026-04']);
  // Si ningún mes pasa el 10 %, no hay aviso.
  assert.deepEqual(adSpendGaps([{month:'2026-04',revenue:1000,adSpend:0},{month:'2026-05',revenue:1000,adSpend:100}]).flagged,[]);
});

test('ads per sale: equal split or by sale value, both add up to the total',()=>{
  assert.equal(orderAdShare('igual',1764181,36,3165407,93498),1764181/36);
  close(orderAdShare('proporcional',1764181,36,3165407,93498),93498*1764181/3165407);
  assert.equal(orderAdShare('igual',0,36,3165407,93498),0);
  assert.equal(orderAdShare('igual',100,0,0,10),null);
  const sales=[100,300,600],total=sales.reduce((a,b)=>a+b,0);
  close(sales.reduce((sum,sale)=>sum+orderAdShare('proporcional',500,3,total,sale),0),500);
});

test('profit per order and the ROAS needed for a target are consistent with the break-even',()=>{
  const numbers=perOrder({revenue:3165407,orders:36,profitBeforeAds:1990556,adSpend:1764181});
  close(numbers.ticket,3165407/36);close(numbers.profit,(1990556-1764181)/36);
  assert.equal(perOrder({revenue:0,orders:0,profitBeforeAds:0,adSpend:0}),null);
  const min=breakEvenRoas(3165407,1990556);
  close(min,3165407/1990556);
  // Con objetivo $ 0, el ROAS pedido es justo el mínimo para no perder.
  close(roasForTarget(numbers.ticket,numbers.beforeAds,0).roas,min);
  const target=roasForTarget(numbers.ticket,numbers.beforeAds,20000);
  close(target.allowed,numbers.beforeAds-20000);close(target.roas,numbers.ticket/(numbers.beforeAds-20000));
  assert.equal(roasForTarget(numbers.ticket,numbers.beforeAds,numbers.beforeAds+1).roas,null);
  assert.equal(breakEvenRoas(1000,0),null);
  assert.equal(roasVerdict(1.5,1.59),'pierde');assert.equal(roasVerdict(1.6,1.59),'limite');assert.equal(roasVerdict(1.84,1.59),'rentable');
});

test('campaign names send their spend to the product they mention; the rest goes by sales',()=>{
  assert.deepEqual(nameTokens('DEOS | Conversiones | Black Friday 2026'),['deos']);
  assert.ok(nameTokens('Desodorante corporal Deos™').includes('deos'));
  const products=[{key:'deos',name:'Desodorante corporal Deos™',revenue:3140120},{key:'mask',name:'Mascara Hidrogel Bio-Colageno',revenue:15099},{key:'mask4',name:'Mascara Hidrogel Bio-Colageno x4',revenue:10188},{key:'idle',name:'Jabón',revenue:0}];
  const campaigns=[{name:'DEOS conversiones',spend:1500000},{name:'Retargeting general',spend:200000}];
  const total=1764181;
  const byName=allocateProductAds(products,campaigns,total,'campanas');
  const sum=[...byName.ads.values()].reduce((a,b)=>a+b,0);
  close(sum,total,'todo el gasto queda repartido');
  assert.equal(byName.matchedCampaigns,1);
  close(byName.byName,1500000);
  const soldRevenue=3140120+15099+10188;
  close(byName.ads.get('deos'),1500000+264181*3140120/soldRevenue);
  assert.equal(byName.ads.get('idle'),0);
  const bySales=allocateProductAds(products,campaigns,total,'ventas');
  close(bySales.ads.get('mask'),total*15099/soldRevenue);
  // Una campaña que nombra un producto sin ventas le carga todo a ese producto.
  const idle=allocateProductAds(products,[{name:'Jabón artesanal',spend:100}],100,'campanas');
  assert.equal(idle.ads.get('idle'),100);
  // Sin ventas ni campañas con nombre, no se reparte nada y queda sin asignar.
  assert.equal(allocateProductAds([{key:'x',name:'X',revenue:0}],[],50,'ventas').unassigned,50);
});

test('product rows after ads: final profit, minimum ROAS and state',()=>{
  const variants=[
    {provider:'tiendanube',external_product_id:'1',product_name:'Deos',revenue:3000,profit:1800,units_sold:3,orders:3,cost_source:'manual'},
    {provider:'tiendanube',external_product_id:'1',product_name:'Deos',revenue:1000,profit:600,units_sold:1,orders:1,cost_source:'manual'},
    {provider:'tiendanube',external_product_id:'2',product_name:'Mask',revenue:1000,profit:100,units_sold:1,orders:1,cost_source:'sin_costo'},
    {provider:'tiendanube',external_product_id:'3',product_name:'Nada',revenue:0,profit:0,units_sold:0,orders:0},
  ];
  const grouped=groupProducts(variants);
  const rows=productAdRows(grouped,new Map([['tiendanube:1',2000],['tiendanube:2',100]]));
  const deos=rows.find(row=>row.key==='tiendanube:1');
  assert.equal(deos.before,2400);assert.equal(deos.final,400);close(deos.minRoas,4000/2400);assert.equal(deos.roas,2);assert.equal(deos.state,'rentable');
  assert.equal(rows.find(row=>row.key==='tiendanube:2').state,'falta-costo');
  assert.equal(rows.find(row=>row.key==='tiendanube:3').state,'sin-publicidad');
  const losing=productAdRows(grouped,new Map([['tiendanube:1',3000]]))[0];
  assert.equal(losing.final,-600);assert.equal(losing.state,'pierde');
});

test('refunds are never green: grey without loss, red with loss, amber to review',()=>{
  const adjustment=kind=>({version:1,kind,shipping:0,fees:0,taxes:0,extra:0,confirmedAt:'2026-12-15T10:00:00.000Z'});
  const notShipped=refundView({refund_adjustment:adjustment('full_not_shipped'),refund_loss:0});
  assert.equal(notShipped.tone,'p-n');assert.equal(notShipped.quality,'Reembolso total · el producto no se perdió · sin pérdida');
  const kept=refundView({refund_adjustment:adjustment('full_keep_product'),refund_loss:18400});
  assert.equal(kept.tone,'p-r');assert.equal(kept.loss,18400);assert.equal(kept.quality,'Reembolso total · el producto no volvió');
  const review=refundView({refund_adjustment:null,refund_loss:null});
  assert.equal(review.tone,'p-a');assert.equal(review.loss,null);assert.equal(review.label,'Devolución por revisar');
  assert.equal(refundView({refund_adjustment:adjustment('full_keep_product'),refund_loss:null}).quality,'Reembolso total · falta el costo del producto');
});
