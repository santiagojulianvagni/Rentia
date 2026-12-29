import test from 'node:test';
import assert from 'node:assert/strict';
import {readMeliReputation,reputationAlert,reputationView,salesToLimit,hurtLists,reputationTips,reputationPeriodDays} from '../lib/meli-reputation.ts';

// Aviso de reputación de Mercado Libre: Rojo y Naranja avisan siempre, con cuántas ventas faltan
// para subir de color, qué ventas la bajaron y qué hacer.
const stored=(level,metrics)=>readMeliReputation({id:1,site_id:'MLA',seller_reputation:{level_id:level,metrics:{sales:{period:'60 days',completed:27},...metrics}}});
const red=stored('1_red',{claims:{period:'60 days',rate:3/27,value:3},cancellations:{period:'60 days',rate:1/27,value:1},delayed_handling_time:{period:'60 days',rate:0.115,value:3}});

test('sales needed to get a metric back under the limit',()=>{
  assert.equal(salesToLimit(3,27,0.06),23,'3 claims need 50 sales for 6 %');
  assert.equal(salesToLimit(1,27,0.03),7,'1 cancellation needs 34 sales for 3 %');
  assert.equal(salesToLimit(0,27,0.06),0);
  assert.equal(salesToLimit(3,null,0.06),0);
  assert.equal(salesToLimit(3,60,0.06),0,'already under the limit');
});

test('a red reputation always shows the notice, naming every metric over the limit',()=>{
  const alert=reputationAlert(red,'MLA');
  assert.equal(alert.tone,'red');assert.equal(alert.target,'orange');
  assert.equal(alert.title,'Mercado Libre: tu reputación está en Rojo');
  assert.equal(alert.sub,'Tenés 2 cosas pasadas del límite: reclamos 11,1 % (máximo 6 %) y cancelaciones 3,7 % (máximo 3 %). Con unas 23 ventas sin reclamos ni cancelaciones subís a Naranja.');
  const byKey=Object.fromEntries(alert.goals.map(goal=>[goal.key,goal]));
  assert.equal(byKey.claims.missing,23);assert.equal(byKey.cancellations.missing,7);
  assert.equal(byKey.delayed.state,'ok');assert.equal(byKey.delayed.missing,0);
  assert.ok(Math.abs(byKey.claims.progress-27/50)<1e-9,'bar: 27 of the 50 sales needed');
  assert.ok(Math.abs(byKey.delayed.progress-0.115/0.22)<1e-9,'bar: share of the maximum used');
  // El titular de Despachos también nombra todo lo pasado.
  assert.equal(reputationView(red,'MLA').headline,'Para subir a naranja, tus reclamos tienen que bajar a 6 % o menos de tus ventas, y tus cancelaciones a 3 %.');
});

test('orange shows how to climb to yellow; green only when about to drop; other sites never',()=>{
  const orange=stored('2_orange',{claims:{period:'60 days',rate:1/27,value:1},cancellations:{period:'60 days',rate:0,value:0},delayed_handling_time:{period:'60 days',rate:0.05,value:1}});
  const alert=reputationAlert(orange,'MLA');
  assert.equal(alert.tone,'orange');assert.equal(alert.target,'yellow');
  assert.equal(alert.sub,'Tenés los reclamos pasados del límite: 3,7 % (máximo 3 %). Con unas 7 ventas sin reclamos subís a Amarillo.');
  const calm=readMeliReputation({id:1,seller_reputation:{level_id:'5_green',metrics:{sales:{period:'60 days',completed:500},claims:{period:'60 days',rate:0,value:0},cancellations:{period:'60 days',rate:0,value:0},delayed_handling_time:{period:'60 days',rate:0,value:0}}}});
  assert.equal(reputationAlert(calm,'MLA'),null);
  const tight=readMeliReputation({id:1,seller_reputation:{level_id:'5_green',metrics:{sales:{period:'60 days',completed:244},claims:{period:'60 days',rate:0,value:0},delayed_handling_time:{period:'60 days',rate:0.05,value:10},cancellations:{period:'60 days',rate:1/244,value:1}}}});
  const risk=reputationAlert(tight,'MLA');
  assert.equal(risk.tone,'risk');assert.equal(risk.sub,'Te queda 1 cancelación antes de bajar de color.');
  assert.equal(reputationAlert(red,'MLB'),null,'limits are only known for Argentina');
  assert.equal(reputationAlert(null,'MLA'),null);
  // Verde claro ya no queda mudo: se mide contra el amarillo.
  const light=stored('4_light_green',{claims:{period:'60 days',rate:1/27,value:1},cancellations:{period:'60 days',rate:0,value:0},delayed_handling_time:{period:'60 days',rate:0,value:0}});
  assert.equal(reputationAlert(light,'MLA').tone,'risk');
  assert.equal(reputationAlert(readMeliReputation({id:1,seller_reputation:{level_id:'4_light_green',metrics:{sales:{period:'60 days',completed:500},claims:{period:'60 days',rate:0,value:0},cancellations:{period:'60 days',rate:0,value:0},delayed_handling_time:{period:'60 days',rate:0,value:0}}}}),'MLA'),null,'light green with room to spare: no notice');
});

