import test from 'node:test';
import assert from 'node:assert/strict';
import {readdirSync,readFileSync} from 'node:fs';
import {registerHooks} from 'node:module';
import {createTestDatabase} from './helpers/postgres.mjs';

// Equipo: la ganancia no sale del servidor, nadie da más de lo que tiene, «Ver como», mails por persona e historial.
registerHooks({resolve(specifier,context,next){
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
}});
const perms=await import('../lib/team-permissions.ts');
const {veilProfit}=await import('../lib/profit-veil.ts');
const {readViewAs,writeViewAs}=await import('../lib/view-as.ts');
const notices=await import('../lib/team-notices.ts');
const {expiredInvitations,historyText}=await import('../lib/team-history.ts');
const {PROFIT_ALERTS}=await import('../lib/alerts.ts');
const {adTabs}=await import('../lib/ad-tabs.ts');
const {setDatabase}=await import('../db/client.ts');
const {permissionsFor,savePermissions}=await import('../server/team-permissions.ts');
const {saveNotices,setTeamReader,teamRecipients,mailsOff}=await import('../server/team-notices.ts');
const {listHistory,recordHistory}=await import('../server/team-history.ts');
const {notify,notifyMany}=await import('../lib/notifications.ts');
const profile=id=>perms.PROFILES.find(item=>item.id===id).permissions;

test('sin Finanzas la respuesta sale sin ganancia, márgenes ni costos',()=>{
  const dashboard=veilProfit('/api/dashboard',{metrics:{totalRevenue:1000,totalOrders:4,profit:300,margin:.3,productCost:400,shipping:50,commissions:80,taxes:20,netRevenue:900,adSpend:100},channels:[{provider:'shopify',revenue:1000,orders:4,profit:300,label:'Shopify'}],period:{start:'2026-12-01',end:'2026-12-29'}});
  assert.deepEqual(dashboard.metrics,{totalRevenue:1000,totalOrders:4,profit:null,margin:null,productCost:null,shipping:null,commissions:null,taxes:null,netRevenue:null,adSpend:100});
  assert.deepEqual(dashboard.channels[0],{provider:'shopify',revenue:1000,orders:4,profit:null,label:'Shopify'});
  assert.equal(dashboard.period.start,'2026-12-01');
  // Costos guardados como texto numérico y dentro de listas.
  const costs=veilProfit('/api/costs/products',{products:[{variant_id:7,manual_cost:'1500.50',effective_cost:1500,price:4000,cost_source:'manual'}]});
  assert.deepEqual(costs.products[0],{variant_id:7,manual_cost:null,effective_cost:null,price:4000,cost_source:'manual'});
  const order=veilProfit('/api/orders',{orders:[{order_number:'582',total:43999,profit:-10,product_cost:5,shipping_cost:3,items:[{name:'Sérum',quantity:1,unit_price:43999,unit_cost:5}]}]});
  assert.deepEqual([order.orders[0].total,order.orders[0].profit,order.orders[0].product_cost,order.orders[0].items[0].unit_cost,order.orders[0].items[0].unit_price],[43999,null,null,null,43999]);
  // En Publicidad se ven los costos por venta de los anuncios, no el margen.
  const ads=veilProfit('/api/ads/creatives',{ads:[{spend:10,cpa:5,roas:2,profit:3,margin:.4}]});
  assert.deepEqual(ads.ads[0],{spend:10,cpa:5,roas:2,profit:null,margin:null});
  assert.equal(veilProfit('/api/orders',null),null);
});

test('secciones y pedidos: quien no ve la ganancia no llega por otro lado',()=>{
  const deposito=profile('deposito'),contador=profile('contador');
  for(const section of ['resumen','ordenes','productos','inventario','despachos'])assert.equal(perms.seesSection(deposito,section),true,section);
  for(const section of ['cashflow','semanal','eventos','importaciones','lifetime','informes','costos','equipo','calidad:costos'])assert.equal(perms.seesSection(deposito,section),false,section);
  assert.equal(perms.seesSection(contador,'informes'),true);
  // Depósito puede guardar cómo compra; antes no podía.
  assert.equal(perms.areaForApiPath('/api/inventory/plan'),'productos');
  assert.equal(perms.allowsRequest(deposito,'/api/inventory/plan','PUT'),true);
  assert.equal(perms.allowsRequest(profile('marketing'),'/api/inventory/plan','PUT'),false);
  for(const [path,method] of [['/api/orders/export','GET'],['/api/insights/lifetime','GET'],['/api/events','GET'],['/api/simulations','GET']])assert.equal(perms.allowsRequest(deposito,path,method),false,path);
  assert.equal(perms.allowsRequest({...deposito,ventas:'edit'},'/api/orders/item-cost','POST'),false);
  assert.equal(perms.allowsRequest(contador,'/api/orders/export','GET'),true);
  assert.deepEqual(adTabs({tiktok:false,google:false,launcher:false,profit:false}).map(tab=>tab.key),['meta','mercadolibre']);
  assert.ok(PROFIT_ALERTS.has('margin-low')&&!PROFIT_ALERTS.has('stock'));
});

