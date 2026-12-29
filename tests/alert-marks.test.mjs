import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';

registerHooks({resolve(specifier,context,next){
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
}});
const {alertKeys,alertState,gotWorse,marksToLower,readMarkKey,withMarks}=await import('../lib/alert-marks.ts');
const {buildAlerts,defaultAlertSettings,reviewedAlerts}=await import('../lib/alerts.ts');
const {reputationNotice,reputationLabel}=await import('../lib/meli-reputation-notice.ts');
const {readMeliReputation,reputationAlert}=await import('../lib/meli-reputation.ts');

// La campanita: una alerta vista u ocultada vuelve solo si algo empeora de verdad.
const money=value=>`$ ${Math.round(value)}`;
const input=(extra={})=>({metrics:{revenue:1000,profit:48,margin:4.8,orders:33},previous:{revenue:1100,profit:60,margin:5.5,orders:30},quality:{completeOrders:33,totalOrders:33},adsConnected:true,metaProblem:null,products:[],missingCosts:0,campaigns:[],settings:defaultAlertSettings,money,...extra});
const margin=value=>input({metrics:{revenue:1000,profit:value*10,margin:value,orders:33}});
const campaign=(key,profit,active=true)=>({key,channel:'meta',name:key,active,spend:1000,revenue:0,roas:0,breakEvenRoas:3,margin:.3,profit,verdict:'pierde',dailyBudget:null});
const find=(value,id)=>buildAlerts(value).find(alert=>alert.id===id);
const mark=(reads,alert,state)=>withMarks(reads,alertKeys(alert),state);

test('a hidden margin alert stays hidden when the figure moves a little or improves',()=>{
  const reads=mark({},find(margin(4.8),'margin-low'),'dismissed');
  assert.equal(alertState(find(margin(6.7),'margin-low'),reads),'dismissed','mejoró: antes volvía a avisar porque el título traía la cifra');
  assert.equal(alertState(find(margin(4.1),'margin-low'),reads),'dismissed');
  assert.equal(alertState(find(margin(1.7),'margin-low'),reads),'new','bajó más de 3 puntos');
});

test('each campaign is remembered on its own',()=>{
  const reads=mark({},find(input({campaigns:[campaign('a',-1000)]}),'campaigns'),'dismissed');
  assert.equal(alertState(find(input({campaigns:[campaign('a',-1200)]}),'campaigns'),reads),'dismissed');
  assert.equal(alertState(find(input({campaigns:[campaign('b',-1000)]}),'campaigns'),reads),'new','es otra campaña, aunque el título diga lo mismo');
  assert.equal(alertState(find(input({campaigns:[campaign('a',-1000),campaign('b',-10)]}),'campaigns'),reads),'new');
  assert.equal(alertState(find(input({campaigns:[campaign('a',-1500)]}),'campaigns'),reads),'new','pierde un 50 % más');
});

test('counts: one more matters when there are few, not when there are many',()=>{
  assert.equal(gotWorse('costs',4,3),true);
  assert.equal(gotWorse('costs',3,4),false);
  assert.equal(gotWorse('stock',101,100),false);
  assert.equal(gotWorse('stock',121,100),true);
  assert.equal(gotWorse('sales-drop',9.9,0),false);
  assert.equal(gotWorse('sales-drop',10,0),true);
});

test('what improved or was solved lowers its mark, so a new fall is announced again',()=>{
  const loaded={products:true,costs:true,reputation:false,syncDone:true};
  let reads=mark({},find(margin(1),'margin-low'),'dismissed');
  // Mejoró de 1 % a 8 %: la marca baja y conserva que estaba oculta.
  let now=margin(8),lower=marksToLower(buildAlerts(now),reviewedAlerts(now,loaded),reads);
  assert.deepEqual(lower,[{key:'margin-low|=2',state:'dismissed'}]);
  reads=withMarks(reads,[lower[0].key],lower[0].state);
  assert.deepEqual(reads,{'margin-low|=2':'dismissed'},'queda una sola marca');
  assert.equal(alertState(find(margin(4.8),'margin-low'),reads),'new');
  // Resuelto (12 %) y con los costos completos: baja a cero.
  now=margin(12);
  assert.deepEqual(marksToLower(buildAlerts(now),reviewedAlerts(now,loaded),{'margin-low|=6':'seen'}),[{key:'margin-low|=0',state:'seen'}]);
  // Sin los costos completos no se sabe si se resolvió: no se toca.
  now=input({quality:{completeOrders:3,totalOrders:33}});
  assert.deepEqual(marksToLower(buildAlerts(now),reviewedAlerts(now,loaded),{'margin-low|=6':'seen'}),[]);
  // Un vaivén alrededor del límite no mueve nada.
  now=margin(10.1);
  assert.deepEqual(marksToLower(buildAlerts(now),reviewedAlerts(now,loaded),{'margin-low|=0.1':'seen'}),[]);
});

test('a paused campaign keeps its mark; a solved Meta problem is announced again next time',()=>{
  const now=input(),reviewed=reviewedAlerts(now,{products:true,costs:true,reputation:false,syncDone:false});
  assert.deepEqual(marksToLower([],reviewed,{'campaigns|a=1000':'dismissed','sync|=1':'seen'}),[]);
  assert.deepEqual(marksToLower([],reviewed,{'meta-account-3|=1':'seen'}),[{key:'meta-account-3|=0',state:'seen'}]);
  assert.ok(!reviewedAlerts(input({metaProblem:undefined}),{products:false,costs:false,reputation:false,syncDone:false}).includes('meta-account'),'sin datos de la cuenta no se da por resuelto');
});

