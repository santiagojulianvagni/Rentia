import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {createTestDatabase} from './helpers/postgres.mjs';

// Publicidad cargada a mano contra Postgres en memoria: se guarda por tienda, se resta de la ganancia, del
// gráfico y del aviso de meses sin publicidad, y avisa si se superpone con una cuenta conectada.
registerHooks({resolve(specifier,context,next){
  if(specifier==='next/server')return next('next/server.js',context);
  if(/\/lib\/session$/.test(specifier))return {url:'data:text/javascript,export async function getRentiaUser(){return globalThis.__manualAdsUser;}export function canManageRentia(user){return user.role!=="member";}',shortCircuit:true};
  if(/\/lib\/meli-ads$/.test(specifier))return {url:'data:text/javascript,export async function getMeliAds(){return {selected:null,summary:{spend:0},daily:[],coverage:{complete:false},campaigns:[]};}',shortCircuit:true};
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
}});
const {setDatabase}=await import('../db/client.ts');
const spend=await import('../db/ad-spend.ts');
const database=await import('../db/database.ts');
const {argentinaDay}=await import('../lib/local-date.ts');
const {daysInMonth}=await import('../lib/manual-ads.ts');

const close=(actual,expected,message='')=>assert.ok(Math.abs(actual-expected)<1e-6,`${message} ${actual} != ${expected}`);
const today=argentinaDay(new Date().toISOString()),month=today.slice(0,7);
const shift=(day,days)=>{const date=new Date(`${day}T12:00:00Z`);date.setUTCDate(date.getUTCDate()+days);return date.toISOString().slice(0,10);};
const monthBack=back=>{const date=new Date(Date.UTC(Number(month.slice(0,4)),Number(month.slice(5,7))-1-back,1));return date.toISOString().slice(0,7);};
// Cotización oficial de cada uno de los últimos 120 días: $ 1.000 + el número de días hacia atrás.
const rate=day=>1000+Math.round((Date.parse(`${today}T12:00:00Z`)-Date.parse(`${day}T12:00:00Z`))/86400000);

async function fixture() {
  const {pg,driver}=await createTestDatabase();setDatabase(driver);
  for(const id of ['s','other'])await pg.query("INSERT INTO accounts (user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES ($1,$2,'Owner','Store','2026-01-01','2026-01-01','2026-01-01')",[id,`${id}@example.invalid`]);
  await pg.query("INSERT INTO meta_ad_accounts (user_id,external_account_id,name,currency,selected,synced_at) VALUES ('s','act_new','Naturae Ads','ARS',1,'2026-12-01')");
  await pg.query("INSERT INTO meta_campaigns (user_id,external_account_id,external_campaign_id,name,synced_at) VALUES ('s','act_new','c_new','DEOS','2026-12-01')");
  await pg.query("INSERT INTO meta_insights_daily (user_id,external_account_id,external_campaign_id,insight_date,spend,purchases,purchase_value,synced_at) VALUES ('s','act_new','c_new',$1,1000,1,3000,'2026-12-01')",[shift(today,-1)]);
  await spend.saveExchangeRatePoints('oficial',Array.from({length:120},(_,index)=>{const day=shift(today,-index);return {date:day,sell:rate(day)};}));
  return {pg,close:async()=>{setDatabase(null);await pg.close();}};
}

