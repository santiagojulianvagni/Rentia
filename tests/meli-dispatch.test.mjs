import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createTestDatabase} from './helpers/postgres.mjs';

// Despachos y reputación de Mercado Libre: plazo de cada venta, atrasadas y "vence hoy",
// avisos por mail sin repetir y el mensaje de cuánto margen queda antes de bajar de color.
// La sincronización usa sintaxis de TypeScript que Node no puede solo "despojar" (propiedades en
// el constructor): los .ts se transpilan con el compilador del proyecto, como en scripts/.
const ts=(await import('typescript')).default;
registerHooks({resolve(specifier,context,next){
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
},load(url,context,next){
  if(!url.startsWith('file:')||!url.endsWith('.ts'))return next(url,context);
  const source=readFileSync(fileURLToPath(url),'utf8');
  return {format:'module',shortCircuit:true,source:ts.transpileModule(source,{fileName:fileURLToPath(url),compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText};
}});
const {setDatabase}=await import('../db/client.ts');
const dispatch=await import('../lib/meli-dispatch.ts');
const reputation=await import('../lib/meli-reputation.ts');
const {buildAlerts,defaultAlertSettings}=await import('../lib/alerts.ts');
const meliDb=await import('../db/mercadolibre.ts');
const {dispatchNotices,dailyDispatchNotices}=await import('../lib/dispatch-notices.ts');
const {translateEmail}=await import('../lib/email/translate.ts');
const {dispatchEmail}=await import('../lib/email/dispatch-email.ts');

test('only shipments still in the seller hands need dispatching, and the SLA date is read as is',()=>{
  assert.equal(dispatch.needsDispatch('ready_to_ship','ready_to_print',null),true);
  assert.equal(dispatch.needsDispatch('ready_to_ship','printed','cross_docking'),true);
  assert.equal(dispatch.needsDispatch('handling','waiting_for_label_generation',null),true);
  assert.equal(dispatch.needsDispatch('ready_to_ship','picked_up',null),false,'the carrier already has it');
  assert.equal(dispatch.needsDispatch('ready_to_ship','dropped_off',null),false);
  assert.equal(dispatch.needsDispatch('ready_to_ship',null,'fulfillment'),false,'Full ships from Mercado Libre');
  assert.equal(dispatch.needsDispatch('shipped',null,null),false);
  assert.equal(dispatch.needsDispatch('cancelled',null,null),false);
  assert.equal(dispatch.needsDispatch('pending','ready_to_fix',null),false,'contingency shipments are not ready yet');
  assert.equal(dispatch.meliShipmentLogistic({logistic:{type:'fulfillment'}}),'fulfillment');
  assert.equal(dispatch.meliShipmentLogistic({logistic_type:'drop_off'}),'drop_off');
  // Respuesta de ejemplo de la documentación de /shipments/{id}/sla.
  assert.deepEqual(dispatch.readMeliSla({status:'on_time',service:'xd_same_day',expected_date:'2024-05-22T23:59:59-03:00',last_updated:'2024-05-21T17:16:04Z'}),{expectedDate:'2024-05-23T02:59:59.000Z',status:'on_time'});
  assert.equal(dispatch.readMeliSla({status:'insuficient_info'}),null,'no date is never invented');
  assert.equal(dispatch.readMeliSla({expected_date:'mañana'}),null);
});

test('overdue first, then the ones due today (Argentine day), then later; with readable dates',()=>{
  const now=new Date('2026-12-05T14:00:00Z'); // 11:00 en Argentina
  const row=(orderId,shipBy)=>({orderId,number:orderId,title:'Remera',items:1,shipBy,sla:null,substatus:null});
  const result=dispatch.classifyDispatch([row('later','2026-12-07T16:00:00Z'),row('today-late','2026-12-06T02:59:00Z'),row('late','2026-12-05T13:00:00Z'),row('today','2026-12-05T16:00:00Z'),row('none',null)],now);
  assert.deepEqual(result.items.map(item=>[item.orderId,item.state]),[['late','overdue'],['today','today'],['today-late','today'],['later','upcoming'],['none','unknown']]);
  assert.equal(result.overdue,1);assert.equal(result.today,2);
  assert.equal(dispatch.formatShipBy('2026-12-05T16:00:00Z',now),'hoy, 13:00');
  assert.equal(dispatch.formatShipBy('2026-12-06T02:59:00Z',now),'hoy, 23:59','23:59 in Argentina is still today');
  assert.equal(dispatch.formatShipBy('2026-12-06T15:00:00Z',now),'mañana, 12:00');
  assert.equal(dispatch.formatShipBy('2026-12-04T21:00:00Z',now),'ayer, 18:00');
  assert.equal(dispatch.formatShipBy('2026-12-07T16:00:00Z',now),'lunes 7 de diciembre, 13:00');
});

test('the bell warns about late and due-today dispatches',()=>{
  const base={metrics:null,previous:null,adsConnected:true,products:[],missingCosts:0,campaigns:[],settings:defaultAlertSettings,money:String};
  const alerts=buildAlerts({...base,dispatch:{overdue:2,today:1,firstTodayTime:'13:00'}});
  assert.equal(alerts[0].title,'2 ventas de Mercado Libre atrasadas para despachar');
  assert.equal(alerts[0].kind,'danger');
  const today=alerts.find(alert=>alert.id==='meli-dispatch-today');
  assert.equal(today.title,'Hoy vence 1 despacho de Mercado Libre');
  assert.match(today.detail,/antes de las 13:00/);
  assert.equal(buildAlerts({...base,dispatch:{overdue:0,today:0,firstTodayTime:null}}).length,0,'nothing to dispatch, no alert');
});

const user=(seller_reputation)=>({id:1,site_id:'MLA',seller_reputation});
test('reputation: color, metrics and how many more before dropping a color (Argentine limits)',()=>{
  const stored=reputation.readMeliReputation(user({level_id:'5_green',power_seller_status:'gold',transactions:{total:900},metrics:{
    sales:{period:'60 days',completed:244},
    claims:{period:'60 days',rate:0,value:0},
    delayed_handling_time:{period:'60 days',rate:0.05,value:10},
    cancellations:{period:'60 days',rate:0,value:0},
  }}));
  const view=reputation.reputationView(stored,'MLA');
  assert.equal(view.color,'green');assert.equal(view.colorLabel,'Verde');assert.equal(view.powerSeller,'gold');
  assert.equal(view.headline,'Te quedan 2 cancelaciones antes de bajar de color.');
  const byKey=Object.fromEntries(view.metrics.map(metric=>[metric.key,metric]));
  assert.equal(byKey.cancellations.limit,0.01);assert.equal(byKey.cancellations.remaining,2);assert.equal(byKey.cancellations.state,'tight');
  assert.equal(byKey.claims.remaining,3,'1,5 % of 244 sales');
  assert.equal(byKey.delayed.base,200,'shipped sales come from value/rate');assert.equal(byKey.delayed.remaining,10);
  assert.equal(reputation.metricHint(byKey.claims,view.mode),'Te quedan 3 antes de bajar');

  const one=reputation.reputationView({...stored,metrics:{...stored.metrics,cancellations:{value:1,rate:1/244,period:'60 days',real:false}}},'MLA');
  assert.equal(one.headline,'Te queda 1 cancelación antes de bajar de color.');
  const limit=reputation.reputationView({...stored,metrics:{...stored.metrics,cancellations:{value:2,rate:2/244,period:'60 days',real:false}}},'MLA');
  assert.equal(limit.headline,'Estás justo en el límite de cancelaciones: una más y podés bajar de color.');
  const over=reputation.reputationView({...stored,metrics:{...stored.metrics,claims:{value:5,rate:5/244,period:'60 days',real:false}}},'MLA');
  assert.equal(over.headline,'Pasaste el límite de reclamos del verde: si no baja, vas a bajar de color.');
  assert.equal(over.metrics[0].state,'over');
});

test('reputation: protected sellers show their real numbers; new and red sellers get the right message',()=>{
  // Ejemplo de la documentación: verde protegido, real rojo, datos reales en excluded.
  const stored=reputation.readMeliReputation(user({level_id:'5_green',power_seller_status:'platinum',real_level:'red',protection_end_date:'2099-12-27T00:00:00.000-04:00',metrics:{
    sales:{period:'60 days',completed:244},
    claims:{period:'60 days',rate:0,value:0,excluded:{real_value:24,real_rate:0.0912}},
    delayed_handling_time:{period:'60 days',rate:0,value:0,excluded:{real_value:47,real_rate:0.723}},
    cancellations:{period:'60 days',rate:0,value:0,excluded:{real_value:6,real_rate:0.0228}},
  }}));
  assert.equal(stored.metrics.claims.value,24);assert.equal(stored.metrics.claims.real,true);
  const view=reputation.reputationView(stored,'MLA');
  assert.equal(view.color,'green');assert.equal(view.realColor,'red');assert.equal(view.mode,'climb');assert.equal(view.target,'orange');
  assert.match(view.headline,/^Para subir a naranja, tus despachos con demora tienen que bajar a 22 % o menos/);
  const gray=reputation.reputationView(reputation.readMeliReputation(user({level_id:null,metrics:{sales:{period:'365 days',completed:4},claims:{period:'365 days',rate:0,value:0},delayed_handling_time:{period:'365 days',rate:0,value:0},cancellations:{period:'365 days',rate:0,value:0}}})),'MLA');
  assert.equal(gray.color,'gray');assert.match(gray.headline,/primeras 10 ventas/);
  assert.equal(gray.metrics[0].state,'not_counted');
  assert.equal(reputation.readMeliReputation({id:1}),null);
  assert.equal(reputation.readStoredReputation('{"broken":'),null);
  assert.deepEqual(reputation.readStoredReputation(JSON.stringify(stored)),stored);
});

async function store() {
  const {pg,driver}=await createTestDatabase();setDatabase(driver);
  await pg.query("INSERT INTO accounts (user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES ('s','dueno@tienda.com','Ana Pérez','Casa Norte','2026-11-01','2026-11-01','2026-11-01')");
  await pg.query("INSERT INTO integrations (user_id,provider,external_store_id,encrypted_access_token,token_iv,status,connected_at,updated_at) VALUES ('s','mercadolibre','777','x','y','connected','2026-11-01','2026-11-01')");
  await pg.query("INSERT INTO sync_jobs (user_id,provider,state_json,lease_token,lease_expires_at,updated_at) VALUES ('s','mercadolibre','{}','lease',$1,'2026-11-01')",[Date.now()+600000]);
  const order=async(id,shipBy,pending=true,status='paid')=>{
    await pg.query("INSERT INTO orders (user_id,provider,external_order_id,order_number,status,payment_status,shipping_status,total,source_created_at,synced_at) VALUES ('s','mercadolibre',$1,$1,$2,'paid','ready_to_ship',1000,'2026-12-04T10:00:00Z','2026-12-04T10:00:00Z')",[id,status]);
    await pg.query("INSERT INTO order_items (user_id,provider,external_order_id,external_line_id,name,quantity,unit_price) VALUES ('s','mercadolibre',$1,'1','Remera azul',2,500)",[id]);
    await meliDb.saveMeliShipping('s','777','lease',id,{shipmentId:`9${id}`,substatus:'ready_to_print',shipBy,sla:'on_time',pending});
  };
  return {pg,order};
}

test('dispatch rows come from the database, fenced by the import lease',async()=>{
  const {pg,order}=await store();
  await order('100','2026-12-05T16:00:00Z');
  await order('101',null);
  await order('102','2026-12-05T13:00:00Z',false);
  await order('103','2026-12-05T13:00:00Z',true,'cancelled');
  const rows=await meliDb.meliDispatchRows('s');
  assert.deepEqual(rows.map(row=>[row.external_order_id,row.meli_ship_by,row.item_name,row.items]),[['100','2026-12-05T16:00:00Z','Remera azul',2],['101',null,'Remera azul',2]]);
  // Sin el turno de importación vigente, nada se escribe.
  await meliDb.saveMeliShipping('s','777','other-lease','100',{shipmentId:'9100',substatus:null,shipBy:null,sla:null,pending:false});
  assert.equal((await meliDb.meliDispatchRows('s')).length,2);
  // Lo que se nunca se consultó y está por despachar entra en la lista para refrescar.
  await pg.query("INSERT INTO orders (user_id,provider,external_order_id,status,payment_status,shipping_status,source_created_at,synced_at) VALUES ('s','mercadolibre','200','paid','paid','ready_to_ship',$1,$1)",[new Date().toISOString()]);
  assert.deepEqual(await meliDb.meliShippingToRefresh('s',3),['200']);
  await meliDb.markMeliShippingChecked('s','200');
  assert.deepEqual(await meliDb.meliShippingToRefresh('s',3),[]);
  assert.deepEqual(await meliDb.meliConnectedUsers(),['s']);
});

test('reputation is saved per store and an error keeps the last known data',async()=>{
  await store();
  await meliDb.saveMeliReputation('s','777','lease',{siteId:'MLA',reputationJson:'{"level":"5_green"}',error:null});
  await meliDb.saveMeliReputation('s','777','lease',{siteId:null,reputationJson:null,error:'mercadolibre_rate_limit'});
  const row=await meliDb.getMeliReputation('s');
  assert.equal(row.reputation_json,'{"level":"5_green"}');assert.equal(row.site_id,'MLA');assert.equal(row.error,'mercadolibre_rate_limit');
});

test('morning mail with what is due today, one mail per new delay, never repeated',async()=>{
  const {order}=await store();
  await order('100','2026-12-05T16:00:00Z'); // hoy 13:00
  await order('101','2026-12-05T11:00:00Z'); // hoy 08:00
  await order('102','2026-12-08T16:00:00Z'); // otro día
  const sent=[];
  const send=async(to,email)=>{sent.push(email);return {sent:true,id:`em_${sent.length}`};};
  // 6:00 de Argentina: las dos de hoy, ninguna atrasada todavía.
  await dailyDispatchNotices(new Date('2026-12-05T09:00:00Z'),send);
  assert.equal(sent.length,1);
  assert.equal(sent[0].subject,'Hoy vencen 2 despachos de Mercado Libre');
  assert.match(sent[0].html,/Venta #101 · Remera azul/);assert.match(sent[0].html,/Tenés hasta hoy a las 08:00/);assert.match(sent[0].html,/Tenés hasta hoy a las 13:00/);
  assert.doesNotMatch(sent[0].html,/#102/);
  await dailyDispatchNotices(new Date('2026-12-05T09:30:00Z'),send);
  assert.equal(sent.length,1,'the morning mail goes once a day');
  // A las 9:00 se atrasó la de las 8:00: un aviso, una sola vez.
  await dispatchNotices('s',{now:new Date('2026-12-05T12:00:00Z'),send});
  await dispatchNotices('s',{now:new Date('2026-12-05T12:30:00Z'),send});
  assert.equal(sent.length,2);
  assert.equal(sent[1].subject,'Tenés 1 venta de Mercado Libre atrasada para despachar');
  assert.match(sent[1].html,/era hasta hoy, 08:00/);assert.doesNotMatch(sent[1].html,/#100/);
  // A las 14:00 se atrasa la otra: solo esa.
  await dispatchNotices('s',{now:new Date('2026-12-05T17:00:00Z'),send});
  assert.equal(sent.length,3);assert.match(sent[2].html,/#100/);assert.doesNotMatch(sent[2].html,/#101/);
  // Durante el día no sale el aviso "de la mañana" y lo que ya se avisó no se repite.
  await dailyDispatchNotices(new Date('2026-12-05T18:00:00Z'),send);
  assert.equal(sent.length,3);
  // Si el envío falla por algo pasajero, se reintenta en la próxima pasada.
  await order('103','2026-12-05T18:00:00Z');
  await dispatchNotices('s',{now:new Date('2026-12-05T19:00:00Z'),send:async()=>({sent:false,reason:'network'})});
  await dispatchNotices('s',{now:new Date('2026-12-05T19:05:00Z'),send});
  assert.equal(sent.length,4);assert.match(sent[3].html,/#103/);
});

test('the dispatch mail has one block per channel and is translated',()=>{
  const now=new Date('2026-12-05T12:00:00Z'),item=(channel,number,shipBy,title=null)=>({channel,orderId:number,number,title,items:1,shipBy,sla:null,substatus:null,state:'today'});
  const one=dispatchEmail({ownerName:'Ana',storeName:'Casa',now,channels:[{channel:'mercadolibre',today:[item('mercadolibre','2000123','2026-12-05T16:00:00Z','Remera')],overdue:[item('mercadolibre','2000100','2026-12-05T11:00:00Z')]}]});
  assert.equal(one.subject,'Hoy vence 1 despacho de Mercado Libre');
  assert.match(one.html,/apple-icon\.png/);assert.match(one.html,/section=despachos/);
  assert.match(one.text,/Venta #2000123 · Remera: Tenés hasta hoy a las 13:00/);assert.match(one.text,/Venta #2000100: Atrasada: era hasta hoy, 08:00/);
  const both=dispatchEmail({ownerName:null,storeName:'Casa',now,channels:[{channel:'mercadolibre',today:[item('mercadolibre','2000123','2026-12-05T16:00:00Z')],overdue:[]},{channel:'tiendanube',today:[item('tiendanube','581','2026-12-06T02:59:59Z','Crema')],overdue:[item('tiendanube','580','2026-12-05T02:59:59Z')]}]});
  assert.equal(both.subject,'Hoy vencen 2 despachos');
  assert.ok(both.text.indexOf('Mercado Libre')<both.text.indexOf('#2000123')&&both.text.indexOf('#2000123')<both.text.indexOf('Tiendanube')&&both.text.indexOf('Tiendanube')<both.text.indexOf('#580'),'cada venta va debajo de su canal');
  assert.match(both.text,/Venta #580: Atrasada: era hasta ayer\n/);assert.match(both.text,/Venta #581 · Crema: Tenés hasta hoy\n/);
  const en=translateEmail(one,'en');
  assert.equal(en.subject,'1 Mercado Libre shipment is due today');assert.match(en.html,/Sale #2000123 · Remera/);const plain=text=>text.replace(/https:\S+/g,'');assert.doesNotMatch(plain(en.text),/Tenés|Atrasada|despach/);
  const pt=translateEmail(both,'pt');
  assert.doesNotMatch(plain(pt.text),/Tenés|hasta|vencen/);
});

test('the sync reads the dispatch deadline and the reputation from Mercado Libre (simulated API)',async()=>{
  Object.assign(process.env,{MELI_APP_ID:'12345',MELI_APP_SECRET:'synthetic',TOKEN_ENCRYPTION_KEY:Buffer.alloc(32,7).toString('base64'),RENTIA_PUBLIC_ORIGIN:'https://rentia.example.invalid'});
  const {encryptToken}=await import('../lib/token-crypto.ts');
  const {newMeliProgress}=await import('../lib/mercadolibre-data.ts');
  const {reconcileMercadoLibre}=await import('../lib/mercadolibre-sync.ts');
  const {pg,driver}=await createTestDatabase();setDatabase(driver);
  await pg.query("INSERT INTO accounts (user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES ('s','s@example.invalid','Ana','Casa','2026-11-01','2026-11-01','2026-11-01')");
  const token=await encryptToken(JSON.stringify({version:1,accessToken:'fixture-access',refreshToken:'fixture-refresh',expiresAt:Date.now()+3600000,sellerId:'777'}),process.env.TOKEN_ENCRYPTION_KEY);
  await pg.query("INSERT INTO integrations (user_id,provider,external_store_id,encrypted_access_token,token_iv,status,connected_at,updated_at) VALUES ('s','mercadolibre','777',$1,$2,'connected','2026-11-01','2026-11-01')",[token.encryptedToken,token.iv]);
  const progress={...newMeliProgress('777',new Date(Date.now()-3600000).toISOString()),phase:'done',windows:[]};
  await pg.query("INSERT INTO sync_jobs (user_id,provider,state_json,updated_at) VALUES ('s','mercadolibre',$1,$2)",[JSON.stringify(progress),new Date().toISOString()]);
  const created=new Date(Date.now()-86400000).toISOString();
  // Ventas guardadas antes de esta función: están por despachar pero sin plazo consultado.
  for(const id of ['500','501'])await pg.query("INSERT INTO orders (user_id,provider,external_order_id,order_number,status,payment_status,shipping_status,source_shipping_cost,source_commission_cost,source_commission_checked_at,total,source_created_at,source_updated_at,synced_at) VALUES ('s','mercadolibre',$1,$1,'paid','paid','ready_to_ship',10,10,$2,1000,$3,$3,$3)",[id,new Date().toISOString(),created]);
  const requests=[];
  const original=globalThis.fetch;
  globalThis.fetch=async(input,options={})=>{
    const url=new URL(String(input));requests.push(url.pathname);
    assert.equal(options.headers.authorization,'Bearer fixture-access');
    const order=id=>({id:Number(id),seller:{id:777},currency_id:'ARS',status:'paid',date_created:created,date_last_updated:new Date().toISOString(),total_amount:1000,shipping:{id:Number(`4${id}`)},order_items:[{item:{id:'MLA1',title:'Remera'},quantity:1,unit_price:1000,sale_fee:100}],payments:[{status:'approved',payment_type:'credit_card',installments:1}]});
    if(/^\/orders\/50[01]$/.test(url.pathname))return Response.json(order(url.pathname.split('/')[2]));
    if(url.pathname==='/shipments/4500')return Response.json({id:4500,status:'ready_to_ship',substatus:'ready_to_print',sender_id:777,logistic:{type:'cross_docking'}});
    if(url.pathname==='/shipments/4501')return Response.json({id:4501,status:'ready_to_ship',substatus:'ready_to_print',sender_id:777,logistic:{type:'fulfillment'}});
    if(/^\/shipments\/450[01]\/costs$/.test(url.pathname))return Response.json({senders:[{user_id:777,cost:50}]});
    if(/^\/shipments\/450[01]\/orders$/.test(url.pathname))return Response.json([{order_id:url.pathname.split('/')[2].slice(1),seller_id:777,requested_quantity:1}]);
    if(url.pathname==='/shipments/4500/sla')return Response.json({status:'on_time',expected_date:'2026-12-09T13:00:00-03:00',last_updated:'2026-12-08T10:00:00Z'});
    if(url.pathname==='/users/777')return Response.json({id:777,site_id:'MLA',nickname:'TIENDA',seller_reputation:{level_id:'5_green',metrics:{sales:{period:'60 days',completed:300},claims:{period:'60 days',rate:0.01,value:3},delayed_handling_time:{period:'60 days',rate:0.02,value:6},cancellations:{period:'60 days',rate:0,value:0}}}});
    throw new Error(`Unexpected route ${url.pathname}`);
  };
  try {
    const result=await reconcileMercadoLibre('s');
    assert.equal(result.error,undefined);
  } finally {globalThis.fetch=original;}
  assert.ok(requests.includes('/shipments/4500/sla'));
  assert.ok(!requests.includes('/shipments/4501/sla'),'Full shipments have no seller deadline: not asked');
  const rows=(await pg.query("SELECT external_order_id,meli_shipment_id,meli_ship_by,meli_ship_pending,meli_ship_checked_at FROM orders ORDER BY external_order_id")).rows;
  assert.deepEqual(rows.map(row=>[row.external_order_id,row.meli_shipment_id,row.meli_ship_by,row.meli_ship_pending]),[['500','4500','2026-12-09T16:00:00.000Z',1],['501','4501',null,0]]);
  assert.ok(rows.every(row=>row.meli_ship_checked_at));
  const saved=await meliDb.getMeliReputation('s');
  assert.equal(saved.site_id,'MLA');
  const view=reputation.reputationView(reputation.readStoredReputation(saved.reputation_json),saved.site_id);
  assert.equal(view.headline,'Te queda 1 reclamo antes de bajar de color.','1,5 % of 300 sales is 4 claims; there are 3');
  assert.doesNotMatch(saved.reputation_json,/TIENDA/,'only the reputation is stored, not the whole user');
  // La siguiente tanda no vuelve a pedir lo mismo: plazos recién consultados y reputación de hace minutos.
  requests.length=0;globalThis.fetch=async input=>{requests.push(new URL(String(input)).pathname);throw new Error('no calls expected');};
  try {await reconcileMercadoLibre('s');} finally {globalThis.fetch=original;}
  assert.deepEqual(requests,[]);
});

test('the dashboard notice mentions the reputation only when it is about to drop a color',()=>{
  const stored=(cancellations)=>reputation.readMeliReputation(user({level_id:'5_green',metrics:{sales:{period:'60 days',completed:244},claims:{period:'60 days',rate:0,value:0},delayed_handling_time:{period:'60 days',rate:0.05,value:10},cancellations:{period:'60 days',rate:cancellations/244,value:cancellations}}}));
  assert.equal(reputation.reputationAtRisk(stored(0),'MLA'),null,'2 left: calm, no notice');
  assert.equal(reputation.reputationAtRisk(stored(1),'MLA'),'Te queda 1 cancelación antes de bajar de color.');
  assert.match(reputation.reputationAtRisk(stored(4),'MLA'),/^Pasaste el límite de cancelaciones/);
  assert.equal(reputation.reputationAtRisk(null,'MLA'),null);
});