test('marking everything as seen does not bring back a hidden one, and old marks are ignored',()=>{
  const alert=find(margin(4.8),'margin-low'),reads=mark({'margin-low:Margen real de 4,8%':'dismissed'},alert,'dismissed');
  assert.equal(alertState(alert,mark(reads,alert,'seen')),'dismissed');
  assert.equal(readMarkKey('margin-low:Margen real de 4,8%'),null);
  assert.equal(alertState(alert,{'margin-low:Margen real de 4,8%':'dismissed'}),'new');
});

test('dispatches due today are a new notice every day',()=>{
  const day=today=>find(input({dispatch:{overdue:0,today:2,firstTodayTime:'18:00'},today}),'meli-dispatch-today');
  const reads=mark({},day('2026-12-26'),'seen');
  assert.equal(alertState(day('2026-12-26'),reads),'seen');
  assert.equal(alertState(day('2026-12-27'),reads),'new');
});

test('the reputation is in the list, and comes back if it loses a color or a rate grows',()=>{
  const stored=(level,claims)=>readMeliReputation({seller_reputation:{level_id:level,metrics:{sales:{period:'60 days',completed:270},claims:{period:'60 days',rate:claims,value:Math.round(claims*270)},cancellations:{period:'60 days',rate:0,value:0},delayed_handling_time:{period:'60 days',rate:.02,value:5}}}});
  const at=(level,claims)=>find(input({reputation:reputationNotice(stored(level,claims),'MLA')}),'meli-reputation');
  const red=at('1_red',.111);
  assert.equal(red.kind,'danger');assert.equal(red.title,'Mercado Libre: tu reputación está en Rojo');assert.equal(red.section,'despachos');
  assert.equal(at('2_orange',.05).kind,'warning');
  assert.equal(reputationNotice(stored('5_green',0),'MLA'),null);
  assert.equal(reputationLabel(reputationAlert(stored('1_red',.111),'MLA')),'Reputación en Rojo');
  const reads=mark({},red,'dismissed');
  assert.equal(alertState(at('1_red',.112),reads),'dismissed','11,1 % → 11,2 %');
  assert.equal(alertState(at('1_red',.12),reads),'new');
  assert.equal(alertState(red,mark({},at('2_orange',.111),'dismissed')),'new','bajó de naranja a rojo');
});

test('an ad created from Rentia that loses money opens the ads list, and comes back only if it gets worse',()=>{
  const losing=(...ads)=>find(input({losingAds:ads.map(([adId,lost])=>({adId,name:`Anuncio ${adId}`,spend:9000,lost}))}),'launched-ads');
  assert.equal(losing(),undefined);
  assert.deepEqual([losing(['1',5000]).section,losing(['1',5000]).title],['publicidad:crear','Un anuncio que creaste pierde plata']);
  const reads=mark({},losing(['1',5000]),'dismissed');
  assert.equal(alertState(losing(['1',5500]),reads),'dismissed');
  assert.equal(alertState(losing(['1',9000]),reads),'new');
  assert.equal(alertState(losing(['1',5000],['2',100]),reads),'new');
});

test('invoicing: a stop, invoices to look at and the end of the month each have their own alert',()=>{
  const invoicing=(extra={})=>input({invoicing:{problem:null,review:0,credits:0,monthEnd:null,...extra}});
  for(const id of ['invoicing-problem','invoicing-review','invoicing-month-2026-12'])assert.equal(find(invoicing(),id),undefined);
  const stopped=find(invoicing({problem:{title:'Tu punto de venta no está activo en ARCA',detail:'Revisalo.'}}),'invoicing-problem');
  assert.deepEqual([stopped.kind,stopped.section,stopped.detail],['danger','facturas','Tu punto de venta no está activo en ARCA. Revisalo.']);
  // Otro motivo es otro problema: vuelve a avisar aunque el anterior esté oculto.
  const reads=mark({},stopped,'dismissed');
  assert.equal(alertState(stopped,reads),'dismissed');
  assert.equal(alertState(find(invoicing({problem:{title:'ARCA muestra un problema con tu CUIT',detail:'Revisá.'}}),'invoicing-problem'),reads),'new');
  assert.equal(find(invoicing({review:1}),'invoicing-review').title,'1 factura necesita que la mires');
  assert.match(find(invoicing({review:4,credits:2}),'invoicing-review').detail,/2 ventas anuladas/);
  const month=(daysLeft,count=27)=>find(invoicing({monthEnd:{month:'2026-12',daysLeft,count,totalCents:234910800}}),'invoicing-month-2026-12');
  assert.equal(month(2).title,'Te falta facturar 27 ventas de este mes');
  assert.match(month(2).detail,/^Quedan 2 días\./);assert.match(month(1).detail,/^Queda 1 día\./);assert.match(month(0).detail,/^Hoy es el último día\./);
  assert.deepEqual(month(2).amount,{value:2349108,label:'sin facturar'});
  assert.equal(alertState(month(1,28),mark({},month(2),'dismissed')),'dismissed','una vez oculta, no vuelve cada día');
});