test('manual amounts are saved per store, can be changed and deleted, and change the panel version',async()=>{
  const db=await fixture();
  try {
    const before=await database.getDashboardVersion('s');
    const saved=await spend.saveManualAdSpend('s',{month:monthBack(1),channel:'google',name:' Cuenta vieja ',currency:'ARS',amount:120000},'owner');
    assert.equal(saved.status,'ok');
    assert.notEqual(await database.getDashboardVersion('s'),before);
    assert.deepEqual(await spend.listManualAdSpend('s'),[{id:saved.id,month:monthBack(1),channel:'google',name:'Cuenta vieja',currency:'ARS',amount:120000}]);
    assert.deepEqual(await spend.listManualAdSpend('other'),[]);
    // Otra tienda no puede cambiar ni borrar un monto ajeno.
    assert.equal((await spend.saveManualAdSpend('other',{month:monthBack(1),channel:'meta',name:null,currency:'USD',amount:5},null,saved.id)).status,'not_found');
    assert.equal(await spend.deleteManualAdSpend('other',saved.id),false);
    assert.equal((await spend.saveManualAdSpend('s',{month:monthBack(2),channel:'meta',name:'',currency:'USD',amount:300.5},null,saved.id)).status,'ok');
    assert.deepEqual(await spend.listManualAdSpend('s',monthBack(2),monthBack(2)),[{id:saved.id,month:monthBack(2),channel:'meta',name:null,currency:'USD',amount:300.5}]);
    assert.deepEqual(await spend.listManualAdSpend('s',monthBack(1),month),[]);
    const version=await database.getDashboardVersion('s');
    assert.equal(await spend.deleteManualAdSpend('s',saved.id),true);
    assert.notEqual(await database.getDashboardVersion('s'),version);
    assert.deepEqual(await spend.listManualAdSpend('s'),[]);
  } finally {await db.close();}
});

test('the dashboard deducts manual ads in totals, profit and chart, dollars with each day rate',async()=>{
  const db=await fixture();
  try {
    const {dashboardPayload}=await import('../server/dashboard-payload.ts');
    await spend.saveAdSpendSettings('s','tarjeta');
    // Mes en curso: $ 310.000 en pesos y US$ 62 en dólares; el mes anterior, $ 90.000 (fuera o dentro de los 30 días según el día).
    await spend.saveManualAdSpend('s',{month,channel:'otra',name:'Influencer',currency:'ARS',amount:310000},'owner');
    await spend.saveManualAdSpend('s',{month,channel:'tiktok',name:null,currency:'USD',amount:62},'owner');
    await spend.saveManualAdSpend('s',{month:monthBack(1),channel:'google',name:null,currency:'ARS',amount:90000},'owner');
    const since=shift(today,-29);
    let expected=0;
    for(const [entryMonth,amount,usd] of [[month,310000,false],[month,62,true],[monthBack(1),90000,false]]){
      const total=daysInMonth(entryMonth);
      for(let day=1;day<=total;day++){const date=`${entryMonth}-${String(day).padStart(2,'0')}`;if(date<since||date>today)continue;expected+=amount/total*(usd?rate(date)*1.3:1);}
    }
    const payload=await dashboardPayload('s',new URL('http://localhost/api/dashboard?days=30'));
    close(payload.metrics.manualAdSpend,expected,'manual');
    close(payload.metrics.totalAdSpend,1000+expected,'total');
    close(payload.metrics.profit,payload.metrics.profitBeforeAds-1000-expected-payload.metrics.fixedCosts,'profit');
    close(payload.timeline.reduce((sum,point)=>sum+(point.adsDeducted||0),0),1000+expected,'timeline');
    // Ningún día del gráfico después de hoy resta publicidad cargada a mano.
    assert.ok(payload.timeline.every(point=>point.date.slice(0,10)<=today||!(point.adsDeducted>0)));
    assert.equal(payload.adConversion.converted,true);assert.equal(payload.adConversion.missingDays,0);
    // El 30 y el 31, los últimos 30 días ya no tocan el mes anterior.
    assert.equal(payload.adConversion.manual.length,since.slice(0,7)<month?3:2);
    // Un período del mes pasado completo suma el monto entero de ese mes.
    const last=monthBack(1),lastEnd=`${last}-${String(daysInMonth(last)).padStart(2,'0')}`;
    const closed=await dashboardPayload('s',new URL(`http://localhost/api/dashboard?start=${last}-01&end=${lastEnd}`));
    close(closed.metrics.manualAdSpend,90000,'closed month');
  } finally {await db.close();}
});

