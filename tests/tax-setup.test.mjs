import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {createTestDatabase} from './helpers/postgres.mjs';

// Impuestos de la tienda: «No pago impuestos por venta», el aviso con su impacto, el historial de
// «Solo desde hoy» y la carga guiada (lib/tax-setup.ts, db/tax-setup.ts, /api/settings/taxes).
registerHooks({resolve(specifier,context,next){
  if(/\/lib\/session$/.test(specifier))return {url:'data:text/javascript,export async function getRentiaUser(){return {id:"store-tax",role:"owner"};}export function canManageRentia(){return true;}',shortCircuit:true};
  if(specifier==='next/server')return next('next/server.js',context);
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
}});
const tax=await import('../lib/tax-setup.ts');
const {calculateOrderCosts}=await import('../lib/cost-engine.ts');
const {costSettings}=await import('../lib/order-calculations.ts');
const {summarizeOrders}=await import('../lib/order-summary.ts');
const {weeklySummaryEmail}=await import('../lib/email/templates.ts');
const {setDatabase}=await import('../db/client.ts');
const database=await import('../db/database.ts');
const {saveCostRule}=await import('../db/store-costs.ts');
const taxDb=await import('../db/tax-setup.ts');
const endpoint=await import('../app/api/settings/taxes/route.ts');

const close=(actual,expected,message)=>assert.ok(Math.abs(actual-expected)<1e-6,`${message??''} ${actual} ≠ ${expected}`);
const request=(method,body)=>new Request('https://rentia.example.invalid/api/settings/taxes',{method,headers:{'content-type':'application/json',origin:'https://rentia.example.invalid'},body:body===undefined?undefined:JSON.stringify(body)});

test('the impact of an example IIBB rate matches the audit numbers (3,5 % over $ 3.165.407)',()=>{
  // Ganancia real de 30 días $ 149.074 con impuestos en $ 0: con 3,5 % se van $ 110.789 y quedan unos $ 38.285.
  close(tax.profitWithTaxRate(149074,3165407,0,3.5),149074-110789.245);
  assert.equal(Math.round(tax.profitWithTaxRate(149074,3165407,0,3.5)),38285);
  // Si ya había impuestos restados (por ejemplo, de un historial), se devuelven antes de restar el nuevo %.
  close(tax.profitWithTaxRate(1000,10000,200,3),1000+200-300);
  close(tax.profitWithTaxRate(1000,10000,0,-5),1000,'un % negativo no suma ganancia');
});

test('the estimated income statement moves taxes, margins and the net result by the same amount',()=>{
  const metrics={revenue:2160461,taxes:0,profitBeforeAds:1376390,profit:21965,orders:24};
  const estimated=tax.metricsWithTaxRate(metrics,2160461,0,3.5);
  const delta=2160461*0.035;
  close(estimated.taxes,delta);close(estimated.profitBeforeAds,1376390-delta);close(estimated.profit,21965-delta);
  assert.equal(estimated.revenue,metrics.revenue);assert.equal(estimated.orders,24);
  assert.ok(estimated.profit<0,'diciembre pasa de ganar a perder');
  // Locales físicos: sus impuestos (100) quedan; solo cambia la parte de las órdenes (base 10.000, hoy 0).
  close(tax.metricsWithTaxRate({taxes:100,profitBeforeAds:5000,profit:3000},10000,0,2).taxes,300);
});

test('tax status: loaded with a %, zero once confirmed, pending otherwise; the short notice can be snoozed',()=>{
  assert.equal(tax.taxStatus(3,null),'loaded');assert.equal(tax.taxStatus(0,'2026-12-20T10:00:00Z'),'zero');assert.equal(tax.taxStatus(0,null),'pending');
  const view=tax.taxSetupView({tax_percent:0,tax_zero_confirmed_at:null,tax_notice_snoozed_until:'2027-01-10T00:00:00.000Z'},{revenue:1000,taxes:0,orders:3});
  assert.deepEqual({status:view.status,base:view.base,current:view.current,orders:view.orders},{status:'pending',base:1000,current:0,orders:3});
  const now=Date.parse('2026-12-20T12:00:00Z');
  assert.equal(tax.taxNoticeVisible(view,now),false,'cerrado por 30 días');
  assert.equal(tax.taxNoticeVisible(view,Date.parse('2027-01-11T00:00:00Z')),true,'vuelve a aparecer');
  assert.equal(tax.taxNoticeVisible({...view,status:'zero',snoozedUntil:null},now),false);
  assert.equal(tax.taxNoticeVisible(null,now),false);
  // Mail del lunes: con el aviso abierto trae el ejemplo; cerrado o sin ventas, no.
  assert.deepEqual(tax.weeklyTaxNote({...view,snoozedUntil:null},500,now),{rate:3.5,profitWith:500-35});
  assert.equal(tax.weeklyTaxNote(view,500,now),null);
  assert.equal(tax.weeklyTaxNote({...view,snoozedUntil:null,base:0},500,now),null);
});

