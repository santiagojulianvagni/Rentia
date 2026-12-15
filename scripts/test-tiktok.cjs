// TikTok Ads de punta a punta: base Postgres en memoria con las migraciones reales y respuestas
// sintéticas de la Marketing API v1.3. Sin red, sin cuentas reales y sin credenciales reales.
const assert=require('node:assert/strict');
const {createPostgres,createLoader}=require('./lib/harness.cjs');
const APP_SECRET='tiktok-fixture-secret';
const TOKEN='tt-synthetic-token';
const env={TIKTOK_APP_ID:'fixture-app',TIKTOK_APP_SECRET:APP_SECRET,TOKEN_ENCRYPTION_KEY:Buffer.alloc(32,9).toString('base64'),RENTIA_PUBLIC_ORIGIN:'https://fixture.example.invalid'};
let user={id:'store-a',role:'owner',clerkUserId:'fixture-owner'};
const redirect=(url,status=307)=>new Response(null,{status,headers:{location:String(url)}});
const load=createLoader({env,session:{getRentiaUser:async()=>user,canManageRentia:v=>['owner','admin'].includes(v.role)},nextServer:{NextResponse:{json:Response.json,redirect}}});
const client=load('db/client.ts'),database=load('db/database.ts'),tiktok=load('lib/tiktok.ts'),crypto=load('lib/token-crypto.ts'),history=load('lib/import-history.ts'),pacing=load('lib/ad-pacing.ts');
const start=load('app/api/integrations/tiktok/start/route.ts'),callback=load('app/api/integrations/tiktok/callback/route.ts');
const accountsRoute=load('app/api/integrations/tiktok/accounts/route.ts'),disconnectRoute=load('app/api/integrations/tiktok/disconnect/route.ts');
const statusRoute=load('app/api/integrations/tiktok/status/route.ts'),syncRoute=load('app/api/sync/tiktok/route.ts');
const payload=load('server/dashboard-payload.ts');

