import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
registerHooks({resolve(specifier,context,next){try{return next(specifier,context);}catch(error){if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.'))return next(`${specifier}.ts`,context);throw error;}}});
const {saleArrival,arrivalReport,arrivalTips,withAdSpend}=await import('../lib/sale-origin.ts');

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