test('simulators add the example rate only while taxes are unconfirmed and the switch is on',()=>{
  close(tax.simulatedTaxRate(0,'pending',3.5,true),0.035);
  assert.equal(tax.simulatedTaxRate(0,'pending',3.5,false),0);
  assert.equal(tax.simulatedTaxRate(0.03,'loaded',3.5,true),0.03);
  assert.equal(tax.simulatedTaxRate(0,'zero',3.5,true),0);
  assert.equal(tax.simulatedTaxRate(0.02,null,3.5,true),0.02,'sin datos de impuestos, la tasa del canal');
});

test('«Solo desde hoy» keeps the old % for earlier sales, even with several changes',()=>{
  const day1='2026-11-01T03:00:00.000Z',day2='2026-12-20T03:00:00.000Z';
  let history=tax.taxHistoryAfterChange([],3,4,day1);
  assert.deepEqual(history,[{until:day1,percent:3}]);
  assert.equal(tax.taxPercentAt(4,history,'2026-10-31T20:00:00Z'),3);
  assert.equal(tax.taxPercentAt(4,history,'2026-11-01T03:00:00.000Z'),4,'desde el corte vale el nuevo');
  history=tax.taxHistoryAfterChange(history,4,5,day2);
  assert.deepEqual(history,[{until:day1,percent:3},{until:day2,percent:4}]);
  assert.equal(tax.taxPercentAt(5,history,'2026-10-15T12:00:00Z'),3);
  assert.equal(tax.taxPercentAt(5,history,'2026-12-01T12:00:00Z'),4);
  assert.equal(tax.taxPercentAt(5,history,'2026-12-20T15:00:00Z'),5);
  // Dos cambios el mismo día: el corte de ese día no se pisa (las ventas de antes siguen con 4 %).
  assert.deepEqual(tax.taxHistoryAfterChange(history,5,6,day2),history);
  // Sin cambio de %, no hace falta corte.
  assert.deepEqual(tax.taxHistoryAfterChange([],3,3,day1),[]);
  // Lo guardado se lee aunque venga desordenado, y se descarta lo inválido.
  assert.deepEqual(tax.parseTaxHistory(JSON.stringify([{until:day2,percent:4},{until:'x',percent:1},{until:day1,percent:3},{until:day1,percent:-1}])),[{until:day1,percent:3},{until:day2,percent:4}]);
  assert.deepEqual(tax.parseTaxHistory('no es json'),[]);assert.deepEqual(tax.parseTaxHistory(null),[]);
});

test('the cost engine charges each sale the % that applied on its date',()=>{
  const settings={...costSettings({commission_percent:0,tax_percent:5,tax_history:JSON.stringify([{until:'2026-12-01T03:00:00.000Z',percent:2}])})};
  const at=date=>calculateOrderCosts({provider:'tiendanube',total:1000,payment_method:'transferencia',source_shipping_cost:0,source_created_at:date},settings,[]).taxes;
  close(at('2026-11-30T12:00:00Z'),20);
  close(at('2026-12-02T12:00:00Z'),50);
  // Sin historial, todo el historial con el % actual (como antes).
  close(calculateOrderCosts({provider:'tiendanube',total:1000,source_created_at:'2020-01-01T00:00:00Z'},costSettings({tax_percent:5}),[]).taxes,50);
});