test('cada pedido del servidor pertenece a un área o está en la lista de los que no',()=>{
  const open=new Set(['account','arrepentimiento','assistant','errors','account/assistant','account/bootstrap','account/celebrations','account/cuit','account/language','account/preview','account/terms','account/view-as','admin/accounts','admin/billing','admin/status','admin/store','admin/summary','admin/invoice','admin/test-email','assistant/alerts','assistant/chats','assistant/chats/[id]','auth/logout','cron/reconcile','cron/retention','cron/stores','webhooks/mercadolibre','webhooks/mercadopago','webhooks/shopify','webhooks/tiendanube','webhooks/tiendanube/privacy/[topic]']);
  const base=new URL('../app/api/',import.meta.url),missing=[];
  for(const file of readdirSync(base,{recursive:true})) {
    const path=String(file).replaceAll('\\','/');
    if(!path.endsWith('route.ts'))continue;
    const name=path.replace(/\/?route\.ts$/,'');
    if(!perms.areaForApiPath(`/api/${name}`)&&!open.has(name))missing.push(name);
  }
  assert.deepEqual(missing,[],'Agregale un área en lib/team-permissions.ts o sumalo a la lista si no muestra datos de la tienda');
  assert.ok(readFileSync(new URL('assistant/route.ts',base),'utf8').includes('askAssistant'));
});

test('nadie da más acceso que el suyo',()=>{
  const admin={...profile('administracion'),equipo:'edit'};
  assert.equal(perms.withinReach(admin,profile('deposito')),true);
  assert.equal(perms.withinReach(admin,profile('marketing')),false);
  assert.equal(perms.withinReach(perms.allAreas('edit'),profile('socio')),true);
  assert.deepEqual(perms.lowerOf(profile('marketing'),profile('socio')),profile('marketing'));
  assert.deepEqual(perms.accessGroups(profile('deposito')).edit,['productos']);
});

test('«Ver como»: la cookie solo puede bajar permisos',async()=>{
  const deposito=profile('deposito'),text=writeViewAs({permissions:deposito,name:'Depósito | sur'});
  assert.deepEqual(readViewAs(text),{permissions:deposito,name:'Depósito | sur'});
  for(const bad of ['',null,undefined,'eeee|x','zzzzzzz|x','eeeeeee'])assert.equal(readViewAs(bad),null);
  const {driver}=await createTestDatabase();setDatabase(driver);
  // El dueño mira como Depósito; alguien de Marketing con una cookie inventada no gana nada.
  assert.deepEqual(await permissionsFor({id:'a',role:'member',realRole:'owner',clerkUserId:'own',viewAs:deposito}),deposito);
  const marketing=profile('marketing');
  await driver.query("INSERT INTO accounts (user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES ('a','a@example.com','Ana','Tienda','2026-08-01','2026-08-01','2026-08-01')");
  await savePermissions('a','mkt',marketing,null);
  assert.deepEqual(await permissionsFor({id:'a',role:'member',realRole:'member',clerkUserId:'mkt',viewAs:perms.allAreas('edit')}),marketing);
});

