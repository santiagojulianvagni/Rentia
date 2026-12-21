import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';

// Los módulos de lib importan sin extensión ('./meli-reputation'): se resuelven a .ts.
registerHooks({resolve(specifier,context,next){
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
}});
const {reputationSnapshot,reputationGotWorse,readReputationDismissal,reputationDismissKey,reputationNoticeState,reputationLine,nextReputationDismissal}=await import('../lib/meli-reputation-dismiss.ts');
const {readMeliReputation,reputationAlert}=await import('../lib/meli-reputation.ts');

// Aviso de reputación del Dashboard: se puede cerrar con la X y vuelve solo si la reputación empeora.
const snap=(color,claims,cancellations,delayed)=>({color,rates:{claims,cancellations,delayed}});
const red=snap('red',3/27,1/27,0.115);

test('same reputation or better keeps the notice closed',()=>{
  assert.equal(reputationGotWorse(red,red),false);
  assert.equal(reputationGotWorse(red,snap('orange',3/27,1/27,0.115)),false,'climbed a color');
  assert.equal(reputationGotWorse(red,snap('red',2/27,1/27,0.1)),false,'rates went down');
  assert.equal(reputationGotWorse(snap('orange',0.05,0.02,0.1),snap('yellow',0.05,0.02,0.1)),false);
});

test('a lower color reopens it',()=>{
  assert.equal(reputationGotWorse(snap('orange',0.05,0.02,0.1),snap('red',0.05,0.02,0.1)),true);
  assert.equal(reputationGotWorse(snap('green',0,0,0),snap('light_green',0,0,0)),true);
  assert.equal(reputationGotWorse(snap('yellow',0.02,0.01,0.1),snap('orange',0.01,0.005,0.05)),true,'lower color even with better rates');
});

test('any rate higher than when it was closed reopens it',()=>{
  assert.equal(reputationGotWorse(red,snap('red',0.124,1/27,0.115)),true,'claims 11,1 % → 12,4 %');
  assert.equal(reputationGotWorse(red,snap('red',3/27,0.04,0.115)),true,'cancellations');
  assert.equal(reputationGotWorse(red,snap('red',3/27,1/27,0.12)),true,'delays');
  assert.equal(reputationGotWorse(red,snap('orange',0.124,1/27,0.115)),true,'better color but more claims');
});

test('changes that do not show at one decimal, gray and unknown rates do not reopen it',()=>{
  assert.equal(reputationGotWorse(snap('red',0.11104,0.03,0.1),snap('red',0.11111,0.03,0.1)),false,'both show 11,1 %');
  assert.equal(reputationGotWorse(snap('red',0.111,0.03,0.1),snap('red',0.112,0.03,0.1)),true,'11,1 % → 11,2 %');
  assert.equal(reputationGotWorse(snap('gray',null,null,null),snap('red',0.1,0.1,0.1)),false,'no color and no numbers at closing');
  assert.equal(reputationGotWorse(snap('red',null,0.03,0.1),snap('red',0.2,0.03,0.1)),false);
  assert.equal(reputationGotWorse(snap('red',0.2,0.03,0.1),snap('red',null,0.03,0.1)),false);
});

test('snapshot uses the real color when the seller is protected',()=>{
  const stored=readMeliReputation({seller_reputation:{level_id:'5_green',real_level:'orange',metrics:{sales:{period:'60 days',completed:50},claims:{period:'60 days',rate:0.04,value:2},cancellations:{period:'60 days',rate:0,value:0},delayed_handling_time:{period:'60 days',rate:0.1,value:5}}}});
  assert.deepEqual(reputationSnapshot(stored,'MLA'),{color:'orange',rates:{claims:0.04,cancellations:0,delayed:0.1}});
});

test('the saved dismissal is validated and keyed per store',()=>{
  const saved=JSON.stringify({...red,at:'2026-12-21T10:00:00.000Z'});
  assert.deepEqual(readReputationDismissal(saved),{...red,at:'2026-12-21T10:00:00.000Z'});
  assert.equal(readReputationDismissal(null),null);
  assert.equal(readReputationDismissal('{roto'),null);
  assert.equal(readReputationDismissal(JSON.stringify({color:'violeta',rates:{}})),null);
  assert.equal(readReputationDismissal(JSON.stringify({color:'red'})),null);
  assert.deepEqual(readReputationDismissal(JSON.stringify({color:'red',rates:{claims:'x',cancellations:0.03}})),{color:'red',rates:{claims:null,cancellations:0.03,delayed:null},at:''});
  assert.equal(reputationDismissKey('123'),'rentia-meli-rep-hidden:123');
  assert.notEqual(reputationDismissKey('123'),reputationDismissKey('456'));
});