test('the endpoint lists, validates, warns about overlaps and clears the missing-ads warning',async()=>{
  const db=await fixture();
  try {
    const manualRoute=await import('../app/api/ads/spend/manual/route.ts');
    const gapsRoute=await import('../app/api/ads/spend/route.ts');
    globalThis.__manualAdsUser={id:'s',role:'owner',email:'s@example.invalid',clerkUserId:'owner'};
    const post=body=>manualRoute.POST(new Request('http://localhost/api/ads/spend/manual',{method:'POST',headers:{'content-type':'application/json',origin:'http://localhost'},body:JSON.stringify(body)}));
    const get=async()=>(await manualRoute.GET(new Request('http://localhost/api/ads/spend/manual'))).json();
    // Ventas hace dos meses sin publicidad; el mes pasado, publicidad de más del 10 %: hace dos meses queda marcado.
    const mid=back=>`${monthBack(back)}-15T15:00:00.000Z`;
    const order="INSERT INTO orders (user_id,provider,external_order_id,status,payment_status,total,source_created_at,synced_at) VALUES ('s','tiendanube',$1,'open','paid',$2,$3,$3)";
    await db.pg.query(order,['a',100000,mid(2)]);await db.pg.query(order,['b',4000,mid(1)]);
    await db.pg.query("INSERT INTO meta_insights_daily (user_id,external_account_id,external_campaign_id,insight_date,spend,synced_at) VALUES ('s','act_new','c_new',$1,1000,'2026-12-01')",[`${monthBack(1)}-10`]);
    const gaps=async()=>(await (await gapsRoute.GET(new Request('http://localhost/api/ads/spend'))).json()).gaps;
    globalThis.__adSpendUser=globalThis.__manualAdsUser;
    assert.deepEqual((await gaps()).flagged,[monthBack(2)]);

    let response=await post({action:'save',entry:{month:monthBack(2),channel:'otra',name:'Cuenta vieja',currency:'ARS',amount:30000}});
    assert.equal(response.status,200);
    const {id}=await response.json();
    assert.deepEqual((await gaps()).flagged,[]);
    // Meta del mes pasado ya trae gasto conectado: un monto de Meta ese mes avisa que puede contarse dos veces.
    assert.equal((await post({action:'save',entry:{month:monthBack(1),channel:'meta',name:null,currency:'ARS',amount:5000}})).status,200);
    const data=await get();
    assert.equal(data.storeCurrency,'ARS');assert.equal(data.today,today);
    const metaEntry=data.entries.find(entry=>entry.channel==='meta');
    close(metaEntry.overlap,1000+(monthBack(1)===shift(today,-1).slice(0,7)?1000:0));
    assert.equal(data.entries.find(entry=>entry.id===id).overlap,0);
    close(data.entries.find(entry=>entry.id===id).spend,30000);
    assert.ok(data.connected[monthBack(1)].meta>0);

    for(const bad of [{month:'2099-01',channel:'meta',currency:'ARS',amount:10},{month:month,channel:'radio',currency:'ARS',amount:10},{month:month,channel:'meta',currency:'EUR',amount:10},{month:month,channel:'meta',currency:'ARS',amount:0}]){
      assert.equal((await post({action:'save',entry:bad})).status,400,JSON.stringify(bad));
    }
    assert.equal((await post({action:'delete',id:999999})).status,404);
    assert.equal((await post({action:'save',id:999999,entry:{month,channel:'meta',currency:'ARS',amount:10}})).status,404);
    // Un integrante sin permiso de gestión no puede cargar ni borrar.
    globalThis.__manualAdsUser={id:'s',role:'member',email:'m@example.invalid',clerkUserId:'member'};
    assert.equal((await post({action:'delete',id})).status,403);
    globalThis.__manualAdsUser={id:'s',role:'owner',email:'s@example.invalid',clerkUserId:'owner'};
    assert.equal((await post({action:'delete',id})).status,200);
    assert.deepEqual((await gaps()).flagged,[monthBack(2)]);
  } finally {globalThis.__manualAdsUser=null;globalThis.__adSpendUser=null;await db.close();}
});
