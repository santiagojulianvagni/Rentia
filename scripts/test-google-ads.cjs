// Google Ads de punta a punta: base Postgres en memoria con las migraciones reales y respuestas
// sintéticas del servidor OAuth de Google y de la Google Ads API v26 (REST). Sin red, sin cuentas
// reales y sin credenciales reales.
const assert=require('node:assert/strict');
const {createPostgres,createLoader}=require('./lib/harness.cjs');
const CLIENT_SECRET='google-fixture-secret';
const REFRESH='google-synthetic-refresh';
const FIRST_ACCESS='google-synthetic-access-0';
const env={GOOGLE_ADS_CLIENT_ID:'fixture-client.apps.googleusercontent.com',GOOGLE_ADS_CLIENT_SECRET:CLIENT_SECRET,TOKEN_ENCRYPTION_KEY:Buffer.alloc(32,7).toString('base64'),RENTIA_PUBLIC_ORIGIN:'https://fixture.example.invalid'};
const SCOPE='https://www.googleapis.com/auth/adwords';
let user={id:'store-a',email:'store-a@example.invalid',role:'owner',clerkUserId:'fixture-owner'};
const redirect=(url,status=307)=>new Response(null,{status,headers:{location:String(url)}});
const load=createLoader({env,session:{getRentiaUser:async()=>user,canManageRentia:v=>['owner','admin'].includes(v.role)},nextServer:{NextResponse:{json:Response.json,redirect}}});
const client=load('db/client.ts'),database=load('db/database.ts'),google=load('lib/google-ads.ts'),crypto=load('lib/token-crypto.ts'),history=load('lib/import-history.ts'),pacing=load('lib/ad-pacing.ts');
const start=load('app/api/integrations/google/start/route.ts'),callback=load('app/api/integrations/google/callback/route.ts');
const accountsRoute=load('app/api/integrations/google/accounts/route.ts'),disconnectRoute=load('app/api/integrations/google/disconnect/route.ts');
const statusRoute=load('app/api/integrations/google/status/route.ts'),syncRoute=load('app/api/sync/google/route.ts');
const payload=load('server/dashboard-payload.ts'),preferencesRoute=load('app/api/dashboard/preferences/route.ts');