// --- TikTok simulado -------------------------------------------------------------------------
const API='/open_api/v1.3/';
const MOCK_PAGE=25; // el cliente pide 1000 por página; el simulador corta en 25 para forzar varias páginas
const requests=[],windows=[];let failReport=null;
const ok=data=>Response.json({code:0,message:'OK',request_id:'r',data});
const fail=(code,message)=>Response.json({code,message,request_id:'r',data:{}});// TikTok responde 200 también con errores
const days=(from,to)=>{const out=[];for(let d=new Date(from+'T00:00:00Z');d.toISOString().slice(0,10)<=to;d.setUTCDate(d.getUTCDate()+1))out.push(d.toISOString().slice(0,10));return out;};
const currencyOf={'111':'ARS','222':'USD'};
globalThis.fetch=async(input,options={})=>{
  const url=new URL(String(input));
  assert.equal(url.origin,'https://business-api.tiktok.com','solo habla con la API de TikTok');
  assert.ok(url.pathname.startsWith(API),'siempre la v1.3');
  const path=url.pathname.slice(API.length),method=options.method||'GET';
  requests.push({path,method});
  // Solo lectura: el único POST es el canje del código; ningún endpoint de escritura.
  assert.ok(['oauth2/access_token/','oauth2/advertiser/get/','advertiser/info/','report/integrated/get/'].includes(path),`endpoint inesperado ${path}`);
  if(path==='oauth2/access_token/'){
    assert.equal(method,'POST');
    const body=JSON.parse(options.body);
    assert.deepEqual(Object.keys(body).sort(),['app_id','auth_code','secret']);
    assert.equal(body.app_id,'fixture-app');assert.equal(body.secret,APP_SECRET);
    if(body.auth_code!=='good-code')return fail(40110,'Auth code is invalid');
    return ok({access_token:TOKEN,advertiser_ids:['111','222'],scope:[4,100]});
  }
  assert.equal(method,'GET');
  assert.equal(options.headers['Access-Token'],TOKEN,'el token va en el encabezado Access-Token');
  if(path==='oauth2/advertiser/get/'){
    assert.equal(url.searchParams.get('app_id'),'fixture-app');assert.equal(url.searchParams.get('secret'),APP_SECRET);
    return ok({list:[{advertiser_id:'111',advertiser_name:'Casa Norte AR'},{advertiser_id:'222',advertiser_name:'Casa Norte US'}]});
  }
  if(path==='advertiser/info/'){
    assert.deepEqual(JSON.parse(url.searchParams.get('advertiser_ids')),['111','222']);
    // La cuenta 222 no informa moneda acá: sale del reporte.
    return ok({list:[{advertiser_id:'111',name:'Casa Norte AR',currency:'ARS',timezone:'Etc/GMT+3',display_timezone:'America/Argentina/Buenos_Aires',status:'STATUS_ENABLE'},{advertiser_id:'222',name:'Casa Norte US',status:'STATUS_ENABLE'}]});
  }
  // report/integrated/get/
  if(failReport)return fail(failReport.code,failReport.message);
  const q=Object.fromEntries(url.searchParams);
  assert.deepEqual([q.report_type,q.data_level],['BASIC','AUCTION_CAMPAIGN']);
  assert.deepEqual(JSON.parse(q.dimensions),['campaign_id','stat_time_day']);
  const metrics=JSON.parse(q.metrics);
  for(const metric of ['spend','impressions','clicks','campaign_name','complete_payment','total_complete_payment_rate'])assert.ok(metrics.includes(metric),metric);
  const span=days(q.start_date,q.end_date).length;
  assert.ok(span>=1&&span<=30,`con desglose diario, como máximo 30 días por consulta (pidió ${span})`);
  const page=Number(q.page);
  if(page===1)windows.push({advertiser:q.advertiser_id,start:q.start_date,end:q.end_date});
  const rows=days(q.start_date,q.end_date).flatMap(day=>[
    {dimensions:{campaign_id:'c1',stat_time_day:`${day} 00:00:00`},metrics:{campaign_name:'Verano',currency:currencyOf[q.advertiser_id],spend:'10.50',impressions:'100',clicks:'5',complete_payment:'1',total_complete_payment_rate:'30.00'}},
    {dimensions:{campaign_id:'c2',stat_time_day:`${day} 00:00:00`},metrics:{campaign_name:'Retargeting',currency:currencyOf[q.advertiser_id],spend:'2.00',impressions:'40',clicks:'1',complete_payment:'0',total_complete_payment_rate:'0'}},
  ]);
  const total=Math.max(1,Math.ceil(rows.length/MOCK_PAGE));
  return ok({list:rows.slice((page-1)*MOCK_PAGE,page*MOCK_PAGE),page_info:{page,page_size:Number(q.page_size),total_number:rows.length,total_page:total}});
};

const get=(path)=>new Request(env.RENTIA_PUBLIC_ORIGIN+path);
const send=(path,method,body)=>new Request(env.RENTIA_PUBLIC_ORIGIN+path,{method,headers:{'content-type':'application/json',origin:env.RENTIA_PUBLIC_ORIGIN},body:body===undefined?undefined:JSON.stringify(body)});
const location=response=>response.headers.get('location');

