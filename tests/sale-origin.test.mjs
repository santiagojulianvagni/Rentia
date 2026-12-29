import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
registerHooks({resolve(specifier,context,next){try{return next(specifier,context);}catch(error){if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.'))return next(`${specifier}.ts`,context);throw error;}}});
const {saleArrival,arrivalReport,arrivalSummary,arrivalBuckets,arrivalTips,shareOrders,withAdSpend}=await import('../lib/sale-origin.ts');
const {arrivalBook}=await import('../lib/arrival-book.ts'),{originWorth}=await import('../lib/origin-worth.ts');

const NOW='2026-12-20T12:00:00.000Z';
const base={provider:'tiendanube',storefront:'store',syncedAt:NOW};
const meta=(campaign,ad,extra='')=>`utm_source=ig&utm_medium=paid_social&utm_campaign=${encodeURIComponent(campaign)}&utm_content=${encodeURIComponent(ad)}${extra}`;
let id=0;
const sale=(landingUtm,total,profit,more={})=>({...base,landingUtm,id:String(++id),number:String(4000+id),createdAt:`2026-12-${String(10+id%10).padStart(2,'0')}T12:00:00.000Z`,total,profit,...more});
const spend=(value=0,manual=0,connected=false)=>({spend:value,manual,connected});
const none={meta:spend(),google:spend(),tiktok:spend()};
const run=input=>arrivalReport({campaigns:[],spend:none,metaPurchases:null,...input});

test('a sale says its channel, campaign and ad; Mercado Libre and manual sales have no arrival',()=>{
  const arrival=saleArrival({...base,landingUtm:meta('Testing Creativos','UGC todo el día','&utm_id=55&utm_term=Mujeres')});
  assert.deepEqual([arrival.key,arrival.label,arrival.campaign,arrival.ad,arrival.adset,arrival.campaignId],['meta_ads','Anuncio de Meta','Testing Creativos','UGC todo el día','Mujeres','55']);
  assert.equal(saleArrival({...base,landingUtm:'utm_source=ig&utm_medium=bio'}).label,'Instagram sin pagar');
  assert.equal(saleArrival({...base,landingUtm:''}).key,'none');
  assert.equal(saleArrival({...base,landingUtm:null,syncedAt:'2026-01-01T00:00:00Z'}).key,'none');
  assert.equal(saleArrival({...base,provider:'mercadolibre',landingUtm:null}),null);
  assert.equal(saleArrival({...base,storefront:'pos',landingUtm:null}),null);
});

test('names that come encoded twice or with the Meta braces unreplaced are cleaned',()=>{
  assert.equal(saleArrival({...base,landingUtm:'utm_source=ig&utm_medium=paid&utm_campaign=Pack%2520x2'}).campaign,'Pack x2');
  assert.equal(saleArrival({...base,landingUtm:'utm_source=ig&utm_medium=paid&utm_campaign=%7B%7Bcampaign.name%7D%7D'}).campaign,null);
});

test('the report adds up per channel, campaign and ad, and subtracts what each campaign spent',()=>{
  const report=run({
    orders:[sale(meta('Testing','UGC'),1000,400),sale(meta('testing ','ugc'),1000,400),sale(meta('Testing','Pack'),2000,900),sale('',500,200),sale(null,900,100,{provider:'mercadolibre'})],
    campaigns:[{channel:'meta',id:'1',name:'Testing',spend:600},{channel:'meta',id:'2',name:'Remarketing',spend:300},{channel:'meta',id:'3',name:'Vieja',spend:0}],
    spend:{...none,meta:spend(1000,100,true)},metaPurchases:7.2,
  });
  assert.deepEqual([report.total,report.known,report.unknown,report.outside],[4,3,1,1]);
  assert.deepEqual(report.meta,{claimed:7,arrived:3});
  const [row,unknown]=report.rows;
  assert.deepEqual([row.key,row.orders,row.revenue,row.profit,row.spend,row.result],['meta_ads',3,4000,1700,1000,700]);
  assert.deepEqual(row.groups.map(group=>[group.kind,group.name,group.orders,group.spend,group.result]),[['campaign','Testing',3,600,1100],['campaign','Remarketing',0,300,-300],['manual',null,0,100,-100]]);
  assert.equal(row.groups.reduce((sum,group)=>sum+group.result,0),row.result);
  assert.deepEqual(row.groups[0].ads.map(ad=>[ad.name,ad.orders]),[['UGC',2],['Pack',1]]);
  assert.deepEqual([unknown.key,unknown.orders,unknown.result],['none',1,null]);
  assert.equal(report.sales.length,4);
});

test('a renamed campaign is joined by its number, and one without spend shows no result',()=>{
  const report=run({orders:[sale(meta('Nombre viejo','A','&utm_id=9'),1000,400),sale(meta('De otra cuenta','B'),1000,300)],campaigns:[{channel:'meta',id:'9',name:'Nombre nuevo',spend:100}],spend:{...none,meta:spend(100,0,true)}});
  assert.deepEqual(report.rows[0].groups.map(group=>[group.name,group.result]),[['Nombre nuevo',300],['De otra cuenta',null]]);
});

test('without the platform connected the spend is unknown, never zero',()=>{
  const [row]=run({orders:[sale('utm_source=google&utm_medium=cpc&utm_campaign=Marca',1000,400)]}).rows;
  assert.deepEqual([row.key,row.spend,row.result],['google_ads',null,null]);
});

test('unpaid channels keep all their profit and are split by network',()=>{
  const [row]=run({orders:[sale('utm_source=ig&utm_medium=bio',1000,400),sale('utm_source=instagram&utm_medium=story',500,100),sale('utm_source=google&utm_medium=organic',500,150)]}).rows;
  assert.deepEqual([row.key,row.spend,row.result],['social',null,650]);
  assert.deepEqual(row.groups.map(group=>[group.name,group.orders,group.result]),[['Instagram sin pagar',2,500],['Google sin pagar',1,150]]);
});

test('ad spend is shared in the store currency and ads without sales appear',()=>{
  const report=run({orders:[sale(meta('Testing','UGC'),1000,400)],campaigns:[{channel:'meta',id:'1',name:'Testing',spend:9000}],spend:{...none,meta:spend(9000,0,true)}});
  const ads=withAdSpend(report.rows[0].groups[0],[{campaignId:'1',ad:'UGC',spend:4},{campaignId:'1',ad:'Pack',spend:2},{campaignId:'8',ad:'Otra',spend:50}]);
  assert.deepEqual(ads.map(ad=>[ad.name,ad.orders,ad.spend]),[['UGC',1,6000],['Pack',0,3000]]);
});

test('a loss that unnamed ad sales could cover is unknown, not a loss, and it asks for the mark',()=>{
  const blind=Array.from({length:4},()=>sale('utm_source=ig&utm_medium=paid_social',1000,400));
  const input={orders:blind,campaigns:[{channel:'meta',id:'1',name:'A',spend:1500},{channel:'meta',id:'2',name:'B',spend:5000}],spend:{...none,meta:spend(6500,0,true)}};
  const report=run(input),groups=report.rows[0].groups.filter(group=>group.kind==='campaign');
  assert.deepEqual(groups.map(group=>[group.name,group.result,group.unsure]),[['B',-5000,false],['A',-1500,true]]);
  assert.deepEqual(arrivalTips(report).map(tip=>[tip.kind,tip.name??tip.orders]),[['unnamed',4],['losing','B']]);
});

test('tips: the campaign that loses most, the best unpaid source and missing data',()=>{
  const free=Array.from({length:3},()=>sale('utm_source=ig&utm_medium=bio',1000,400)),blind=Array.from({length:7},()=>sale('',1000,400));
  const report=run({orders:[...free,...blind],campaigns:[{channel:'meta',id:'1',name:'A',spend:100},{channel:'meta',id:'2',name:'B',spend:500}],spend:{...none,meta:spend(600,0,true)}});
  assert.deepEqual(arrivalTips(report).map(tip=>[tip.kind,tip.name]),[['losing','B'],['free','Instagram sin pagar'],['unknown',undefined]]);
});

test('ad sales without a campaign are split by what Meta claims for each one, marked as estimated, and the total never changes',()=>{
  const orders=[sale(meta('Ganadores','A'),1000,400),...Array.from({length:21},()=>sale('fbclid=1',1000,500))];
  const report=run({orders,campaigns:[{channel:'meta',id:'1',name:'Ganadores',spend:1000,claimed:6},{channel:'meta',id:'2',name:'Testing',spend:9000,claimed:22},{channel:'meta',id:'3',name:'Nada',spend:300,claimed:0}],spend:{...none,meta:spend(10300,0,true)}});
  const row=report.rows[0],[testing,winners,nothing,rest]=row.groups;
  // Extra que se anota Meta: Ganadores 5 (6 − 1 vista) y Testing 22 → 21 ventas: 4 y 17.
  assert.deepEqual([testing.name,testing.orders,testing.est.orders,testing.result],['Testing',0,17,17*500-9000]);
  assert.deepEqual([winners.name,winners.orders,winners.est.orders,winners.result],['Ganadores',1,4,400+4*500-1000]);
  assert.deepEqual([nothing.name,nothing.est,nothing.result,nothing.unsure],['Nada',null,-300,false]);
  assert.deepEqual([rest.kind,rest.orders,row.shared],['noName',21,true]);
  assert.equal(testing.result+winners.result+nothing.result,row.result);
  assert.deepEqual(arrivalTips(report).map(tip=>[tip.kind,tip.name,tip.estimated]),[['unnamed',undefined,undefined],['winning','Ganadores',true],['losing','Testing',true]]);
  // Dentro de la campaña, sus anuncios suman lo mismo que ella.
  const ads=withAdSpend(testing,[{campaignId:'2',ad:'UGC',spend:3,claimed:20},{campaignId:'2',ad:'Pack',spend:1,claimed:2}]);
  assert.deepEqual(ads.map(ad=>[ad.name,ad.est.orders]),[['UGC',15],['Pack',2]]);
  assert.equal(ads.reduce((sum,ad)=>sum+ad.est.profit-ad.spend,0),testing.result);
});

test('orders are shared whole, never to someone without weight',()=>{
  assert.deepEqual(shareOrders(10,[1,1,1]),[4,3,3]);assert.deepEqual(shareOrders(2,[0,5,0]),[0,2,0]);
  assert.equal(shareOrders(3,[0,0]),null);assert.equal(shareOrders(0,[1]),null);
});

test('the answer on top: money back per peso, and what changes if the unknown sales also came from ads',()=>{
  const paid=Array.from({length:6},()=>sale(meta('A','a'),1000,140)),blind=Array.from({length:3},()=>sale('',1000,100)),spent=value=>({...none,meta:spend(value,0,true)});
  const answer=value=>run({orders:[...paid,...blind],spend:spent(value)}).ads;
  assert.deepEqual([answer(1000).state,answer(1000).result,answer(1000).perPeso,answer(1000).best],['a',-160,.84,140]);
  assert.equal(answer(800).state,'g');assert.equal(answer(2000).state,'r');assert.equal(run({orders:paid}).ads,null);
  const summary=arrivalSummary(run({orders:[...paid,...blind],spend:spent(1000)}));
  assert.deepEqual([summary.total,summary.known,summary.ads.result,summary.orders.meta_ads],[9,6,-160,6]);
});

test('a sale without a mark from someone who had already bought says how they came the first time; new and returning are counted',()=>{
  const first={...base,landingUtm:meta('A','a')},back={customerKey:'k1',firstOrderAt:'2026-10-01T12:00:00.000Z',first};
  const report=run({orders:[sale('',1000,300,back),sale('',1000,300,{customerKey:'k2',firstOrderAt:'2026-10-02T12:00:00.000Z',first:{...base,landingUtm:''}}),sale('utm_source=ig&utm_medium=bio',1000,300,back),
    sale(meta('A','a'),1000,300,{customerKey:'k3',createdAt:'2026-12-15T12:00:00.000Z',firstOrderAt:'2026-12-15T12:00:00.000Z',first}),sale('',1000,300)]});
  const row=key=>report.rows.find(item=>item.key===key);
  assert.deepEqual([report.unknown,row('known').orders,row('known').back],[1,2,2]);
  assert.deepEqual(row('known').groups.map(group=>[group.name,group.orders]),[['Anuncios de Meta',1],[null,1]]);
  assert.deepEqual([row('social').fresh,row('social').back,row('meta_ads').fresh,row('meta_ads').back],[0,1,1,0]);
  assert.deepEqual([row('none').fresh,row('none').back],[0,0]);
  assert.deepEqual(report.sales.filter(item=>item.arrival.key==='known').map(item=>item.first).sort(),['Anuncio de Meta',null]);
});

test('products per side, days and buckets',()=>{
  const items=[{name:'Crema',image:null,quantity:2,revenue:900},{name:'crema',image:'x.png',quantity:1,revenue:100}];
  const report=run({orders:[sale(meta('A','a'),1000,300,{items,createdAt:'2026-12-02T02:00:00.000Z'}),sale('',500,-50,{createdAt:'2026-12-09T12:00:00.000Z'})],daily:[{date:'2026-12-01',spend:200},{date:'2026-12-08',spend:50}]});
  assert.deepEqual(report.rows[0].products,[{name:'Crema',image:'x.png',orders:1,units:3,revenue:1000}]);
  assert.equal(report.sales.find(item=>item.total===1000).what,'2 × Crema + 1 × crema');
  // 02:00 UTC todavía es el día anterior en Argentina.
  assert.deepEqual(report.days,[{date:'2026-12-01',spend:200,orders:{meta_ads:1},profit:{meta_ads:300}},{date:'2026-12-08',spend:50,orders:{},profit:{}},{date:'2026-12-09',spend:0,orders:{none:1},profit:{none:-50}}]);
  assert.deepEqual(arrivalBuckets(report.days,'2026-12-01','2026-12-10',7).map(item=>[item.date,item.until,item.spend]),[['2026-12-01','2026-12-07',200],['2026-12-08','2026-12-10',50]]);
  assert.deepEqual(arrivalBuckets(report.days,'2026-11-20','2026-12-10','month').map(item=>[item.date,item.until,item.spend]),[['2026-11-20','2026-11-30',0],['2026-12-01','2026-12-10',250]]);
  const [sides,list,daily]=arrivalBook(report,text=>text);
  for(const sheet of [sides,list,daily])for(const row of sheet.rows)assert.equal(row.length,sheet.headers.length,sheet.name);
  assert.deepEqual([list.rows.length,daily.rows.length,sides.bold],[2,3,[0,2]]);
});

test('better customers: same people and same math as the customer value, by the side of their first purchase',()=>{
  const at=day=>`2026-${day}T12:00:00.000Z`,buy=(key,day,first,utm,profit)=>sale(utm,1000,profit,{customerKey:key,createdAt:at(day),firstOrderAt:at(first)});
  const orders=[...Array.from({length:10},(_,index)=>buy(`m${index}`,'11-05','11-05',meta('A','a'),300)),buy('m0','12-01','11-05','',500),...Array.from({length:10},(_,index)=>buy(`i${index}`,'11-06','11-06','utm_source=ig&utm_medium=bio',400)),
    buy('viejo','11-07','2025-01-01'.slice(5),meta('A','a'),9999),buy('u','11-08','11-08','',100),sale(null,1000,50,{provider:'mercadolibre'})];
  orders.at(-3).firstOrderAt='2025-01-01T12:00:00.000Z';
  const view=originWorth({orders,spend:{meta:4000,google:0,tiktok:0},start:'2026-01-01'}),[ads,free,unknown]=view.rows;
  assert.deepEqual([view.customers,view.unknown],[21,1]);
  assert.deepEqual([ads.key,ads.customers,ads.first,ads.later,ads.worth,ads.cost,ads.left,ads.back],['meta_ads',10,300,50,350,400,-50,.1]);
  assert.equal(Math.round(ads.costIfUnknown),364);
  assert.deepEqual([free.key,free.worth,free.cost,free.small],['social',400,null,false]);assert.deepEqual([unknown.key,unknown.small],['none',true]);
  assert.deepEqual(view.best,{label:'Redes y Google sin pagar',other:'Anuncios de Meta',extra:50});
  assert.deepEqual(view.sources.map(item=>[item.source,item.customers]),[['ig',20]]);
});
