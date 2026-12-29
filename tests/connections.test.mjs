import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {registerHooks} from 'node:module';

registerHooks({resolve(specifier,context,next){
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
}});
const {broughtLabel,connectionState,connectionsVerdict,missedLabel,missedSales,needsAttention,syncTrouble,whenLabel}=await import('../lib/connections.ts');
const {connectionMessage,knownConnectionError}=await import('../lib/connection-messages.ts');
const {connectionHealth}=await import('../lib/connection-health.ts');
const {metaAccountGroups}=await import('../lib/counted-ads.ts');
const now=Date.parse('2026-12-29T18:00:00Z'),HOUR=3600000,ago=hours=>new Date(now-hours*HOUR).toISOString();
const fact=extra=>({key:'mercadolibre',connected:true,reconnect:false,connectedAt:ago(2000),lastAt:ago(.2),trouble:null,...extra});
const state=(extra,running=false)=>connectionState(fact(extra),running,now);

test('a platform that does not answer for a while is not shown as a problem',()=>{
  const paused=state({trouble:'retry',lastAt:ago(.5)});
  assert.equal(paused.kind,'retry');assert.equal(paused.tone,'b');assert.equal(paused.action,null);
  assert.match(paused.detail,/no tenés que hacer nada/);
  const late=state({trouble:'retry',lastAt:ago(9)});
  assert.equal(late.kind,'late');assert.equal(late.action,'update');
  assert.equal(state({trouble:'retry',lastAt:null,connectedAt:ago(1)}).kind,'importing','la primera importación, con una pausa, sigue siendo la primera importación');
  assert.equal(needsAttention({status:'error',last_error:'mercadolibre_api_unavailable',last_completed_at:ago(1)},now),false);
  assert.equal(needsAttention({status:'error',last_error:'mercadolibre_api_unavailable',last_completed_at:ago(7)},now),true);
});

test('every state says what happened and which button to press',()=>{
  assert.deepEqual([state({}).chip,state({}).detail],['Al día','Actualizada hoy a las 14:48.']);
  assert.equal(state({},true).kind,'updating');
  assert.equal(state({lastAt:ago(30)}).kind,'ok');assert.equal(state({lastAt:ago(40)}).kind,'late');
  const cut=state({key:'meta',trouble:'permission',lastAt:'2026-12-20T12:00:00Z'});
  assert.equal(cut.action,'reconnect');assert.match(cut.detail,/desde el 20 de diciembre/);
  assert.match(connectionState(fact({key:'meta',lastAt:ago(48)}),false,now).detail,/tu ganancia se ve más alta/);
  assert.equal(state({reconnect:true}).kind,'reconnect');
  assert.equal(state({trouble:'support'}).action,'help');
  assert.equal(state({key:'meta',needsAccount:'pick'}).chip,'Elegí una cuenta');
  const soon=state({key:'meta',permissionUntil:'2027-01-02T15:00:00Z'});
  assert.equal(soon.action,'renew');assert.match(soon.detail,/vence el 2 de enero de 2027/);
  assert.equal(state({key:'meta',permissionUntil:'2027-01-20T15:00:00Z'}).kind,'ok','faltan más de 7 días');
  assert.equal(state({key:'meta',permissionUntil:ago(5),lastAt:ago(1)}).kind,'ok','siguió trayendo datos después de esa fecha');
  assert.equal(state({key:'meta',permissionUntil:ago(5),lastAt:ago(6)}).kind,'expiring');
});

test('errors saved by each platform end up in the right group',()=>{
  for(const text of ['TikTok rechazó el permiso guardado. Volvé a conectar TikTok Ads desde Integraciones.','Shopify pidió volver a conectar la tienda','reauthorize','Tiendanube respondió 401 al consultar orders','Error validating access token: Session has expired'])assert.equal(syncTrouble(text),'permission',text);
  assert.equal(syncTrouble('mercadolibre_permission_missing'),'support');
  assert.equal(syncTrouble('Tus cuentas de Google Ads están canceladas o sin terminar de configurar.'),'account');
  for(const text of ['mercadolibre_api_unavailable','Meta pidió una pausa. Probá de nuevo en unos minutos.','Tiendanube respondió 500; el lote quedó pendiente'])assert.equal(syncTrouble(text),'retry',text);
  assert.equal(syncTrouble(null),null);
});

test('the summary counts only what somebody has to look at, the worst first',()=>{
  const row=(key,extra)=>({key,state:connectionState(fact({key,...extra}),false,now)});
  assert.equal(connectionsVerdict([row('tiendanube'),row('mercadolibre',{trouble:'retry',lastAt:ago(1)})]).tone,'g');
  const bad=connectionsVerdict([row('mercadopago',{lastAt:ago(60)}),row('meta',{trouble:'permission'}),row('tiendanube')]);
  assert.equal(bad.tone,'r');assert.match(bad.title,/^2 conexiones/);assert.deepEqual(bad.urgent.map(item=>item.key),['meta','mercadopago']);
  assert.equal(connectionsVerdict([]).title,'Conectá tu tienda para empezar');
});

