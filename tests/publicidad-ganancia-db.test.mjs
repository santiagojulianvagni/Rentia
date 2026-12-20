import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {createTestDatabase} from './helpers/postgres.mjs';

// Cuentas de Meta que suma la tienda, cuentas en dólares y meses sin publicidad, contra Postgres en memoria.
registerHooks({resolve(specifier,context,next){
  if(specifier==='next/server')return next('next/server.js',context);
  if(/\/lib\/session$/.test(specifier))return {url:'data:text/javascript,export async function getRentiaUser(){return globalThis.__adSpendUser;}export function canManageRentia(user){return user.role!=="member";}',shortCircuit:true};
  // Mercado Libre Ads no participa de esta prueba (y su módulo no corre sin compilar).
  if(/\/lib\/meli-ads$/.test(specifier))return {url:'data:text/javascript,export async function getMeliAds(){return {selected:null,summary:{spend:0},daily:[],coverage:{complete:false},campaigns:[]};}',shortCircuit:true};
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
}});
const {setDatabase}=await import('../db/client.ts');
const spend=await import('../db/ad-spend.ts');
const database=await import('../db/database.ts');
const {countedMetaAds}=await import('../server/counted-ads.ts');
const {argentinaDay}=await import('../lib/local-date.ts');

const close=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-6,`${actual} != ${expected}`);
const today=argentinaDay(new Date().toISOString());
const dayBefore=(days)=>{const date=new Date(`${today}T12:00:00Z`);date.setUTCDate(date.getUTCDate()-days);return date.toISOString().slice(0,10);};

async function fixture() {
  const {pg,driver}=await createTestDatabase();setDatabase(driver);
  for(const id of ['s','other'])await pg.query("INSERT INTO accounts (user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES ($1,$2,'Owner','Store','2026-01-01','2026-01-01','2026-01-01')",[id,`${id}@example.invalid`]);
  const account="INSERT INTO meta_ad_accounts (user_id,external_account_id,name,currency,selected,synced_at) VALUES ($1,$2,$3,$4,$5,'2026-12-01')";
  await pg.query(account,['s','act_new','Naturae Ads','ARS',1]);
  await pg.query(account,['s','act_old','Naturae (cuenta anterior)','ARS',0]);
  await pg.query(account,['s','act_usd','Naturae Global','USD',0]);
  await pg.query(account,['other','act_new','Otra tienda','ARS',1]);
  const campaign="INSERT INTO meta_campaigns (user_id,external_account_id,external_campaign_id,name,synced_at) VALUES ($1,$2,$3,$4,'2026-12-01')";
  await pg.query(campaign,['s','act_new','c_new','DEOS conversiones']);
  await pg.query(campaign,['s','act_old','c_old','DEOS viejo']);
  await pg.query(campaign,['s','act_usd','c_usd','Global']);
  await pg.query(campaign,['other','act_new','c_other','Otra']);
  const insight="INSERT INTO meta_insights_daily (user_id,external_account_id,external_campaign_id,insight_date,spend,purchases,purchase_value,synced_at) VALUES ($1,$2,$3,$4,$5,1,$6,'2026-12-01')";
  await pg.query(insight,['s','act_new','c_new',dayBefore(1),1000,3000]);
  await pg.query(insight,['s','act_old','c_old',dayBefore(1),500,0]);
  await pg.query(insight,['s','act_usd','c_usd',dayBefore(1),10,40]);
  await pg.query(insight,['other','act_new','c_other',dayBefore(1),99999,0]);
  // Cotizaciones al día: no hace falta bajarlas.
  await spend.saveExchangeRatePoints('oficial',[{date:dayBefore(3),sell:1400},{date:dayBefore(1),sell:1450},{date:today,sell:1460}]);
  return {pg,close:async()=>{setDatabase(null);await pg.close();}};
}