test('data quality: confirming «No pago impuestos por venta» releases the 89 cap and says how many points it took',async()=>{
  async function* source(orders){for(const order of orders)yield order;}
  const order={provider:'tiendanube',external_order_id:'1',source_created_at:'2026-12-10T12:00:00Z',payment_status:'paid',status:'open',total:1000,product_cost:400,item_count:1,missing_product_costs:0,payment_method:'transferencia',source_shipping_cost:100,currency:'ARS'};
  const run=async extra=>(await summarizeOrders(source([order]),costSettings({commission_percent:3,...extra}),[],30,true,new Date('2026-12-15T03:00:00Z'))).quality;
  const pending=await run({tax_percent:0});
  assert.equal(pending.taxesUnconfirmed,true);assert.equal(pending.score,89);assert.equal(pending.taxPenalty,11);
  const confirmed=await run({tax_percent:0,tax_zero_confirmed_at:'2026-12-20T10:00:00Z'});
  assert.equal(confirmed.taxesUnconfirmed,false);assert.equal(confirmed.score,100);assert.equal(confirmed.status,'excellent');assert.equal(confirmed.taxPenalty,0);
  // Con un % cargado «Solo desde hoy», un período viejo puede tener impuestos en $ 0: ya está confirmado.
  const loaded=await run({tax_percent:3,tax_history:JSON.stringify([{until:'2026-12-20T03:00:00.000Z',percent:0}])});
  assert.equal(loaded.taxesUnconfirmed,false);assert.equal(loaded.score,100);
});

test('guided setup: Responsable Inscripto pays IIBB on sales without IVA; monotributo goes to fixed costs',()=>{
  const ri=tax.guidedTaxPlan({regime:'ri',province:'pba',iibbRate:3.5,convenio:false,bank:true,iibbIncluded:true,cuota:45000,iibbMonthly:8000});
  close(ri.iibbPercent,2.8926);close(ri.bankPercent,0.6);close(ri.perSalePercent,3.4926);
  assert.equal(ri.cuota,0);assert.equal(ri.iibbMonthly,0,'un inscripto no tiene cuota fija');
  const mono=tax.guidedTaxPlan({regime:'mono',province:'tuc',iibbRate:3.5,convenio:false,bank:false,iibbIncluded:false,cuota:45000.4,iibbMonthly:8000});
  assert.deepEqual(mono,{perSalePercent:0,iibbPercent:0,bankPercent:0,cuota:45000,iibbMonthly:8000});
  assert.equal(tax.guidedTaxPlan({regime:'mono',province:'pba',iibbRate:0,convenio:false,bank:false,iibbIncluded:true,cuota:45000,iibbMonthly:8000}).iibbMonthly,0,'incluido en la cuota');
  close(tax.guidedTaxPlan({regime:'ri',province:'pba',iibbRate:99,convenio:false,bank:false,iibbIncluded:true,cuota:0,iibbMonthly:0}).iibbPercent,16.5289,'tope de 20 %');
  // Las sugerencias por provincia se pueden cambiar: una provincia desconocida cae en Buenos Aires.
  assert.equal(tax.taxProvince('xyz').key,'pba');assert.equal(tax.taxProvince('cba').iibb,4.75);
});

test('guided preview: the new profit subtracts the per-sale % and only the new part of the fixed costs',()=>{
  const share=amount=>amount; // un mes entero
  const period={profit:149074,revenue:3165407,base:3165407,currentTaxes:0,orders:36};
  const ri=tax.guidedTaxPlan({regime:'ri',province:'pba',iibbRate:3.5,convenio:false,bank:true,iibbIncluded:true,cuota:0,iibbMonthly:0});
  const preview=tax.guidedTaxPreview(ri,period,{cuota:0,iibbMonthly:0},share);
  close(preview.total,3165407*0.034926,'total de las líneas');
  close(preview.after,149074-3165407*ri.perSalePercent/100);
  close(preview.perSaleAfter,preview.after/36);close(preview.marginAfter,preview.after/3165407*100);
  // Monotributo con la cuota ya cargada por la carga guiada: solo resta la diferencia.
  const mono=tax.guidedTaxPlan({regime:'mono',province:'tuc',iibbRate:0,convenio:false,bank:false,iibbIncluded:false,cuota:50000,iibbMonthly:8000});
  const again=tax.guidedTaxPreview(mono,period,{cuota:45000,iibbMonthly:0},share);
  close(again.total,58000);close(again.after,149074-5000-8000);
  assert.equal(tax.guidedTaxPreview(mono,{...period,orders:0,revenue:0},{cuota:0,iibbMonthly:0},share).perSaleBefore,null);
});

test('the Monday email adds the short tax notice only when it applies',()=>{
  const week={revenue:100000,profit:20000,margin:20,orders:10,aov:10000,adSpend:0};
  const base={ownerName:'Ana',storeName:'Tienda',from:'2026-12-07',to:'2026-12-13',current:week,previous:week};
  const withTaxes=weeklySummaryEmail({...base,taxes:{rate:3.5,profitWith:16500}});
  assert.match(withTaxes.html,/Tus impuestos están en 0 %/);assert.match(withTaxes.html,/3,5 % de Ingresos Brutos/);
  assert.doesNotMatch(weeklySummaryEmail(base).html,/Tus impuestos están en 0 %/);
});