// --- Google simulado -------------------------------------------------------------------------
// Cuentas: 1111111111 (directa, ARS), 2222222222 (administrador), 3333333333 (solo a través del
// administrador, USD), 4444444444 (directa pero cancelada) y 5555555555 (sub-administrador).
const MOCK_PAGE=200; // Google corta en 10.000 filas; el simulador corta en 200 para forzar varias páginas
const requests=[],spendQueries=[],revoked=[];
let accessTokens=new Set(),refreshes=0,refreshRevoked=false,failSearch=null;
const days=(from,to)=>{const out=[];for(let d=new Date(from+'T00:00:00Z');d.toISOString().slice(0,10)<=to;d.setUTCDate(d.getUTCDate()+1))out.push(d.toISOString().slice(0,10));return out;};
const customers={
  '1111111111':{id:'1111111111',descriptiveName:'Casa Norte AR',currencyCode:'ARS',timeZone:'America/Argentina/Buenos_Aires',status:'ENABLED'},
  '2222222222':{id:'2222222222',descriptiveName:'Agencia MCC',currencyCode:'ARS',timeZone:'America/Argentina/Buenos_Aires',manager:true,status:'ENABLED'},
  '3333333333':{id:'3333333333',descriptiveName:'Casa Norte US',currencyCode:'USD',timeZone:'America/New_York',status:'ENABLED'},
};
const loginFor={'1111111111':null,'2222222222':null,'3333333333':'2222222222'};
const json=(body,status=200)=>Response.json(body,{status});
const adsFailure=(status,statusText,errorCode,message)=>json({error:{code:status,message:'Request contains an invalid argument.',status:statusText,details:[{'@type':'type.googleapis.com/google.ads.googleads.v26.errors.GoogleAdsFailure',errors:[{errorCode,message}],requestId:'r'}]}},status);
globalThis.fetch=async(input,options={})=>{
  const url=new URL(String(input)),method=options.method||'GET',headers=options.headers||{};
  if(url.origin==='https://oauth2.googleapis.com'){
    assert.equal(method,'POST');
    assert.equal(headers['content-type'],'application/x-www-form-urlencoded');
    const body=Object.fromEntries(new URLSearchParams(options.body));
    requests.push({host:'oauth',path:url.pathname,grant:body.grant_type});
    if(url.pathname==='/revoke'){revoked.push(body.token);return new Response(null,{status:200});}
    assert.equal(url.pathname,'/token');
    assert.equal(body.client_id,env.GOOGLE_ADS_CLIENT_ID);assert.equal(body.client_secret,CLIENT_SECRET);
    if(body.grant_type==='authorization_code'){
      assert.equal(body.redirect_uri,'https://fixture.example.invalid/api/integrations/google/callback');
      if(body.code==='no-scope-code')return json({access_token:'x',refresh_token:'y',expires_in:3599,scope:'openid',token_type:'Bearer'});
      if(body.code!=='good-code')return json({error:'invalid_grant',error_description:'Malformed auth code.'},400);
      accessTokens.add(FIRST_ACCESS);
      return json({access_token:FIRST_ACCESS,refresh_token:REFRESH,expires_in:3599,scope:SCOPE,token_type:'Bearer'});
    }
    assert.equal(body.grant_type,'refresh_token');
    assert.equal(body.refresh_token,REFRESH,'renueva con el refresh token guardado');
    if(refreshRevoked)return json({error:'invalid_grant',error_description:'Token has been expired or revoked.'},400);
    const token=`google-synthetic-access-${++refreshes}`;accessTokens.add(token);
    return json({access_token:token,expires_in:3599,scope:SCOPE,token_type:'Bearer'});
  }
  assert.equal(url.origin,'https://googleads.googleapis.com','solo habla con Google');
  assert.ok(url.pathname.startsWith('/v26/'),'siempre la v26');
  const path=url.pathname.slice('/v26/'.length);
  requests.push({host:'ads',path,method,login:headers['login-customer-id']||null});
  assert.ok(!Object.keys(headers).some(name=>name.toLowerCase()==='developer-token'),'sin developer token (Google lo dejó de usar)');
  const bearer=String(headers.authorization||'').replace(/^Bearer /,'');
  assert.ok(accessTokens.has(bearer),'token de acceso vigente en Authorization');
  if(path==='customers:listAccessibleCustomers'){
    assert.equal(method,'GET');
    return json({resourceNames:['customers/1111111111','customers/2222222222','customers/4444444444']});
  }
  // Solo lectura: la única otra llamada posible es googleAds:search.
  const match=/^customers\/(\d+)\/googleAds:search$/.exec(path);
  assert.ok(match,`endpoint inesperado ${path}`);
  assert.equal(method,'POST');
  const customerId=match[1],body=JSON.parse(options.body),query=body.query;
  assert.deepEqual(Object.keys(body).filter(key=>key!=='pageToken'),['query']);
  if(customerId==='4444444444')return adsFailure(403,'PERMISSION_DENIED',{authorizationError:'CUSTOMER_NOT_ENABLED'},'The customer account can\'t be accessed because it is not yet enabled or has been deactivated.');
  if(/ FROM customer LIMIT 1$/.test(query)){
    assert.equal(headers['login-customer-id'],undefined,'una cuenta directa se consulta sin login-customer-id');
    return json({results:[{customer:{resourceName:`customers/${customerId}`,...customers[customerId]}}],fieldMask:'customer.id'});
  }
  if(/ FROM customer_client /.test(query)){
    assert.equal(customerId,'2222222222');
    assert.equal(headers['login-customer-id'],'2222222222','la jerarquía se lee como la cuenta de administrador');
    const client=(id,extra={})=>({customerClient:{resourceName:`customers/2222222222/customerClients/${id}`,clientCustomer:`customers/${id}`,...customers[id],...extra}});
    // Incluye una sub-cuenta de administrador para comprobar que nunca se ofrece.
    return json({results:[client('3333333333',{level:'1'}),client('1111111111',{level:'1'}),{customerClient:{id:'5555555555',descriptiveName:'Sub MCC',currencyCode:'ARS',manager:true,status:'ENABLED',level:'1'}},{customerClient:{id:'6666666666',descriptiveName:'Cancelada',currencyCode:'ARS',manager:false,status:'CANCELED',level:'1'}}]});
  }
  assert.match(query,/^SELECT campaign\.id, campaign\.name, campaign\.status, segments\.date, metrics\.cost_micros, metrics\.impressions, metrics\.clicks, metrics\.conversions, metrics\.conversions_value FROM campaign WHERE segments\.date BETWEEN '(\d{4}-\d{2}-\d{2})' AND '(\d{4}-\d{2}-\d{2})'$/);
  assert.ok(['1111111111','3333333333'].includes(customerId),'nunca se pide gasto a una cuenta de administrador');
  assert.equal(headers['login-customer-id']||null,loginFor[customerId],'login-customer-id solo si se llega por la cuenta de administrador');
  if(failSearch)return failSearch();
  const [,from,to]=/BETWEEN '([^']+)' AND '([^']+)'/.exec(query);
  const offset=Number(body.pageToken||0);
  if(!offset)spendQueries.push({customer:customerId,from,to,pages:0});
  spendQueries.at(-1).pages++;
  const rows=days(from,to).flatMap(day=>[
    {campaign:{resourceName:`customers/${customerId}/campaigns/c1`,id:'101',name:'Búsqueda',status:'ENABLED'},metrics:{costMicros:'10500000',impressions:'100',clicks:'5',conversions:1,conversionsValue:30},segments:{date:day}},
    // Google omite los valores en cero: sin conversiones, el campo no viene.
    {campaign:{resourceName:`customers/${customerId}/campaigns/c2`,id:'102',name:'Performance Max',status:'PAUSED'},metrics:{costMicros:'2000000',impressions:'40',clicks:'1'},segments:{date:day}},
  ]);
  const next=offset+MOCK_PAGE;
  return json({results:rows.slice(offset,next),...(next<rows.length?{nextPageToken:String(next)}:{}),fieldMask:'campaign.id,campaign.name,campaign.status,segments.date,metrics.costMicros'});
};

const get=(path)=>new Request(env.RENTIA_PUBLIC_ORIGIN+path);
const send=(path,method,body)=>new Request(env.RENTIA_PUBLIC_ORIGIN+path,{method,headers:{'content-type':'application/json',origin:env.RENTIA_PUBLIC_ORIGIN},body:body===undefined?undefined:JSON.stringify(body)});
const location=response=>response.headers.get('location');
const adsCalls=()=>requests.filter(request=>request.host==='ads');

async function main(){
  const sql=await createPostgres();client.setDatabase(sql.driver);
  const now=new Date().toISOString();
  for(const id of ['store-a','store-b'])await sql.run('INSERT INTO accounts(user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES(?,?,?,?,?,?,?)',id,id+'@example.invalid','Owner','Store',now,now,now);

  // 1. Sin el cliente OAuth (o sin la clave de cifrado), Google Ads sigue en "Próximamente" y no se puede iniciar.
  for(const missing of ['GOOGLE_ADS_CLIENT_ID','GOOGLE_ADS_CLIENT_SECRET','TOKEN_ENCRYPTION_KEY']){
    const saved=env[missing];delete env[missing];
    assert.equal(google.googleAdsConfigured(),false,missing);
    assert.deepEqual(await (await statusRoute.GET(get('/api/integrations/google/status'))).json(),{available:false,connection:null,accounts:[],selected:null,sync:null});
    assert.match(location(await start.GET(get('/api/integrations/google/start'))),/error=google_ads_not_configured/);
    env[missing]=saved;
  }
  // Configurada pero sin verificar por Google: solo la ven los testers de Rentia.
  assert.equal((await (await statusRoute.GET(get('/api/integrations/google/status'))).json()).available,false,'sin verificar, un comerciante cualquiera no la ve');
  assert.match(location(await start.GET(get('/api/integrations/google/start'))),/error=google_ads_not_configured/);
  env.RENTIA_BILLING_TESTERS='store-a@example.invalid';
  assert.equal((await (await statusRoute.GET(get('/api/integrations/google/status'))).json()).available,true,'el tester la ve');
  delete env.RENTIA_BILLING_TESTERS;env.GOOGLE_ADS_PUBLIC='1';
  assert.equal((await (await statusRoute.GET(get('/api/integrations/google/status'))).json()).available,true,'abierta para todos');
  assert.equal(requests.length,0);

  // 2. Inicio: solo quien administra; va a Google con el permiso de Google Ads, acceso offline, consentimiento y un state guardado.
  user={...user,role:'member'};
  assert.match(location(await start.GET(get('/api/integrations/google/start'))),/error=forbidden/);
  user={...user,role:'owner'};
  const started=await start.GET(get('/api/integrations/google/start'));
  assert.equal(started.status,307);
  const authorize=new URL(location(started));
  assert.equal(authorize.origin+authorize.pathname,'https://accounts.google.com/o/oauth2/v2/auth');
  assert.equal(authorize.searchParams.get('client_id'),env.GOOGLE_ADS_CLIENT_ID);
  assert.equal(authorize.searchParams.get('redirect_uri'),'https://fixture.example.invalid/api/integrations/google/callback');
  assert.equal(authorize.searchParams.get('response_type'),'code');
  assert.equal(authorize.searchParams.get('scope'),SCOPE);
  assert.equal(authorize.searchParams.get('access_type'),'offline');
  assert.equal(authorize.searchParams.get('prompt'),'consent');
  assert.ok(!authorize.toString().includes(CLIENT_SECRET),'el secreto nunca va al navegador');
  const state=authorize.searchParams.get('state');
  assert.match(state,/^[0-9a-f]{32}$/);
  assert.deepEqual((await sql.pg.query("SELECT user_id,provider FROM oauth_states WHERE state=$1",[state])).rows,[{user_id:'store-a',provider:'google_ads'}]);

  // 3. Vuelta con un state inválido, rechazo de la persona, sin código, código inválido o sin el permiso: no se conecta.
  const back=params=>callback.GET(get('/api/integrations/google/callback?'+new URLSearchParams(params)));
  const fresh=async()=>new URL(location(await start.GET(get('/api/integrations/google/start')))).searchParams.get('state');
  assert.match(location(await back({code:'good-code',state:'f'.repeat(32)})),/error=google_ads_state/);
  assert.match(location(await back({error:'access_denied',state})),/error=google_ads_denied/);
  assert.match(location(await back({})),/error=google_ads_oauth/);
  assert.match(location(await back({code:'expired-code',state:await fresh()})),/error=google_ads_connection/);
  assert.match(location(await back({code:'no-scope-code',state:await fresh()})),/error=google_ads_scope/);
  assert.equal((await sql.pg.query("SELECT COUNT(*) AS n FROM integrations WHERE provider='google_ads'")).rows[0].n,0,'nada guardado sin un código válido');
  assert.equal(adsCalls().length,0);

  // 4. Vuelta correcta: refresh token cifrado, cuentas medibles guardadas (elige la primera) e historial completo.
  const done=await back({code:'good-code',scope:SCOPE,state});
  assert.equal(location(done),'https://fixture.example.invalid/panel?section=integraciones&connected=google_ads');
  assert.match(location(await back({code:'good-code',state})),/error=google_ads_state/,'el state se usa una sola vez');
  const saved=(await sql.pg.query("SELECT user_id,external_store_id,encrypted_access_token,token_iv,scopes,status FROM integrations WHERE provider='google_ads'")).rows;
  assert.deepEqual(saved.map(row=>[row.user_id,row.external_store_id,row.scopes,row.status]),[['store-a','google_ads',SCOPE,'connected']]);
  assert.ok(!saved[0].encrypted_access_token.includes(REFRESH)&&saved[0].token_iv,'el token se guarda cifrado');
  assert.equal(await crypto.decryptToken(saved[0].encrypted_access_token,saved[0].token_iv,env.TOKEN_ENCRYPTION_KEY),REFRESH,'se guarda el refresh token, no el de acceso');
  assert.equal(refreshes,0,'la primera importación usa el token de acceso recién entregado');
  const accounts=(await sql.pg.query("SELECT external_account_id,name,currency,timezone_name,login_customer_id,selected FROM google_ads_accounts WHERE user_id='store-a' ORDER BY external_account_id")).rows;
  assert.deepEqual(accounts.map(row=>[row.external_account_id,row.name,row.currency,row.timezone_name,row.login_customer_id,Number(row.selected)]),[
    ['1111111111','Casa Norte AR','ARS','America/Argentina/Buenos_Aires',null,1],
    ['3333333333','Casa Norte US','USD','America/New_York','2222222222',0],
  ],'sin cuentas de administrador ni canceladas; la directa sin login-customer-id');
  const today=pacing.dayInZone('America/Argentina/Buenos_Aires');
  const from=history.importHistoryStart(new Date()).slice(0,10);
  const allDays=days(from,today);
  assert.equal(spendQueries.length,1,'una sola consulta GAQL para todo el historial');
  assert.deepEqual([spendQueries[0].customer,spendQueries[0].from,spendQueries[0].to],['1111111111',from,today]);
  assert.equal(spendQueries[0].pages,Math.ceil(allDays.length*2/MOCK_PAGE),'recorre todas las páginas con nextPageToken');
  assert.ok(spendQueries[0].pages>1);
  const stored=(await sql.pg.query("SELECT COUNT(*) AS n,SUM(spend) AS spend,SUM(conversions) AS conversions,SUM(conversions_value) AS value,COUNT(DISTINCT insight_date) AS days FROM google_ads_insights_daily WHERE user_id='store-a' AND external_account_id='1111111111'")).rows[0];
  assert.deepEqual([Number(stored.n),Number(stored.days),Math.round(Number(stored.spend)*100)/100,Number(stored.conversions),Number(stored.value)],[allDays.length*2,allDays.length,Math.round(allDays.length*12.5*100)/100,allDays.length,allDays.length*30],'micros a moneda, cada página y cada día, sin duplicados');
  const pmax=(await sql.pg.query("SELECT spend,conversions,campaign_status FROM google_ads_insights_daily WHERE user_id='store-a' AND external_campaign_id='102' LIMIT 1")).rows[0];
  assert.deepEqual([pmax.spend,pmax.conversions,pmax.campaign_status],[2,0,'PAUSED']);
  const syncState=await database.getSyncStatus('store-a','google_ads');
  assert.deepEqual([syncState.status,syncState.orders_synced,syncState.products_synced],['success',2,allDays.length*2]);

  // 5. Estado para la tarjeta y lista de cuentas.
  const status=await (await statusRoute.GET(get('/api/integrations/google/status'))).json();
  assert.equal(status.available,true);assert.ok(status.connection.connectedAt);
  assert.deepEqual([status.accounts.length,status.selected.external_account_id,status.sync.status],[2,'1111111111','success']);
  assert.deepEqual((await (await accountsRoute.GET(get('/api/integrations/google/accounts'))).json()).accounts.map(row=>row.external_account_id),['1111111111','3333333333']);

  // 6. Elegir otra cuenta: una ajena o de administrador se rechaza; la otra renueva el token, va con
  // login-customer-id de la cuenta de administrador y trae su historial.
  assert.equal((await accountsRoute.PUT(send('/api/integrations/google/accounts','PUT',{accountId:'2222222222'}))).status,400);
  assert.equal((await accountsRoute.PUT(send('/api/integrations/google/accounts','PUT',{accountId:'999'}))).status,400);
  user={...user,role:'member'};
  assert.equal((await accountsRoute.PUT(send('/api/integrations/google/accounts','PUT',{accountId:'3333333333'}))).status,403,'solo quien administra');
  user={...user,role:'owner'};
  spendQueries.length=0;
  const switched=await accountsRoute.PUT(send('/api/integrations/google/accounts','PUT',{accountId:'3333333333'}));
  assert.equal(switched.status,200);
  const switchedBody=await switched.json();
  assert.deepEqual([switchedBody.account,switchedBody.full,switchedBody.campaigns],['3333333333',true,2]);
  assert.equal(refreshes,1,'renueva el token de acceso con el refresh token');
  assert.deepEqual(spendQueries.map(query=>[query.customer,query.from]),[['3333333333',from]]);
  assert.equal(adsCalls().filter(call=>/3333333333/.test(call.path)).every(call=>call.login==='2222222222'),true);
  assert.equal((await database.getSelectedGoogleAdsAccount('store-a')).currency,'USD');
  const usd=await database.getGoogleAdsData('store-a',30);
  assert.equal(usd.selected.external_account_id,'3333333333');
  assert.ok(usd.summary.spend>0&&usd.campaigns.length===2);

  // 7. Sincronización periódica: con el historial al día no vuelve a listar cuentas y repasa los últimos 30 días (una consulta).
  spendQueries.length=0;
  const callsBefore=adsCalls().length;
  const again=await syncRoute.POST(send('/api/sync/google','POST'));
  assert.equal(again.status,200);
  const againBody=await again.json();
  assert.deepEqual([againBody.full,spendQueries.length,spendQueries[0].pages],[false,1,1]);
  assert.equal(days(spendQueries[0].from,spendQueries[0].to).length,30);
  assert.equal(spendQueries[0].to,pacing.dayInZone('America/New_York'),'el día de hoy en la zona horaria de la cuenta');
  assert.equal(adsCalls().length-callsBefore,1,'una sola operación del cupo diario');
  assert.equal(refreshes,2);

  // 8. Errores: Google pide pausa (429) o el permiso fue revocado: mensaje en castellano, estado en error y los datos quedan.
  const before=(await sql.pg.query("SELECT COUNT(*) AS n FROM google_ads_insights_daily WHERE user_id='store-a'")).rows[0].n;
  failSearch=()=>adsFailure(429,'RESOURCE_EXHAUSTED',{quotaError:'RESOURCE_EXHAUSTED'},'Too many requests. Retry in 30 seconds.');
  const throttled=await syncRoute.POST(send('/api/sync/google','POST'));
  assert.equal(throttled.status,502);
  assert.equal((await throttled.json()).error,'Google Ads pidió una pausa. Probá de nuevo en unos minutos.');
  failSearch=()=>adsFailure(403,'PERMISSION_DENIED',{authorizationError:'USER_PERMISSION_DENIED'},'User doesn\'t have permission to access customer.');
  assert.equal((await (await syncRoute.POST(send('/api/sync/google','POST'))).json()).error,'Google rechazó el permiso guardado. Volvé a conectar Google Ads desde Integraciones.');
  failSearch=null;refreshRevoked=true;
  const callsWhileRevoked=adsCalls().length;
  assert.equal((await (await syncRoute.POST(send('/api/sync/google','POST'))).json()).error,'Google rechazó el permiso guardado. Volvé a conectar Google Ads desde Integraciones.');
  assert.equal(adsCalls().length,callsWhileRevoked,'sin token de acceso no se llama a la API');
  refreshRevoked=false;
  const failed=await database.getSyncStatus('store-a','google_ads');
  assert.equal(failed.status,'error');assert.ok(!/token|permission|revoked/i.test(failed.last_error),'sin el texto en inglés de Google');
  assert.equal((await sql.pg.query("SELECT COUNT(*) AS n FROM google_ads_insights_daily WHERE user_id='store-a'")).rows[0].n,before,'un error no borra lo importado');

  // 9. Otra tienda no ve nada de esta.
  user={id:'store-b',role:'owner',clerkUserId:'fixture-other'};
  assert.deepEqual(await (await statusRoute.GET(get('/api/integrations/google/status'))).json(),{available:true,connection:null,accounts:[],selected:null,sync:null});
  assert.equal((await database.getGoogleAdsData('store-b',30)).summary.spend,0);
  user={id:'store-a',role:'owner',clerkUserId:'fixture-owner'};

  // 9b. Resumen: la inversión de Google suma a la publicidad total solo si está en la moneda de la tienda.
  const dashboard=async()=>payload.dashboardPayload('store-a',new URL(env.RENTIA_PUBLIC_ORIGIN+'/api/dashboard?days=30'));
  const inUsd=await dashboard();
  assert.deepEqual([inUsd.metrics.googleAdsComparable,inUsd.metrics.googleCurrency,inUsd.metrics.totalAdSpend],[false,'USD',0],'una cuenta en dólares no se mezcla con pesos');
  assert.equal(inUsd.googleAds.connected,true);
  // Bloque "Google Ads" del inicio: en otra moneda los montos siguen en dólares (el panel avisa "Moneda diferente") y el ROAS no depende de la moneda.
  assert.ok(inUsd.metrics.googleAdSpend>0&&inUsd.metrics.googleConversions>0);
  assert.equal(inUsd.metrics.googleRoas,inUsd.metrics.googleReportedRevenue/inUsd.metrics.googleAdSpend);
  assert.equal(inUsd.metrics.googleCpa,inUsd.metrics.googleAdSpend/inUsd.metrics.googleConversions);
  assert.equal(Math.round(inUsd.googleTimeline.reduce((sum,point)=>sum+point.adSpend,0)*100)/100,Math.round(inUsd.metrics.googleAdSpend*100)/100,'la serie diaria de Google se arma aunque la moneda sea otra');
  assert.equal(inUsd.timeline.reduce((sum,point)=>sum+point.adSpend,0),0,'pero no entra en el gráfico en pesos');
  assert.equal((await accountsRoute.PUT(send('/api/integrations/google/accounts','PUT',{accountId:'1111111111'}))).status,200);
  const inArs=await dashboard();
  assert.equal(inArs.metrics.googleAdsComparable,true);
  assert.ok(inArs.metrics.googleAdSpend>0);
  assert.equal(Math.round(inArs.metrics.googleAdSpend*100)/100,Math.round(30*12.5*100)/100,'30 días a 12,50 por día');
  assert.equal(inArs.metrics.googleReportedRevenue,30*30);
  assert.equal(inArs.metrics.totalAdSpend,inArs.metrics.googleAdSpend,'sin Meta, TikTok ni Mercado Libre, la publicidad total es Google');
  assert.equal(inArs.metrics.profit,inArs.metrics.profitBeforeAds-inArs.metrics.totalAdSpend-inArs.metrics.fixedCosts);
  assert.equal(Math.round(inArs.timeline.reduce((sum,point)=>sum+point.adSpend,0)*100)/100,Math.round(inArs.metrics.googleAdSpend*100)/100,'la inversión diaria entra en el gráfico');
  assert.deepEqual(inArs.googleAds.campaigns.map(row=>[row.name,row.status]).sort(),[['Búsqueda','ENABLED'],['Performance Max','PAUSED']]);
  // ROAS reportado por Google (valor de conversiones / inversión) y CPA (inversión / conversiones).
  assert.equal(inArs.metrics.googleConversions,30);
  assert.equal(Math.round(inArs.metrics.googleRoas*1000)/1000,2.4,'900 / 375');
  assert.equal(Math.round(inArs.metrics.googleCpa*1000)/1000,12.5,'375 / 30');
  assert.equal(inArs.googleTimeline.length,30);
  assert.equal(inArs.googleTimeline.reduce((sum,point)=>sum+point.storeRevenue,0),inArs.metrics.googleReportedRevenue,'ventas atribuidas por día para la miniatura');
  // Una cuenta de prueba sin gasto en el período: todo en 0, sin NaN ni Infinity.
  const empty=await payload.dashboardPayload('store-a',new URL(env.RENTIA_PUBLIC_ORIGIN+'/api/dashboard?days=30&offset=3000'));
  assert.equal(empty.googleAds.connected,true);
  assert.deepEqual([empty.metrics.googleAdSpend,empty.metrics.googleReportedRevenue,empty.metrics.googleConversions,empty.metrics.googleRoas,empty.metrics.googleCpa,empty.googleTimeline.length],[0,0,0,0,0,0]);
  // Otra tienda sin Google Ads: no conectada y métricas en 0.
  const other=await payload.dashboardPayload('store-b',new URL(env.RENTIA_PUBLIC_ORIGIN+'/api/dashboard?days=30'));
  assert.deepEqual([other.googleAds.connected,other.metrics.googleRoas,other.metrics.googleCpa,other.googleTimeline.length],[false,0,0,0]);

  // 9c. La vista guardada del inicio acepta los bloques de Google Ads y TikTok Ads y los conserva.
  const layout={version:2,chart:{type:'area',metric:'revenue'},sections:[
    {id:'main',title:'Rentia 360',channel:'combined',metrics:['orders','profit']},
    {id:'google_ads',title:'Google Ads',channel:'google_ads',metrics:['googleAdsSpend','googleAdsRevenue','googleAdsRoas','googleAdsCpa']},
    {id:'tiktok',title:'TikTok Ads',channel:'tiktok',metrics:['tiktokSpend','tiktokRevenue','tiktokRoas','tiktokCpa']},
  ]};
  const savedLayout=await preferencesRoute.PUT(send('/api/dashboard/preferences','PUT',{layout}));
  assert.equal(savedLayout.status,200);
  assert.deepEqual((await savedLayout.json()).layout.sections,layout.sections);
  assert.deepEqual((await (await preferencesRoute.GET(get('/api/dashboard/preferences'))).json()).layout.sections,layout.sections);
  // Una vista vieja (versión 1) recibe los bloques de canales que le faltan, Google Ads y TikTok Ads incluidos.
  const legacy=await (await preferencesRoute.PUT(send('/api/dashboard/preferences','PUT',{layout:{sections:[{id:'main',title:'Mi vista',metrics:['orders']}]}}))).json();
  assert.deepEqual(legacy.layout.sections.map(section=>section.channel),['combined','tiendanube','shopify','meta','google_ads','tiktok','mercadolibre']);

  // 10. Desconectar: borra el token, le pide a Google que lo revoque, deja de sincronizar y conserva lo importado.
  user={...user,role:'member'};
  assert.equal((await disconnectRoute.POST(send('/api/integrations/google/disconnect','POST'))).status,403);
  user={...user,role:'owner'};
  const disconnected=await disconnectRoute.POST(send('/api/integrations/google/disconnect','POST'));
  assert.deepEqual(await disconnected.json(),{ok:true,disconnected:true});
  assert.deepEqual(revoked,[REFRESH],'revoca el refresh token en Google');
  const after=(await sql.pg.query("SELECT status,encrypted_access_token,token_iv FROM integrations WHERE provider='google_ads'")).rows[0];
  assert.deepEqual(after,{status:'disconnected',encrypted_access_token:'',token_iv:''});
  assert.equal((await (await statusRoute.GET(get('/api/integrations/google/status'))).json()).connection,null);
  const callsAfter=requests.length;
  const stopped=await syncRoute.POST(send('/api/sync/google','POST'));
  assert.equal(stopped.status,502);assert.equal((await stopped.json()).error,'Google Ads no está conectado.');
  assert.equal(requests.length,callsAfter,'sin token no se llama a Google');
  assert.ok(Number((await sql.pg.query("SELECT COUNT(*) AS n FROM google_ads_insights_daily WHERE user_id='store-a'")).rows[0].n)>0,'el historial queda');
  // La revocación es un extra: si Google no responde, no rompe nada.
  const realFetch=globalThis.fetch;globalThis.fetch=async()=>{throw new Error('network down');};
  assert.equal(await google.revokeGoogleAdsToken('cualquiera'),false);
  globalThis.fetch=realFetch;

  // 11. Borrar la cuenta de Rentia borra también lo de Google Ads.
  await sql.run("DELETE FROM accounts WHERE user_id='store-a'");
  assert.equal((await sql.pg.query("SELECT (SELECT COUNT(*) FROM google_ads_accounts)+(SELECT COUNT(*) FROM google_ads_insights_daily) AS n")).rows[0].n,0);

  // Solo lectura: a la API de Google Ads solo se le pidió listAccessibleCustomers y googleAds:search.
  assert.ok(adsCalls().every(call=>(call.path==='customers:listAccessibleCustomers'&&call.method==='GET')||(/^customers\/\d+\/googleAds:search$/.test(call.path)&&call.method==='POST')),'solo lectura');
  assert.ok(!requests.some(call=>/mutate/i.test(call.path)));
  console.log('Google Ads: permiso oculto sin configurar, inicio offline con state, vuelta, refresh token cifrado y renovado, cuentas (sin administradoras, con login-customer-id), GAQL en micros con páginas, ventana del historial, errores en castellano, desconexión con revocación y borrado OK');
}

main().catch(error=>{console.error(error);process.exit(1);});