test('only the selected and the marked Meta accounts count, each store on its own',async()=>{
  const db=await fixture();
  try {
    assert.deepEqual((await spend.getCountedMetaAccounts('s')).map(row=>row.external_account_id),['act_new']);
    assert.equal(await spend.setMetaAccountIncluded('s','act_old',true),'ok');
    assert.equal(await spend.setMetaAccountIncluded('s','missing',true),'invalid_account');
    assert.equal(await spend.setMetaAccountIncluded('other','act_old',true),'invalid_account');
    assert.deepEqual(await spend.getIncludedMetaAccountIds('s'),['act_old']);
    const daily=await spend.getCountedMetaDaily('s','2020-01-01','9999-12-31');
    assert.deepEqual(daily.map(row=>[row.account,row.spend]).sort(),[['act_new',1000],['act_old',500]]);
    const campaigns=await spend.getCountedMetaCampaigns('s','2020-01-01','9999-12-31');
    assert.deepEqual(campaigns.map(row=>row.external_campaign_id).sort(),['c_new','c_old']);
    const list=await spend.getMetaAccountsForSpend('s',dayBefore(29));
    assert.equal(list.length,3);
    const old=list.find(row=>row.external_account_id==='act_old');
    assert.equal(old.included,true);assert.equal(old.recentSpend,500);assert.equal(old.firstSpend,dayBefore(1));
    // La versión del panel cambia al marcar o desmarcar una cuenta.
    const before=await database.getDashboardVersion('s');
    await spend.setMetaAccountIncluded('s','act_old',false);
    assert.notEqual(await database.getDashboardVersion('s'),before);
  } finally {await db.close();}
});

test('a dollar account is added converted with the dollar of each day',async()=>{
  const db=await fixture();
  try {
    await spend.setMetaAccountIncluded('s','act_usd',true);
    await spend.saveAdSpendSettings('s','oficial');
    assert.deepEqual(await spend.getAdSpendSettings('s'),{usdRate:'oficial'});
    assert.deepEqual(await spend.getAdSpendSettings('other'),{usdRate:'tarjeta'});
    const counted=await countedMetaAds('s','2020-01-01','9999-12-31','ARS');
    close(counted.spend,1000+10*1450);
    close(counted.value,3000+40*1450);
    assert.equal(counted.converted,true);assert.equal(counted.missingDays,0);
    close(counted.campaigns.reduce((sum,row)=>sum+row.spend,0),counted.spend);
    await spend.saveAdSpendSettings('s','tarjeta');
  } finally {await db.close();}
});

test('months confirmed without ads are saved per store and can be undone; monthly revenue in Argentina time',async()=>{
  const db=await fixture();
  try {
    await spend.setReviewedAdMonths('s',['2026-04','2026-05'],true,'owner');
    await spend.setReviewedAdMonths('s',['2026-04'],true,'owner');
    assert.deepEqual(await spend.getReviewedAdMonths('s'),['2026-04','2026-05']);
    assert.deepEqual(await spend.getReviewedAdMonths('other'),[]);
    await spend.setReviewedAdMonths('s',['2026-04'],false,null);
    assert.deepEqual(await spend.getReviewedAdMonths('s'),['2026-05']);
    const order="INSERT INTO orders (user_id,provider,external_order_id,status,payment_status,total,source_created_at,synced_at) VALUES ('s','tiendanube',$1,'open',$2,$3,$4,$4)";
    await db.pg.query(order,['1','paid',1000,'2026-05-01T02:00:00.000Z']);
    await db.pg.query(order,['2','paid',2000,'2026-05-15T12:00:00.000Z']);
    await db.pg.query(order,['3','pending',5000,'2026-05-15T12:00:00.000Z']);
    assert.deepEqual(await spend.getMonthlyRevenue('s','2026-01-01T03:00:00.000Z'),[{month:'2026-04',revenue:1000},{month:'2026-05',revenue:2000}]);
    const coverage=await spend.getExchangeRateCoverage('oficial');
    assert.equal(coverage.last,today);
    assert.deepEqual((await spend.getExchangeRatePoints('oficial',dayBefore(1),today)).map(row=>row.sell),[1450,1460]);
  } finally {await db.close();}
});