test('red with every number already inside orange explains that the color updates daily',()=>{
  const fixed=stored('1_red',{claims:{period:'60 days',rate:1/27,value:1},cancellations:{period:'60 days',rate:0,value:0},delayed_handling_time:{period:'60 days',rate:0,value:0}});
  assert.match(reputationAlert(fixed,'MLA').sub,/ya están dentro del naranja/);
});

test('claims and cancellations go apart, open claims first, with the day each one stops counting',()=>{
  const sale=(orderId,date,extra={})=>({orderId,title:'Pack X10 Mascarilla',date,total:55000,kind:'claim',open:false,cause:'faulty',reason:null,refunded:true,...extra});
  const sales=[sale('1','2026-05-14T10:00:00Z'),sale('2','2026-05-25T10:00:00Z',{open:true,cause:'missing'}),sale('3','2026-11-26T10:00:00Z',{title:'Kit',kind:'cancelled',cause:null}),sale('4','2026-12-01T10:00:00Z',{kind:'refund',cause:null})];
  const lists=hurtLists(sales,365);
  assert.deepEqual(lists.claims.map(item=>item.orderId),['2','1']);assert.deepEqual(lists.cancelled.map(item=>item.orderId),['3']);
  assert.equal(lists.firstLeaves.slice(0,10),'2027-05-14');assert.equal(lists.lastLeaves.slice(0,10),'2027-05-25');
  const tips=reputationTips(reputationAlert(red,'MLA'),sales);
  assert.deepEqual(tips.map(tip=>tip.key),['open:2','repeat:2:Pack X10 Mascarilla','faulty:1','missing:1','answer','stock','keep']);
  assert.equal(tips[0].orderId,'2');
  assert.match(tips[1].detail,/2 ventas con reclamo · 2 con reembolso · \$ 110\.000/);
  assert.match(tips[2].detail,/llegó distinto o con fallas: 1 de 2/);
  assert.equal(tips[6].detail,'Las demoras están bien: 11,5 % de un máximo de 22 %.');
  // Otro reclamo del mismo producto cambia la clave: el consejo tildado vuelve a aparecer.
  assert.equal(reputationTips(reputationAlert(red,'MLA'),[...sales,sale('5','2026-12-02T10:00:00Z')])[1].key,'repeat:3:Pack X10 Mascarilla');
});

test('the period Mercado Libre measures, in days',()=>{
  assert.equal(reputationPeriodDays(red),60);
  assert.equal(reputationPeriodDays(stored('1_red',{claims:{period:'365 days',rate:0,value:0}})),365);
  assert.equal(reputationPeriodDays(null),60);
});

test('the sales that hurt the reputation come from the database: claims, paid cancellations and refunds',async()=>{
  const {registerHooks}=await import('node:module');const {readFileSync}=await import('node:fs');const {fileURLToPath}=await import('node:url');
  const ts=(await import('typescript')).default;
  registerHooks({resolve(specifier,context,next){try{return next(specifier,context);}catch(error){if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);throw error;}},
    load(url,context,next){if(!url.startsWith('file:')||!url.endsWith('.ts'))return next(url,context);return {format:'module',shortCircuit:true,source:ts.transpileModule(readFileSync(fileURLToPath(url),'utf8'),{fileName:fileURLToPath(url),compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText};}});
  const {createTestDatabase}=await import('./helpers/postgres.mjs');
  const {setDatabase}=await import('../db/client.ts');
  const {meliReputationSales}=await import('../db/mercadolibre.ts');
  const {pg,driver}=await createTestDatabase();setDatabase(driver);
  await pg.query("INSERT INTO accounts (user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES ('s','a@b.com','Ana','Tienda','2026-11-01','2026-11-01','2026-11-01')");
  const order=async(id,status,payment,postSale,date='2026-12-04T10:00:00Z')=>{
    await pg.query("INSERT INTO orders (user_id,provider,external_order_id,order_number,status,payment_status,total,source_created_at,synced_at,meli_post_sale_json) VALUES ('s','mercadolibre',$1,$1,$2,$3,1000,$4,$4,$5)",[id,status,payment,date,postSale]);
    await pg.query("INSERT INTO order_items (user_id,provider,external_order_id,external_line_id,name,quantity,unit_price) VALUES ('s','mercadolibre',$1,'1','Remera azul',1,1000)",[id]);
  };
  const claim=JSON.stringify({version:1,refundAmount:null,refundStatus:'none',claims:[{id:'9',status:'opened',type:'mediations',stage:'claim',resolution:null}],claimsChecked:true,claimsError:null});
  await order('1','paid','paid',claim);
  await order('2','cancelled','refunded',null);
  await order('3','cancelled','pending',null);
  await order('4','paid','paid',null);
  await order('5','paid','refunded',null,'2026-01-01T10:00:00Z');
  const rows=await meliReputationSales('s','2026-11-01T00:00:00Z');
  assert.deepEqual(rows.map(row=>row.external_order_id).sort(),['1','2'],'unpaid cancellations, normal sales and old ones are left out');
  assert.equal(rows[0].item_name,'Remera azul');
  await pg.close();
});