test('notice state: open, closed with the red dot, or reopened marked as worse',()=>{
  assert.deepEqual(reputationNoticeState(null,red),{hidden:false,worse:false});
  assert.deepEqual(reputationNoticeState({...red,at:''},red),{hidden:true,worse:false});
  assert.deepEqual(reputationNoticeState({...red,at:''},snap('red',0.124,1/27,0.115)),{hidden:false,worse:true});
});

test('the one-line notice names what is over the limit, with the maximum',()=>{
  const stored=readMeliReputation({seller_reputation:{level_id:'1_red',metrics:{sales:{period:'60 days',completed:27},claims:{period:'60 days',rate:3/27,value:3},cancellations:{period:'60 days',rate:1/27,value:1},delayed_handling_time:{period:'60 days',rate:0.115,value:3}}}});
  const alert=reputationAlert(stored,'MLA');
  assert.equal(alert.next,'Con unas 23 ventas sin reclamos ni cancelaciones subís a Naranja.');
  assert.deepEqual(reputationLine(alert),{label:'Reputación en Rojo',parts:[{key:'claims',noun:'reclamos',rate:'11,1 %',max:'6 %'},{key:'cancellations',noun:'cancelaciones',rate:'3,7 %',max:'3 %'}],text:null});
  const inside=readMeliReputation({seller_reputation:{level_id:'1_red',metrics:{sales:{period:'60 days',completed:100},claims:{period:'60 days',rate:0.01,value:1},cancellations:{period:'60 days',rate:0,value:0},delayed_handling_time:{period:'60 days',rate:0.05,value:5}}}});
  const calm=reputationLine(reputationAlert(inside,'MLA'));
  assert.equal(calm.label,'Reputación en Rojo');assert.deepEqual(calm.parts,[]);
  assert.equal(calm.text,'Tus números ya están dentro del naranja: Mercado Libre actualiza el color todos los días.');
  const tight=readMeliReputation({seller_reputation:{level_id:'5_green',metrics:{sales:{period:'60 days',completed:244},claims:{period:'60 days',rate:0,value:0},delayed_handling_time:{period:'60 days',rate:0.05,value:10},cancellations:{period:'60 days',rate:1/244,value:1}}}});
  const risk=reputationLine(reputationAlert(tight,'MLA'));
  assert.equal(risk.label,'Cuidá tu reputación');assert.deepEqual(risk.parts,[]);assert.ok(risk.text);
});

test('after the reputation recovers the saved state is cleared, so a new fall shows the notice again',()=>{
  const closed={...red,at:'2026-10-01T10:00:00.000Z'};
  // Pasa a Verde: no hay aviso → se borra.
  assert.equal(nextReputationDismissal(closed,null),null);
  // Después vuelve a Rojo con 8 % de reclamos (menos que al cerrarlo): sin lo guardado, el aviso aparece.
  assert.deepEqual(reputationNoticeState(null,snap('red',0.08,0.02,0.1)),{hidden:false,worse:false});
  // Sin nada guardado no hay nada que hacer.
  assert.equal(nextReputationDismissal(null,null),undefined);
  assert.equal(nextReputationDismissal(null,red),undefined);
});

test('while closed, an improvement becomes the new reference and a later drop reopens it',()=>{
  const closed={...red,at:'2026-10-01T10:00:00.000Z'};
  assert.equal(nextReputationDismissal(closed,red),undefined,'nothing changed');
  const better=nextReputationDismissal(closed,snap('orange',0.06,0.02,0.1));
  assert.deepEqual(better,{color:'orange',rates:{claims:0.06,cancellations:0.02,delayed:0.1},at:'2026-10-01T10:00:00.000Z'});
  assert.equal(nextReputationDismissal(better,snap('orange',0.06,0.02,0.1)),undefined,'saved once, then stable');
  // Rojo de nuevo con 8 % (menos que el 11,1 % del cierre): ahora sí cuenta como que empeoró.
  assert.deepEqual(reputationNoticeState(better,snap('red',0.08,0.02,0.1)),{hidden:false,worse:true});
  // Mientras está abierto con "Empeoró" no se toca lo guardado.
  assert.equal(nextReputationDismissal(better,snap('red',0.08,0.02,0.1)),undefined);
  // Un color o porcentaje que hoy no se conoce conserva el guardado.
  assert.deepEqual(nextReputationDismissal(closed,snap('gray',0.1,null,0.1)),{color:'red',rates:{claims:0.1,cancellations:1/27,delayed:0.1},at:'2026-10-01T10:00:00.000Z'});
});