test('settings API: confirm, reset, snooze and the guided setup save into the store tax settings',async()=>{
  const {pg,driver}=await createTestDatabase();setDatabase(driver);
  try {
    await pg.query("INSERT INTO accounts (user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at,tax_condition,cuit) VALUES ('store-tax','t@example.invalid','Owner','Store','2026-10-01','2026-10-01','2026-10-01','monotributo','20123456786')");
    // Sin configuración guardada no hay nada que confirmar.
    assert.equal((await endpoint.POST(request('POST',{action:'confirm_zero'}))).status,409);
    await pg.query("INSERT INTO store_settings (user_id,tax_percent,onboarding_complete,updated_at) VALUES ('store-tax',0,1,'2026-10-01')");
    // Un gasto fijo cargado a mano nunca lo toca la carga guiada.
    await saveCostRule('store-tax',{id:0,category:'additional',name:'Cuota del monotributo',match_value:null,calculation:'fixed_monthly',amount:1,percentage:0,starts_at:null,ends_at:null,enabled:1,due_day:null,history:[]});

    let view=(await (await endpoint.GET(request('GET'))).json()).taxes;
    assert.equal(view.status,'pending');assert.equal(view.profileCondition,'monotributo');assert.equal(view.cuit,'20123456786');assert.deepEqual(view.fixedNow,{cuota:0,iibbMonthly:0});

    assert.equal((await endpoint.POST(request('POST',{action:'confirm_zero'}))).status,200);
    let settings=await database.getSettings('store-tax');
    assert.ok(settings.tax_zero_confirmed_at);assert.equal(costSettings(settings).tax_zero_confirmed,true,'llega al cálculo de Calidad de datos');
    assert.equal((await endpoint.POST(request('POST',{action:'reset'}))).status,200);
    assert.equal((await database.getSettings('store-tax')).tax_zero_confirmed_at,null);

    const snoozed=await endpoint.POST(request('POST',{action:'snooze'}));
    assert.equal(snoozed.status,200);
    const until=(await snoozed.json()).until;
    assert.ok(Date.parse(until)-Date.now()>29*864e5&&Date.parse(until)-Date.now()<=30*864e5+5000);
    assert.equal((await database.getSettings('store-tax')).tax_notice_snoozed_until,until);

    // Datos inválidos: nada se guarda.
    assert.equal((await endpoint.POST(request('POST',{action:'setup',regime:'ri',province:'pba',iibbRate:50,since:'todo',cuota:0,iibbMonthly:0}))).status,400);
    assert.equal((await endpoint.POST(request('POST',{action:'borrar'}))).status,400);

    // Responsable Inscripto a todo el historial: el % lo calcula el servidor.
    const saved=await endpoint.POST(request('POST',{action:'setup',regime:'ri',province:'pba',iibbRate:3.5,convenio:true,bank:true,iibbIncluded:true,cuota:0,iibbMonthly:0,since:'todo',perSalePercent:99}));
    assert.equal(saved.status,200);
    settings=await database.getSettings('store-tax');
    close(settings.tax_percent,3.4926);assert.equal(settings.tax_history,null);assert.ok(settings.tax_zero_confirmed_at);assert.equal(settings.tax_notice_snoozed_until,null);
    view=(await (await endpoint.GET(request('GET'))).json()).taxes;
    assert.equal(view.status,'loaded');assert.equal(view.setup.regime,'ri');assert.equal(view.setup.convenio,true);
    // Con un % cargado ya no se puede «confirmar $ 0».
    assert.equal((await endpoint.POST(request('POST',{action:'confirm_zero'}))).status,409);
  } finally {setDatabase(null);await pg.close();}
});