test('mails por persona: solo a quien sigue en el equipo y puede ver eso',async()=>{
  const {pg,driver}=await createTestDatabase();setDatabase(driver);
  await pg.query("INSERT INTO accounts (user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES ('a','duena@example.com','Ana Pérez','Tienda','2026-08-01','2026-08-01','2026-08-01')");
  await pg.query("INSERT INTO store_identity_links (store_user_id,clerk_organization_id,owner_clerk_user_id,created_at,updated_at) VALUES ('a','org_1','own','2026-08-01','2026-08-01')");
  await savePermissions('a','dep',profile('deposito'),null);
  let team=[{userId:'own',email:'duena@example.com',name:'Ana',admin:true},{userId:'dep',email:'dep@example.com',name:'Leo',admin:false}],reads=0;
  setTeamReader(async()=>{reads++;return team;});
  // Sin nadie elegido no se consulta a Clerk.
  assert.deepEqual(await teamRecipients('a',['meli_ship_today']),[]);assert.equal(reads,0);
  await saveNotices('a','dep',['despachos','semanal'],'own');await saveNotices('a','se-fue',['despachos'],'own');
  assert.deepEqual(await teamRecipients('a',['meli_ship_today']),[{key:'dep',email:'dep@example.com',name:'Leo'}]);
  // El resumen semanal habla de la ganancia: Depósito no lo recibe aunque esté marcado. Los mails de la cuenta, nunca.
  assert.deepEqual(await teamRecipients('a',['weekly_summary']),[]);
  assert.deepEqual(await teamRecipients('a',['payment_failed']),[]);

  const sent=[],send=async(to,email,options)=>{sent.push([to,email,options.idempotencyKey]);return {sent:true,id:String(sent.length)};};
  const build=account=>({subject:'Para despachar',html:`<p>Hola ${account.owner_name}</p>Rentia · La ganancia real de tu tienda<br>`,text:`Hola ${account.owner_name}`});
  assert.equal((await notify('a','store_ship_today','2026-12-29',build,send)).sent,true);
  assert.deepEqual(sent.map(item=>item[0]),['duena@example.com','dep@example.com']);
  assert.match(sent[1][1].text,/Hola Leo[\s\S]*Tienda te sumó a este aviso/);assert.doesNotMatch(sent[0][1].text,/te sumó/);
  assert.notEqual(sent[0][2],sent[1][2]);
  // El mismo aviso no sale dos veces; otro que se suma recibe solo lo suyo.
  assert.equal((await notifyMany('a',[{kind:'store_ship_today',ref:'2026-12-29'}],build,send)).sent,false);assert.equal(sent.length,2);
  await savePermissions('a','socia',profile('socio'),null);await saveNotices('a','socia',['despachos'],'own');
  team=[...team,{userId:'socia',email:'socia@example.com',name:null,admin:true}];
  await notifyMany('a',[{kind:'store_ship_today',ref:'2026-12-29'}],build,send);
  assert.deepEqual(sent.slice(2).map(item=>item[0]),['socia@example.com']);
  // Si Clerk no responde, al dueño le llega igual.
  setTeamReader(async()=>{throw new Error('clerk');});
  assert.equal((await notify('a','store_ship_today','2026-12-30',build,send)).sent,true);assert.equal(sent.length,4);
  setTeamReader(null);
  assert.deepEqual(await mailsOff('a'),['semanal','urgente']);
});

test('avisos: cada uno pide ver lo suyo',()=>{
  assert.deepEqual(notices.receivable(profile('deposito')).map(group=>group.id),['despachos','carritos']);
  assert.deepEqual(notices.receivable(profile('contador')).map(group=>group.id),['carritos','facturacion','monotributo','semanal','urgente']);
  assert.deepEqual(notices.normalizeNotices(['urgente','x','despachos','despachos']),['despachos','urgente']);
  const kinds=notices.NOTICE_GROUPS.flatMap(group=>group.kinds);assert.equal(new Set(kinds).size,kinds.length);
});

test('historial: queda un año, y dice qué pasó',async()=>{
  const {pg,driver}=await createTestDatabase();setDatabase(driver);
  await pg.query("INSERT INTO accounts (user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES ('a','a@example.com','Ana','Tienda','2026-08-01','2026-08-01','2026-08-01')");
  await recordHistory('a',{action:'invited',actor:'Ana',name:'leo@example.com',email:'leo@example.com',after:profile('deposito')},new Date('2025-10-01T12:00:00Z'));
  await recordHistory('a',{action:'access',actor:'Ana',name:'Leo',before:profile('deposito'),after:profile('socio')},new Date('2026-12-29T12:00:00Z'));
  const list=await listHistory('a');
  assert.equal(list.length,1);assert.deepEqual(list[0].before,profile('deposito'));
  assert.equal(historyText(list[0]),'Ana cambió el acceso de Leo');
  assert.equal(historyText({...list[0],actor:null,action:'removed'}),'Alguien del equipo le quitó el acceso a Leo');
  assert.equal(historyText({...list[0],action:'dismissed'}),null);
});

test('invitaciones vencidas: una por correo, sin las que ya se resolvieron',()=>{
  const now=Date.parse('2026-12-29T12:00:00Z'),day=86_400_000;
  const item=(emailAddress,ago)=>({emailAddress,createdAt:now-(ago+14)*day,expiresAt:now-ago*day});
  const list=[item('Leo@example.com',5),item('leo@example.com',30),item('socia@example.com',3),item('otra@example.com',3),item('vieja@example.com',90),item('sacada@example.com',2)];
  const found=expiredInvitations(list,{now,members:['SOCIA@example.com'],pending:['otra@example.com'],history:[{action:'dismissed',email:'sacada@example.com',at:new Date(now-day).toISOString()}]});
  assert.deepEqual(found.map(entry=>[entry.emailAddress,entry.expiresAt]),[['Leo@example.com',now-5*day]]);
});