test('the dashboard deducts every counted account in pesos and the chart breakdown matches the total',async()=>{
  const db=await fixture();
  try {
    const {dashboardPayload}=await import('../server/dashboard-payload.ts');
    await spend.setMetaAccountIncluded('s','act_old',true);
    await spend.setMetaAccountIncluded('s','act_usd',true);
    await spend.saveAdSpendSettings('s','tarjeta');
    const payload=await dashboardPayload('s',new URL('http://localhost/api/dashboard?days=30'));
    const meta=1000+500+10*1450*1.3;
    close(payload.metrics.metaAdSpend,meta);
    close(payload.metrics.totalAdSpend,meta);
    close(payload.metrics.profit,payload.metrics.profitBeforeAds-meta-payload.metrics.fixedCosts);
    // La cuenta elegida sigue mostrando lo que informa Meta, en su moneda.
    assert.equal(payload.metrics.adSpend,1000);assert.equal(payload.metrics.adSpendComparable,true);
    // El gráfico descuenta exactamente lo mismo, día por día.
    close(payload.timeline.reduce((sum,point)=>sum+(point.adsDeducted||0),0),meta);
    close(payload.countedCampaigns.meta.reduce((sum,row)=>sum+row.spend,0),meta);
    assert.equal(payload.adConversion.converted,true);assert.equal(payload.adConversion.usdRate,'tarjeta');
  } finally {await db.close();}
});

test('the ads endpoint flags months with sales and $0 ads, and saves the store decisions',async()=>{
  const db=await fixture();
  try {
    const endpoint=await import('../app/api/ads/spend/route.ts');
    globalThis.__adSpendUser={id:'s',role:'owner',email:'s@example.invalid',clerkUserId:null};
    // Ventas hace dos meses sin publicidad, y el mes pasado con publicidad de más del 10 %.
    const month=(back)=>{const date=new Date(`${today.slice(0,7)}-15T12:00:00Z`);date.setUTCMonth(date.getUTCMonth()-back);return date.toISOString().slice(0,10);};
    const order="INSERT INTO orders (user_id,provider,external_order_id,status,payment_status,total,source_created_at,synced_at) VALUES ('s','tiendanube',$1,'open','paid',$2,$3,$3)";
    await db.pg.query(order,['a',100000,`${month(2)}T15:00:00.000Z`]);
    await db.pg.query(order,['b',4000,`${month(1)}T15:00:00.000Z`]);
    await db.pg.query("INSERT INTO meta_insights_daily (user_id,external_account_id,external_campaign_id,insight_date,spend,synced_at) VALUES ('s','act_new','c_new',$1,1000,'2026-12-01')",[month(1)]);
    const get=async()=>(await endpoint.GET(new Request('http://localhost/api/ads/spend'))).json();
    let data=await get();
    assert.deepEqual(data.gaps.flagged,[month(2).slice(0,7)]);
    assert.equal(data.accounts.length,3);assert.equal(data.usdRate,'tarjeta');
    const put=body=>endpoint.PUT(new Request('http://localhost/api/ads/spend',{method:'PUT',headers:{'content-type':'application/json',origin:'http://localhost'},body:JSON.stringify(body)}));
    assert.equal((await put({action:'no-ads',months:[month(2).slice(0,7)],value:true})).status,200);
    data=await get();
    assert.deepEqual(data.gaps.flagged,[]);assert.deepEqual(data.gaps.reviewed,[month(2).slice(0,7)]);
    assert.equal((await put({action:'usd-rate',usdRate:'mep'})).status,200);
    assert.equal((await get()).usdRate,'mep');
    assert.equal((await put({action:'usd-rate',usdRate:'blue'})).status,400);
    assert.equal((await put({action:'include',accountId:'act_other_store',included:false})).status,400);
    // Un integrante sin permiso de gestión no puede cambiar nada.
    globalThis.__adSpendUser={id:'s',role:'member',email:'m@example.invalid',clerkUserId:'member'};
    assert.equal((await put({action:'no-ads',months:['2026-01'],value:true})).status,403);
  } finally {globalThis.__adSpendUser=null;await db.close();}
});