test('guided setup «Solo desde hoy» keeps past sales and past fixed costs as they were',async()=>{
  const {pg,driver}=await createTestDatabase();setDatabase(driver);
  try {
    await pg.query("INSERT INTO accounts (user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES ('store-tax','t@example.invalid','Owner','Store','2026-10-01','2026-10-01','2026-10-01')");
    await pg.query("INSERT INTO store_settings (user_id,tax_percent,onboarding_complete,updated_at) VALUES ('store-tax',3,1,'2026-10-01')");
    await saveCostRule('store-tax',{id:0,category:'additional',name:'Alquiler',match_value:null,calculation:'fixed_monthly',amount:100000,percentage:0,starts_at:null,ends_at:null,enabled:1,due_day:null,history:[]});
    const mono={regime:'mono',province:'tuc',iibbRate:0,convenio:false,bank:false,iibbIncluded:false,cuota:45000,iibbMonthly:8000};
    const day1=new Date('2026-11-10T15:00:00Z');
    await taxDb.saveGuidedTaxes('store-tax',{...mono,since:'hoy'},day1);
    let settings=await database.getSettings('store-tax');
    assert.equal(settings.tax_percent,0);
    assert.deepEqual(JSON.parse(settings.tax_history),[{until:'2026-11-10T03:00:00.000Z',percent:3}],'las ventas anteriores siguen con 3 %');
    const rules=async()=>(await pg.query("SELECT name,amount,starts_at,ends_at,managed_by FROM cost_rules WHERE user_id='store-tax' ORDER BY id")).rows;
    assert.deepEqual((await rules()).map(rule=>[rule.name,rule.amount,rule.starts_at,rule.ends_at,rule.managed_by]),[
      ['Alquiler',100000,null,null,null],
      ['Cuota del monotributo',45000,'2026-11-10',null,'tax_setup:cuota'],
      ['Ingresos Brutos (fijo por mes)',8000,'2026-11-10',null,'tax_setup:iibb_monthly'],
    ]);
    // El mismo día, otra cuota: se reemplaza la de hoy (no queda una regla de un día).
    await taxDb.saveGuidedTaxes('store-tax',{...mono,cuota:50000,since:'hoy'},new Date('2026-11-10T20:00:00Z'));
    assert.deepEqual((await rules()).filter(rule=>rule.managed_by==='tax_setup:cuota').map(rule=>[rule.amount,rule.starts_at,rule.ends_at]),[[50000,'2026-11-10',null]]);
    // Un mes después, Ingresos Brutos pasa a estar incluido y la cuota sube: lo anterior termina ayer.
    await taxDb.saveGuidedTaxes('store-tax',{...mono,cuota:60000,iibbIncluded:true,since:'hoy'},new Date('2026-12-15T12:00:00Z'));
    assert.deepEqual((await rules()).filter(rule=>rule.managed_by).map(rule=>[rule.managed_by,rule.amount,rule.starts_at,rule.ends_at]),[
      ['tax_setup:iibb_monthly',8000,'2026-11-10','2026-12-14'],
      ['tax_setup:cuota',50000,'2026-11-10','2026-12-14'],
      ['tax_setup:cuota',60000,'2026-12-15',null],
    ]);
    const view=await taxDb.getTaxSettings('store-tax',new Date('2026-12-16T12:00:00Z'));
    assert.deepEqual(view.fixedNow,{cuota:60000,iibbMonthly:0});assert.equal(view.status,'zero');
    // Ventas: antes del 10/11 con 3 %, después con 0 %.
    const config=costSettings(settings);
    close(calculateOrderCosts({provider:'tiendanube',total:1000,source_created_at:'2026-11-09T12:00:00Z'},config,[]).taxes,30);
    close(calculateOrderCosts({provider:'tiendanube',total:1000,source_created_at:'2026-11-11T12:00:00Z'},config,[]).taxes,0);
    // «A todo mi historial»: un solo gasto desde siempre y sin historial de %.
    await taxDb.saveGuidedTaxes('store-tax',{regime:'ri',province:'cba',iibbRate:4.75,convenio:false,bank:false,iibbIncluded:true,cuota:0,iibbMonthly:0,since:'todo'},new Date('2026-12-16T12:00:00Z'));
    settings=await database.getSettings('store-tax');
    close(settings.tax_percent,3.9256);assert.equal(settings.tax_history,null);
    assert.deepEqual((await rules()).map(rule=>rule.name),['Alquiler'],'los gastos de la carga guiada se van; el alquiler queda');
  } finally {setDatabase(null);await pg.close();}
});

