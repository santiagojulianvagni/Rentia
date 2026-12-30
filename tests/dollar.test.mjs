import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createTestDatabase} from './helpers/postgres.mjs';

// Cotización dólar: qué se usa si la fuente no contesta, en qué cambia y cuánto afecta si sube.
const ts=(await import('typescript')).default;
registerHooks({resolve(specifier,context,next){
  if(specifier.endsWith('server/http/route')){const handler=JSON.stringify(new URL('../server/http/handler.ts',import.meta.url).href);return {url:'data:text/javascript,'+encodeURIComponent(`import {createRoute} from ${handler};export {HttpError,validate} from ${handler};export const route=createRoute({getUser:async()=>({id:'s',role:'owner'}),canManage:()=>true,publicOrigin:()=>'https://www.rentiaapp.com',logError:entry=>console.error(entry)});`),shortCircuit:true};}
  if(specifier==='next/server')return next('next/server.js',context);
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
},load(url,context,next){
  if(!url.startsWith('file:')||!url.endsWith('.ts'))return next(url,context);
  return {format:'module',shortCircuit:true,source:ts.transpileModule(readFileSync(fileURLToPath(url),'utf8'),{fileName:fileURLToPath(url),compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText};
}});
const {setDatabase}=await import('../db/client.ts');
const {trustedRate}=await import('../lib/exchange-rates.ts');
const {pendingDollars,dollarProducts,dollarRise,salesInDollars,dollarNotice}=await import('../lib/dollar-use.ts');
const {buildAlerts,defaultAlertSettings}=await import('../lib/alerts.ts');
const routes={};for(const path of ['exchange-rate','live-rates','exchange-history'])routes[path]=await import(`../app/api/finance/${path}/route.ts`);
const call=async(path,method='GET',body,query='')=>{const response=await routes[path][method](new Request(`https://www.rentiaapp.com/api/finance/${path}${query}`,method==='GET'?{}:{method,headers:{'content-type':'application/json',origin:'https://www.rentiaapp.com'},body:JSON.stringify(body)}));return {status:response.status,...await response.json()};};
const near=(value,expected)=>assert.ok(Math.abs(value-expected)<.01,`${value} ≠ ${expected}`);

test('products in dollars: units sold loose and inside a pack without its own dollar cost',()=>{
  const row=(id,usd,extra={})=>({variant_id:id,provider:'tiendanube',product_name:`P${id}`,price:20000,cost_usd:usd,...extra});
  const products=dollarProducts([row(1,5),row(2,null),row(3,4),row(4,9,{rentia_archived:1})],new Map([[1,10],[2,3],[3,2]]),[{storeVariantId:1,meliVariantId:2,same:true,units:2},{storeVariantId:1,meliVariantId:3,same:true}]);
  // La 3 tiene su propio costo en dólares: no se suma otra vez en la 1.
  assert.deepEqual(products.map(item=>[item.variantId,item.units]),[[1,16],[3,2]]);
  const rise=dollarRise({products,expensesUsd:100,adsPesos:50000},1000,10);
  assert.deepEqual([rise.products,rise.expenses,rise.ads,rise.total].map(Math.round),[8800,10000,5000,23800]);
  assert.deepEqual([rise.rows[0].variantId,Math.round(rise.rows[0].next)],[1,5500]);
});

test('pending dollars: only what is still owed of real imports, and dollar accounts',()=>{
  const pay=(amount,paid,currency='USD')=>({amount,paid,currency});
  assert.deepEqual(pendingDollars([{planned:false,payments:[pay(100,true),pay(300,false),pay(9,false,'ARS')]},{planned:true,payments:[pay(500,false)]},{planned:false,payments:[pay(50,true)]}],[{currency:'USD',balance:200},{currency:'ARS',balance:9000}]),{imports:{count:1,usd:300},accounts:{count:1,usd:200}});
});

test('sales in dollars: today versus each day, and nothing when a day has no quote',()=>{
  const points=[{date:'2026-12-01',sell:1000},{date:'2026-12-02',sell:1250}],days=[{date:'2026-12-01',storeRevenue:10000,externalRevenue:0,profit:2000},{date:'2026-12-02',storeRevenue:5000,externalRevenue:5000,profit:1000},{date:'2026-12-03',storeRevenue:0,profit:0}];
  const sales=salesInDollars(days,points,0,2000);
  assert.deepEqual([sales.days,sales.revenue.today,sales.revenue.then,sales.profit.then],[2,10,18,2.8]);
  assert.equal(salesInDollars([{date:'2026-11-01',storeRevenue:10}],points,0,2000),null);
});

test('dollar alerts: a sharp move only matters with dollar costs; an old manual price always',()=>{
  const now=Date.parse('2026-12-29T15:00:00Z'),live={rateType:'official',effectiveRate:1100,weekAgo:1000,status:'live',quotes:{official:{sell:1500}},updatedAt:'2026-12-29T14:00:00Z'};
  assert.equal(dollarNotice(live,0,now),null);
  assert.equal(dollarNotice({...live,effectiveRate:1040},3,now),null);
  assert.equal(dollarNotice({...live,status:'fallback'},3,now),null);
  const move=dollarNotice(live,3,now);near(move.percent,10);
  const [alert]=buildAlerts({metrics:{revenue:0,profit:0,margin:0,orders:0},previous:null,quality:{completeOrders:0,totalOrders:0},adsConnected:false,metaProblem:null,products:[],missingCosts:0,campaigns:[],settings:defaultAlertSettings,money:String,dollar:move}).filter(item=>item.id==='dollar-move');
  assert.match(alert.title,/subió 10,0 % en una semana/);assert.equal(alert.section,'moneda');
  const manual={...live,rateType:'manual',updatedAt:'2026-11-20T14:00:00Z'};
  assert.equal(dollarNotice(manual,0,now).days,39);
  assert.equal(dollarNotice({...manual,updatedAt:'2026-12-20T14:00:00Z'},0,now),null);
});

test('trusted rate: a price from more than a week ago does not rewrite saved costs',()=>{
  const now=Date.parse('2026-12-29T15:00:00Z');
  assert.equal(trustedRate({effectiveRate:1000,status:'fallback',updatedAt:'2026-12-01T00:00:00Z'},now),null);
  assert.equal(trustedRate({effectiveRate:1000,status:'fallback',updatedAt:null},now),null);
  assert.equal(trustedRate({effectiveRate:1000,status:'fallback',updatedAt:'2026-12-27T00:00:00Z'},now),1000);
  assert.equal(trustedRate({effectiveRate:1000,status:'manual',updatedAt:'2026-01-01T00:00:00Z'},now),1000);
});

test('the store dollar: last known price when today has none, the euro follows it, and a manual price rewrites dollar costs',async t=>{
  const {pg,driver}=await createTestDatabase();setDatabase(driver);t.mock.method(console,'warn',()=>undefined);
  await pg.query("INSERT INTO accounts (user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES ('s','s@b.com','Ana','Tienda','2026-01-01','2026-01-01','2026-01-01')");
  const day=ago=>new Date(Date.now()-ago*86_400_000).toISOString().slice(0,10);
  const quote=(casa,venta)=>({casa,compra:venta-10,venta,fechaActualizacion:new Date().toISOString()});
  // Hoy la fuente tiene el oficial pero no el cripto; del cripto hay historial.
  t.mock.method(globalThis,'fetch',async url=>{
    const address=String(url);
    if(address.endsWith('/v1/dolares'))return Response.json([quote('oficial',1500),quote('blue',1800),quote('tarjeta',1950)]);
    if(address.endsWith('/eur'))return Response.json({venta:1650});
    if(address.endsWith('/cripto'))return Response.json([...Array(20).keys()].reverse().map(index=>({casa:'cripto',compra:1,venta:1600+(20-index),fecha:day(index+1)})));
    if(address.endsWith('/oficial'))return Response.json([{casa:'oficial',compra:1,venta:1400,fecha:day(9)},{casa:'oficial',compra:1,venta:1490,fecha:day(1)}]);
    return new Response('',{status:500});
  });
  let live=await call('live-rates');
  assert.deepEqual([live.rateType,live.effectiveRate,live.weekAgo],['official',1500,1400]);
  assert.equal((await call('exchange-rate','PUT',{rateType:'crypto',baseRate:0,adjustmentPercent:0})).status,200);
  live=await call('live-rates');
  assert.deepEqual([live.effectiveRate,live.status,live.updatedAt.slice(0,10)],[1620,'fallback',day(1)]);
  near(live.rates.EUR,1650/1500*1620);
  // Un gasto de US$ 100 por mes pasa al dólar elegido, con su porcentaje.
  await pg.query("INSERT INTO cost_rules (user_id,category,name,calculation,amount,amount_usd,percentage,created_at,updated_at) VALUES ('s','additional','Oficina','fixed_monthly',150000,100,0,'2026-01-01','2026-01-01')");
  assert.equal((await call('exchange-rate','PUT',{rateType:'manual',baseRate:2000,adjustmentPercent:10})).effectiveRate,2200);
  near(Number((await pg.query('SELECT amount FROM cost_rules')).rows[0].amount),220000);
  const page=await call('exchange-rate');
  assert.deepEqual([page.settings.rate_type,page.live.effectiveRate,page.pending.imports.count],['manual',2200,0]);
  assert.equal((await call('exchange-rate','PUT',{rateType:'manual',baseRate:0,adjustmentPercent:0})).status,400);
  assert.equal((await call('exchange-rate','PUT',{rateType:'otro',baseRate:5,adjustmentPercent:0})).status,400);
  const history=await call('exchange-history','GET',null,'?type=crypto');
  assert.deepEqual([history.history.length,history.late],[20,false]);
  assert.equal((await call('exchange-history','GET',null,'?type=manual')).status,400);
  assert.equal((await call('exchange-history','GET',null,'?type=toString')).status,400);
});