test('Mercado Libre sales that came in without a notice',()=>{
  const sales=['2026-11-22T15:00:00Z','2026-11-26T15:00:00Z'];
  assert.deepEqual(missedSales(sales,'2026-11-06T03:04:00Z','2026-10-01T00:00:00Z',now),{count:2,dates:['2026-11-22','2026-11-26']});
  assert.equal(missedSales(sales,'2026-11-27T03:04:00Z','2026-10-01T00:00:00Z',now),null,'después volvió a llegar un aviso');
  assert.equal(missedSales([ago(.5)],null,ago(100),now),null,'un aviso puede demorar unos minutos');
  assert.equal(missedSales(sales,null,'2026-12-01T00:00:00Z',now),null,'ventas de antes de conectar');
  assert.match(missedLabel({count:2,dates:['2026-11-22','2026-11-26']},now),/últimas 2 ventas.*26 de noviembre.*No falta nada/);
});

test('what each connection brought',()=>{
  assert.deepEqual(broughtLabel(fact({count:1,products:9,since:'2026-04-29T12:00:00Z'}),now),['1 venta','9 publicaciones','desde el 29 de abril']);
  assert.deepEqual(broughtLabel(fact({key:'meta',since:'2025-12-30'}),now),['Gasto en anuncios desde el 30 de diciembre de 2025']);
  assert.deepEqual(broughtLabel(fact({key:'mercadopago',count:0}),now),[]);
  assert.equal(whenLabel(ago(24),now),'ayer a las 15:00');
});

test('every code the connection routes send back has its own explanation',()=>{
  const root=fileURLToPath(new URL('../app/api/integrations',import.meta.url)),codes=new Set();
  const walk=dir=>{for(const item of readdirSync(dir,{withFileTypes:true})){const path=join(dir,item.name);if(item.isDirectory())walk(path);else if(!path.includes('mercadopago')){const code=readFileSync(path,'utf8');
    for(const [,value] of code.matchAll(/[?&'"`]error=([a-z_]+)/g))codes.add(value);
    if(path.includes('shopify'))for(const [,value] of code.matchAll(/panel\('([a-z_]+)'/g))codes.add(value);
    if(path.includes('mercadolibre'))for(const [,value] of code.matchAll(/'(mercadolibre_[a-z_]+)'/g))if(!value.endsWith('_import'))codes.add(value);
  }}};walk(root);
  // access_denied es de Google (un comentario) y tiendanube_install se muestra al ingresar, no en Integraciones.
  codes.delete('access_denied');codes.delete('tiendanube_install');
  assert.ok(codes.size>15,[...codes].join());
  for(const provider of ['tiendanube','meta','google_ads','tiktok'])codes.add(`${provider}_state`);codes.add('oauth_session');
  assert.deepEqual([...codes].filter(code=>!knownConnectionError(code)),[]);
  const message=query=>connectionMessage(new URLSearchParams(query));
  assert.equal(message('error=meta_denied').action.href,'/api/integrations/meta/start');
  assert.equal(message('error=nunca_visto').ok,false);
  assert.equal(message('disconnected=google_ads').text.startsWith('Google Ads quedó desconectada'),true);
  assert.equal(message('section=ordenes'),null);
});

test('the dot at the top also watches Mercado Pago and ignores a short hiccup',()=>{
  const sync={status:'success',last_completed_at:ago(.1),last_error:null,webhook_status:'active'};
  const base={loaded:true,integrations:[{provider:'tiendanube',status:'connected'}],tiendanube:sync,meta:null,metaSelected:false,mercadolibre:null,tiendanubeRunning:false,metaRunning:false,meliRunning:false};
  const mp=extra=>connectionHealth({...base,mercadopago:{status:'connected',fetchedAt:ago(10),error:null,...extra}},now);
  assert.equal(mp({}).tone,'healthy');
  assert.equal(mp({status:'reauthorize',error:'reauthorize'}).detail,'Revisá Mercado Pago en Integraciones.');
  assert.equal(mp({error:'rate_limit',fetchedAt:ago(1)}).tone,'healthy');
  assert.notEqual(connectionHealth({...base,tiendanube:{...sync,status:'error',last_error:'Tiendanube respondió 500'}},now).label,'Revisar conexiones');
});

test('Meta accounts: the ones that count first, the unused ones apart',()=>{
  const account=(id,extra)=>({external_account_id:id,name:id,currency:'ARS',selected:false,included:false,hasSpend:false,recentSpend:0,firstSpend:null,lastSpend:null,...extra});
  const {main,rest}=metaAccountGroups([account('vacia'),account('olvidada',{hasSpend:true}),account('vieja',{firstSpend:'2026-01-01',lastSpend:'2026-07-01',included:true}),account('principal',{selected:true}),account('sin-saber',{hasSpend:null})]);
  assert.deepEqual(main.map(row=>row.name),['principal','vieja','olvidada']);assert.deepEqual(rest.map(row=>row.name),['vacia','sin-saber']);
});