test('dashboard notice: the % box takes Argentine decimals, keeps 0 to 30 and the bars follow it',()=>{
  assert.equal(tax.parseQuickTaxPercent('3,5'),3.5);assert.equal(tax.parseQuickTaxPercent('3.5'),3.5);
  assert.equal(tax.parseQuickTaxPercent(' 4,75 %'),4.75);assert.equal(tax.parseQuickTaxPercent(''),0);
  assert.equal(tax.parseQuickTaxPercent('45'),30,'más de 30 queda en 30');assert.equal(tax.parseQuickTaxPercent('-3'),3,'el signo no se toma');
  assert.equal(tax.cleanQuickTaxText('3.5'),'3,5');assert.equal(tax.cleanQuickTaxText('3,5,7'),'3,57');
  assert.equal(tax.cleanQuickTaxText('3,555'),'3,55');assert.equal(tax.cleanQuickTaxText('abc2x'),'2');
  assert.equal(tax.cleanQuickTaxText('45'),'30');assert.equal(tax.cleanQuickTaxText('30,5'),'30');
  assert.equal(tax.cleanQuickTaxText(',5'),'0,5');assert.equal(tax.cleanQuickTaxText('07'),'7');assert.equal(tax.cleanQuickTaxText('3,'),'3,');
  assert.equal(tax.quickTaxText(3.5),'3,5');assert.equal(tax.quickTaxText(1.25),'1,25');assert.equal(tax.quickTaxText(4),'4');
  assert.deepEqual(tax.QUICK_TAX_PRESETS,[1.5,3,3.5,4,5]);
  // $ 170.801 de ganancia sobre $ 3.220.400 cobrados: con 3,5 % se van $ 112.714 y quedan $ 58.087 (34 % de la barra).
  const cmp=tax.quickTaxCompare(170801,3220400,0,3.5);
  assert.equal(Math.round(cmp.tax),112714);assert.equal(Math.round(cmp.after),58087);assert.equal(cmp.losing,false);assert.equal(Math.round(cmp.afterWidth),34);
  const loss=tax.quickTaxCompare(50000,3220400,0,5);
  assert.equal(loss.losing,true);assert.equal(loss.afterWidth,0);
  assert.equal(tax.quickTaxCompare(-1000,10000,0,3).afterWidth,0,'sin ganancia la barra no se dibuja');
  assert.equal(tax.quickTaxCompare(1000,10000,0,0).after,1000);
});

test('settings API: «Guardar 3,5 % como mi impuesto» saves the % only while taxes are at 0',async()=>{
  const {pg,driver}=await createTestDatabase();setDatabase(driver);
  try {
    await pg.query("INSERT INTO accounts (user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES ('store-tax','t@example.invalid','Owner','Store','2026-10-01','2026-10-01','2026-10-01')");
    // Sin configuración guardada no hay dónde guardarlo.
    let response=await endpoint.POST(request('POST',{action:'percent',percent:3.5}));
    assert.equal(response.status,409);assert.equal((await response.json()).error,'settings_required');
    await pg.query("INSERT INTO store_settings (user_id,tax_percent,onboarding_complete,updated_at,tax_history,tax_notice_snoozed_until) VALUES ('store-tax',0,1,'2026-10-01','[{\"until\":\"2026-11-01T03:00:00.000Z\",\"percent\":2}]','2027-01-01T00:00:00.000Z')");
    // Fuera de rango o en 0: no se guarda nada.
    for(const percent of [0,-1,31,'abc'])assert.equal((await endpoint.POST(request('POST',{action:'percent',percent}))).status,400,`percent ${percent}`);
    assert.equal(Number((await database.getSettings('store-tax')).tax_percent),0);

    response=await endpoint.POST(request('POST',{action:'percent',percent:'3.5'}));
    assert.equal(response.status,200);assert.equal((await response.json()).percent,3.5);
    let settings=await database.getSettings('store-tax');
    close(Number(settings.tax_percent),3.5);assert.equal(settings.tax_history,null,'vale para todo el historial');
    assert.ok(settings.tax_zero_confirmed_at);assert.equal(settings.tax_notice_snoozed_until,null);
    const view=(await (await endpoint.GET(request('GET'))).json()).taxes;
    assert.equal(view.status,'loaded');assert.equal(view.percent,3.5);
    close(calculateOrderCosts({provider:'tiendanube',total:1000,source_created_at:'2026-10-15T12:00:00Z'},costSettings(settings),[]).taxes,35);

    // Con un % ya cargado (otra pestaña o la carga guiada) no se pisa.
    response=await endpoint.POST(request('POST',{action:'percent',percent:5}));
    assert.equal(response.status,409);assert.equal((await response.json()).error,'taxes_not_zero');
    settings=await database.getSettings('store-tax');close(Number(settings.tax_percent),3.5);
  } finally {setDatabase(null);await pg.close();}
});