async function main(){
  const sql=await createPostgres();client.setDatabase(sql.driver);
  const now=new Date().toISOString();
  for(const id of ['store-a','store-b'])await sql.run('INSERT INTO accounts(user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES(?,?,?,?,?,?,?)',id,id+'@example.invalid','Owner','Store',now,now,now);

  // 1. Sin las credenciales de la app, TikTok sigue en "Próximamente" y no se puede iniciar.
  const savedSecret=env.TIKTOK_APP_SECRET;delete env.TIKTOK_APP_SECRET;
  assert.equal(tiktok.tiktokConfigured(),false);
  assert.deepEqual(await (await statusRoute.GET(get('/api/integrations/tiktok/status'))).json(),{available:false,connection:null,accounts:[],selected:null,sync:null});
  assert.match(location(await start.GET(get('/api/integrations/tiktok/start'))),/error=tiktok_not_configured/);
  env.TIKTOK_APP_SECRET=savedSecret;
  assert.equal((await (await statusRoute.GET(get('/api/integrations/tiktok/status'))).json()).available,true);

  // 2. Inicio: solo quien administra; va a TikTok con app_id, redirect y un state guardado en la base.
  user={...user,role:'member'};
  assert.match(location(await start.GET(get('/api/integrations/tiktok/start'))),/error=forbidden/);
  user={...user,role:'owner'};
  const started=await start.GET(get('/api/integrations/tiktok/start'));
  assert.equal(started.status,307);
  const authorize=new URL(location(started));
  assert.equal(authorize.origin+authorize.pathname,'https://business-api.tiktok.com/portal/auth');
  assert.equal(authorize.searchParams.get('app_id'),'fixture-app');
  assert.equal(authorize.searchParams.get('redirect_uri'),'https://fixture.example.invalid/api/integrations/tiktok/callback');
  assert.ok(!authorize.toString().includes(APP_SECRET),'el secreto nunca va al navegador');
  const state=authorize.searchParams.get('state');
  assert.match(state,/^[0-9a-f]{32}$/);
  assert.deepEqual((await sql.pg.query("SELECT user_id,provider FROM oauth_states WHERE state=$1",[state])).rows,[{user_id:'store-a',provider:'tiktok'}]);

  // 3. Vuelta de TikTok con un state inválido, sin código o con un código que TikTok rechaza: no se conecta.
  const back=params=>callback.GET(get('/api/integrations/tiktok/callback?'+new URLSearchParams(params)));
  assert.match(location(await back({auth_code:'good-code',state:'f'.repeat(32)})),/error=tiktok_state/);
  assert.match(location(await back({state})),/error=tiktok_denied/);
  assert.match(location(await back({})),/error=tiktok_oauth/);
  const rejected=new URL(location(await start.GET(get('/api/integrations/tiktok/start')))).searchParams.get('state');
  assert.match(location(await back({auth_code:'expired-code',code:'expired-code',state:rejected})),/error=tiktok_connection/);
  assert.equal((await sql.pg.query("SELECT COUNT(*) AS n FROM integrations WHERE provider='tiktok'")).rows[0].n,0,'nada guardado sin un código válido');

  // 4. Vuelta correcta: token cifrado, cuentas guardadas (elige la primera) e historial completo por tramos de 30 días.
  const done=await back({auth_code:'good-code',code:'good-code',state});
  assert.equal(location(done),'https://fixture.example.invalid/panel?section=integraciones&connected=tiktok');
  assert.match(location(await back({auth_code:'good-code',state})),/error=tiktok_state/,'el state se usa una sola vez');
  const saved=(await sql.pg.query("SELECT user_id,external_store_id,encrypted_access_token,token_iv,scopes,status FROM integrations WHERE provider='tiktok'")).rows;
  assert.deepEqual(saved.map(row=>[row.user_id,row.external_store_id,row.scopes,row.status]),[['store-a','tiktok','4,100','connected']]);
  assert.ok(!saved[0].encrypted_access_token.includes(TOKEN)&&saved[0].token_iv,'el token se guarda cifrado');
  assert.equal(await crypto.decryptToken(saved[0].encrypted_access_token,saved[0].token_iv,env.TOKEN_ENCRYPTION_KEY),TOKEN);
  const accounts=(await sql.pg.query("SELECT external_account_id,name,currency,timezone_name,account_status,selected FROM tiktok_ad_accounts WHERE user_id='store-a' ORDER BY external_account_id")).rows;
  assert.deepEqual(accounts.map(row=>[row.external_account_id,row.currency,row.timezone_name,row.account_status,Number(row.selected)]),[['111','ARS','America/Argentina/Buenos_Aires','STATUS_ENABLE',1],['222','',null,'STATUS_ENABLE',0]]);
  const today=pacing.dayInZone('America/Argentina/Buenos_Aires');
  const from=history.importHistoryStart(new Date()).slice(0,10);
  const allDays=days(from,today);
  const fullWindows=windows.filter(window=>window.advertiser==='111');
  assert.equal(fullWindows.length,Math.ceil(allDays.length/30),'historial partido en tramos de 30 días');
  assert.ok(fullWindows.length>=12);
  assert.equal(fullWindows[0].start,from);assert.equal(fullWindows.at(-1).end,today);
  for(let i=1;i<fullWindows.length;i++)assert.equal(days(fullWindows[i-1].end,fullWindows[i].start).length,2,'tramos seguidos, sin huecos ni días repetidos');
  const reportCalls=requests.filter(request=>request.path==='report/integrated/get/').length;
  assert.ok(reportCalls>fullWindows.length,'recorre todas las páginas de cada tramo');
  const stored=(await sql.pg.query("SELECT COUNT(*) AS n,SUM(spend) AS spend,SUM(purchases) AS purchases,SUM(purchase_value) AS value,COUNT(DISTINCT insight_date) AS days FROM tiktok_insights_daily WHERE user_id='store-a' AND external_account_id='111'")).rows[0];
  assert.deepEqual([Number(stored.n),Number(stored.days),Math.round(Number(stored.spend)*100)/100,Number(stored.purchases),Number(stored.value)],[allDays.length*2,allDays.length,Math.round(allDays.length*12.5*100)/100,allDays.length,allDays.length*30],'cada página y cada día, sin duplicados');
  const syncState=await database.getSyncStatus('store-a','tiktok');
  assert.deepEqual([syncState.status,syncState.orders_synced,syncState.products_synced],['success',2,allDays.length*2]);

  // 5. Estado para la tarjeta y lista de cuentas.
  const status=await (await statusRoute.GET(get('/api/integrations/tiktok/status'))).json();
  assert.equal(status.available,true);assert.ok(status.connection.connectedAt);
  assert.deepEqual([status.accounts.length,status.selected.external_account_id,status.sync.status],[2,'111','success']);
  assert.deepEqual((await (await accountsRoute.GET(get('/api/integrations/tiktok/accounts'))).json()).accounts.map(row=>row.external_account_id),['111','222']);

  // 6. Elegir otra cuenta: una ajena se rechaza; la otra trae su historial y toma la moneda del reporte.
  assert.equal((await accountsRoute.PUT(send('/api/integrations/tiktok/accounts','PUT',{accountId:'999'}))).status,400);
  user={...user,role:'member'};
  assert.equal((await accountsRoute.PUT(send('/api/integrations/tiktok/accounts','PUT',{accountId:'222'}))).status,403,'solo quien administra');
  user={...user,role:'owner'};
  windows.length=0;
  const switched=await accountsRoute.PUT(send('/api/integrations/tiktok/accounts','PUT',{accountId:'222'}));
  assert.equal(switched.status,200);
  const switchedBody=await switched.json();
  assert.deepEqual([switchedBody.account,switchedBody.full,switchedBody.campaigns],['222',true,2]);
  assert.ok(windows.every(window=>window.advertiser==='222')&&windows.length>=12);
  assert.equal((await database.getSelectedTiktokAdAccount('store-a')).currency,'USD','moneda tomada del reporte');
  const usd=await database.getTiktokAdsData('store-a',30);
  assert.equal(usd.selected.external_account_id,'222');
  assert.ok(usd.summary.spend>0&&usd.campaigns.length===2);

  // 7. Sincronización periódica: con el historial al día solo repasa los últimos 30 días (una consulta).
  windows.length=0;
  const again=await syncRoute.POST(send('/api/sync/tiktok','POST'));
  assert.equal(again.status,200);
  assert.deepEqual([(await again.json()).full,windows.length],[false,1]);
  assert.equal(days(windows[0].start,windows[0].end).length,30);

  // 8. Error de TikTok (HTTP 200 con code distinto de 0): mensaje en castellano, estado en error y los datos quedan.
  const before=(await sql.pg.query("SELECT COUNT(*) AS n FROM tiktok_insights_daily WHERE user_id='store-a'")).rows[0].n;
  failReport={code:40100,message:'Too many requests'};
  const throttled=await syncRoute.POST(send('/api/sync/tiktok','POST'));
  assert.equal(throttled.status,502);
  assert.equal((await throttled.json()).error,'TikTok pidió una pausa. Probá de nuevo en unos minutos.');
  failReport={code:40105,message:'Access token is incorrect or has been revoked.'};
  assert.equal((await (await syncRoute.POST(send('/api/sync/tiktok','POST'))).json()).error,'TikTok rechazó el permiso guardado. Volvé a conectar TikTok Ads desde Integraciones.');
  failReport=null;
  const failed=await database.getSyncStatus('store-a','tiktok');
  assert.equal(failed.status,'error');assert.ok(!/token|revoked/i.test(failed.last_error),'sin el texto en inglés de TikTok');
  assert.equal((await sql.pg.query("SELECT COUNT(*) AS n FROM tiktok_insights_daily WHERE user_id='store-a'")).rows[0].n,before,'un error no borra lo importado');
  await assert.rejects(tiktok.fetchTiktokReport(TOKEN,'111','2026-01-01','2026-01-31'),/30 días/,'el simulador también rechaza más de 30 días');

  // 9. Otra tienda no ve nada de esta.
  user={id:'store-b',role:'owner',clerkUserId:'fixture-other'};
  assert.deepEqual(await (await statusRoute.GET(get('/api/integrations/tiktok/status'))).json(),{available:true,connection:null,accounts:[],selected:null,sync:null});
  assert.equal((await database.getTiktokAdsData('store-b',30)).summary.spend,0);
  user={id:'store-a',role:'owner',clerkUserId:'fixture-owner'};

  // 9b. Resumen: la inversión de TikTok suma a la publicidad total solo si está en la moneda de la tienda.
  const dashboard=async()=>payload.dashboardPayload('store-a',new URL(env.RENTIA_PUBLIC_ORIGIN+'/api/dashboard?days=30'));
  const inUsd=await dashboard();
  assert.deepEqual([inUsd.metrics.tiktokAdsComparable,inUsd.metrics.tiktokCurrency,inUsd.metrics.totalAdSpend],[false,'USD',0],'una cuenta en dólares no se mezcla con pesos');
  assert.equal(inUsd.tiktokAds.connected,true);
  // Bloque "TikTok Ads" del inicio: en otra moneda los montos siguen en dólares (el panel avisa "Moneda diferente") y el ROAS no depende de la moneda.
  assert.ok(inUsd.metrics.tiktokAdSpend>0&&inUsd.metrics.tiktokPurchases>0);
  assert.equal(inUsd.metrics.tiktokRoas,inUsd.metrics.tiktokReportedRevenue/inUsd.metrics.tiktokAdSpend);
  assert.equal(inUsd.metrics.tiktokCpa,inUsd.metrics.tiktokAdSpend/inUsd.metrics.tiktokPurchases);
  assert.equal(Math.round(inUsd.tiktokTimeline.reduce((sum,point)=>sum+point.adSpend,0)*100)/100,Math.round(inUsd.metrics.tiktokAdSpend*100)/100,'la serie diaria de TikTok se arma aunque la moneda sea otra');
  assert.equal(inUsd.timeline.reduce((sum,point)=>sum+point.adSpend,0),0,'pero no entra en el gráfico en pesos');
  assert.equal((await accountsRoute.PUT(send('/api/integrations/tiktok/accounts','PUT',{accountId:'111'}))).status,200);
  const inArs=await dashboard();
  assert.equal(inArs.metrics.tiktokAdsComparable,true);
  assert.ok(inArs.metrics.tiktokAdSpend>0);
  assert.equal(inArs.metrics.totalAdSpend,inArs.metrics.tiktokAdSpend,'sin Meta ni Mercado Libre, la publicidad total es TikTok');
  assert.equal(inArs.metrics.profit,inArs.metrics.profitBeforeAds-inArs.metrics.totalAdSpend-inArs.metrics.fixedCosts);
  assert.equal(Math.round(inArs.timeline.reduce((sum,point)=>sum+point.adSpend,0)*100)/100,Math.round(inArs.metrics.tiktokAdSpend*100)/100,'la inversión diaria entra en el gráfico');
  assert.deepEqual(inArs.tiktokAds.campaigns.map(row=>row.name).sort(),['Retargeting','Verano']);
  // ROAS reportado por TikTok (valor de compras / inversión) y CPA (inversión / compras): 12,50 y 1 compra de 30 por día.
  assert.equal(inArs.metrics.tiktokPurchases,30);
  assert.equal(inArs.metrics.tiktokReportedRevenue,30*30);
  assert.equal(Math.round(inArs.metrics.tiktokRoas*1000)/1000,2.4,'900 / 375');
  assert.equal(Math.round(inArs.metrics.tiktokCpa*1000)/1000,12.5,'375 / 30');
  assert.equal(inArs.tiktokTimeline.length,30);
  assert.equal(inArs.tiktokTimeline.reduce((sum,point)=>sum+point.storeRevenue,0),inArs.metrics.tiktokReportedRevenue,'ventas atribuidas por día para la miniatura');
  // Una cuenta de prueba sin gasto en el período: todo en 0, sin NaN ni Infinity.
  const empty=await payload.dashboardPayload('store-a',new URL(env.RENTIA_PUBLIC_ORIGIN+'/api/dashboard?days=30&offset=3000'));
  assert.equal(empty.tiktokAds.connected,true);
  assert.deepEqual([empty.metrics.tiktokAdSpend,empty.metrics.tiktokReportedRevenue,empty.metrics.tiktokPurchases,empty.metrics.tiktokRoas,empty.metrics.tiktokCpa,empty.tiktokTimeline.length],[0,0,0,0,0,0]);
  // Otra tienda sin TikTok Ads: no conectada y métricas en 0.
  const other=await payload.dashboardPayload('store-b',new URL(env.RENTIA_PUBLIC_ORIGIN+'/api/dashboard?days=30'));
  assert.deepEqual([other.tiktokAds.connected,other.metrics.tiktokRoas,other.metrics.tiktokCpa,other.tiktokTimeline.length],[false,0,0,0]);

  // 10. Desconectar: borra el token, deja de sincronizar y conserva lo importado.
  user={...user,role:'member'};
  assert.equal((await disconnectRoute.POST(send('/api/integrations/tiktok/disconnect','POST'))).status,403);
  user={...user,role:'owner'};
  const disconnected=await disconnectRoute.POST(send('/api/integrations/tiktok/disconnect','POST'));
  assert.deepEqual(await disconnected.json(),{ok:true,disconnected:true});
  const after=(await sql.pg.query("SELECT status,encrypted_access_token,token_iv FROM integrations WHERE provider='tiktok'")).rows[0];
  assert.deepEqual(after,{status:'disconnected',encrypted_access_token:'',token_iv:''});
  assert.equal((await (await statusRoute.GET(get('/api/integrations/tiktok/status'))).json()).connection,null);
  const callsBefore=requests.length;
  const stopped=await syncRoute.POST(send('/api/sync/tiktok','POST'));
  assert.equal(stopped.status,502);assert.equal((await stopped.json()).error,'TikTok Ads no está conectado.');
  assert.equal(requests.length,callsBefore,'sin token no se llama a TikTok');
  assert.equal((await sql.pg.query("SELECT COUNT(*) AS n FROM tiktok_insights_daily WHERE user_id='store-a'")).rows[0].n,before,'el historial queda');

  // 11. Borrar la cuenta de Rentia borra también lo de TikTok.
  await sql.run("DELETE FROM accounts WHERE user_id='store-a'");
  assert.equal((await sql.pg.query("SELECT (SELECT COUNT(*) FROM tiktok_ad_accounts)+(SELECT COUNT(*) FROM tiktok_insights_daily) AS n")).rows[0].n,0);

  assert.ok(requests.every(request=>request.method==='GET'||request.path==='oauth2/access_token/'),'solo lectura');
  console.log('TikTok Ads: inicio, vuelta con state, token cifrado, cuentas, historial en tramos de 30 días con páginas, errores, desconexión y borrado OK');
}

main().catch(error=>{console.error(error);process.exit(1);});
