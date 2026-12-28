import test from 'node:test';
import assert from 'node:assert/strict';

// Termómetro del monotributo (lib/monotributo.ts): categorías, recategorizaciones, ritmo, proyección y avisos.
const mono=await import('../lib/monotributo.ts');
const close=(actual,expected,message='')=>assert.ok(Math.abs(actual-expected)<1e-6,`${message} ${actual} ≠ ${expected}`);

// Ventas de 2026 parecidas a las del boceto: enero a noviembre cerrados y diciembre hasta el 20.
const SALES_2026=[1_150_000,1_300_000,1_850_000,2_400_000,3_500_000,2_900_000,2_700_000,2_850_000,3_050_000,3_300_000,3_600_000];
const months2026=()=>{const months={'2025-12':9_999_999,'2026-12':2_450_000};SALES_2026.forEach((value,index)=>{months[`2026-${String(index+1).padStart(2,'0')}`]=value;});return months;};

test('the category table is dated, complete and ordered; amounts go to the first category that covers them',()=>{
  const {categories,validFrom}=mono.MONOTRIBUTO_TABLE;
  assert.match(validFrom,/^\d{4}-\d{2}-\d{2}$/);
  assert.deepEqual(categories.map(row=>row.key),[...mono.MONOTRIBUTO_CATEGORIES]);
  for(let index=1;index<categories.length;index++){
    assert.ok(categories[index].cap>categories[index-1].cap,'los topes suben');
    assert.ok(categories[index].fee.bienes>=categories[index-1].fee.bienes,'la cuota de bienes sube');
  }
  assert.equal(mono.categoryFor(0),'A');
  assert.equal(mono.categoryFor(12_009_410.45),'A','el tope es «hasta», inclusive');
  assert.equal(mono.categoryFor(12_009_410.46),'B');
  assert.equal(mono.categoryFor(45_151_659.41),'F');
  assert.equal(mono.categoryFor(126_610_838.75),'K');
  assert.equal(mono.categoryFor(126_610_838.76),null,'más que la K: fuera del monotributo');
});

test('ARCA category text is read with its activity; anything else is ignored',()=>{
  assert.deepEqual(mono.parseArcaCategory('F VENTA DE COSAS MUEBLES'),{category:'F',activity:'bienes'});
  assert.deepEqual(mono.parseArcaCategory('Categoría H - Locaciones de servicios'),{category:'H',activity:'servicios'});
  assert.deepEqual(mono.parseArcaCategory(' k '),{category:'K',activity:null});
  assert.deepEqual(mono.parseArcaCategory('AB'),{category:null,activity:null});
  assert.deepEqual(mono.parseArcaCategory(null),{category:null,activity:null});
});

test('recategorizations: until February 5 (January to December) and August 5 (July to June)',()=>{
  assert.deepEqual(mono.recategorizations('2026-12-20'),[
    {month:'2027-02',deadline:'2027-02-05',firstCounted:'2026-01',lastCounted:'2026-12'},
    {month:'2027-08',deadline:'2027-08-05',firstCounted:'2026-07',lastCounted:'2027-06'},
  ]);
  assert.equal(mono.recategorizations('2027-02-05')[0].month,'2027-02','el último día del trámite todavía cuenta');
  assert.deepEqual(mono.recategorizations('2027-02-06').map(item=>item.month),['2027-08','2028-02']);
  assert.deepEqual(mono.recategorizations('2026-08-05')[0],{month:'2026-08',deadline:'2026-08-05',firstCounted:'2025-07',lastCounted:'2026-06'});
  assert.equal(mono.addMonths('2026-12',1),'2027-01');assert.equal(mono.addMonths('2027-01',-13),'2025-12');
  assert.equal(mono.daysInMonth('2028-02'),29);assert.equal(mono.monthShort('2027-03'),'mar 27');
  // Qué meses hay que leer: del 1 al 5 de febrero o agosto, 13 meses atrás.
  assert.equal(mono.monotributoDataStart('2026-12-20'),'2026-01');
  assert.equal(mono.monotributoDataStart('2027-01-10'),'2026-01');
  assert.equal(mono.monotributoDataStart('2027-02-03'),'2026-01');
  assert.equal(mono.monotributoDataStart('2027-02-06'),'2026-03');
  assert.equal(mono.monotributoDataStart('2027-08-03'),'2026-07');
  assert.equal(mono.monotributoDataStart('2027-08-06'),'2026-09');
});

// El mes en curso (2,45 M en 20 días) llevado a 31 días.
const DEC=2_450_000/20*31;
test('default pace: last 3 months, with the current one scaled from day 10 and only months with data',()=>{
  close(mono.defaultPace(months2026(),'2026-12-20'),(DEC+3_600_000+3_300_000)/3);
  close(mono.defaultPace(months2026(),'2026-12-05'),(3_050_000+3_300_000+3_600_000)/3,'los primeros días no dicen nada: tres meses cerrados');
  close(mono.defaultPace(months2026(),'2026-12-20','2026-11'),(DEC+3_600_000)/2,'tienda que empezó en noviembre');
  close(mono.defaultPace(months2026(),'2026-12-20','2026-12'),DEC,'sin meses cerrados');
  close(mono.defaultPace(months2026(),'2026-12-05','2026-12'),2_450_000/5*31);
  close(mono.defaultPace({},'2026-12-20'),0);
});

test('season: each coming month is last year\'s month adjusted by the recent growth, only with enough history',()=>{
  const months={};for(let back=0;back<=14;back++)months[mono.addMonths('2026-12',-back)]=1_000_000;
  months['2025-12']=2_000_000;months['2026-05']=3_000_000;           // diciembre y mayo son meses fuertes
  months['2026-10']=1_500_000;months['2026-11']=1_500_000;months['2026-12']=3_000_000/31*20; // viene 50 % arriba
  const plan=mono.seasonPlan(months,'2026-12-20','2025-08','2027-06');
  close(plan.growth,1.5);close(plan.byMonth['2027-01'],1_500_000);close(plan.byMonth['2027-05'],4_500_000);close(plan.byMonth['2026-12'],3_000_000);
  assert.equal(mono.seasonPlan(months,'2026-12-20','2025-11','2027-06'),null,'noviembre de 2025 puede estar incompleto: queda un solo mes para comparar');
  assert.equal(mono.seasonPlan(months,'2026-12-20',null,'2027-06'),null);
  assert.equal(mono.seasonPlan({...months,'2026-03':0},'2026-12-20','2025-08','2027-06'),null,'un mes sin ventas el año pasado');
  assert.equal(mono.seasonPlan({...months,'2026-10':9e6,'2026-11':9e6},'2026-12-20','2025-08','2027-06'),null,'creció más de 5 veces: la temporada vieja ya no sirve');
  const input={today:'2026-12-20',months,category:'F',firstMonth:'2025-08'},model=mono.monotributoModel(input);
  assert.equal(model.seasonal,true);close(model.path[1].value-model.path[0].value,1_500_000-1_000_000);close(model.path[0].value,model.actual12+3_000_000*11/31);
  assert.equal(mono.monotributoModel({...input,flat:true}).seasonal,false);assert.equal(mono.monotributoModel({...input,pace:1}).seasonal,false);
});

test('the thermometer: 12 months sold, projection and both recategorizations with the fee difference',()=>{
  const model=mono.monotributoModel({today:'2026-12-20',months:months2026(),category:'F'});
  const pace=(DEC+3_300_000+3_600_000)/3,sold=28_600_000+2_450_000;
  assert.equal(model.windowStart,'2026-01');
  close(model.actual12,sold,'enero a hoy; diciembre de 2025 queda afuera');
  close(model.cap,45_151_659.41);close(model.left,45_151_659.41-sold);close(model.usedShare,sold/45_151_659.41);
  close(model.fee,129_930.65);close(model.pace,pace);
  close(model.currentMonthProjection,2_450_000+pace*11/31,'lo que va del mes + ritmo × días que faltan');
  assert.deepEqual(model.path.map(point=>point.month),['2026-12','2027-01','2027-02','2027-03','2027-04','2027-05','2027-06']);
  close(model.path[0].value,sold+pace*11/31);
  close(model.path[1].value,model.path[0].value+pace-1_150_000,'enero 27 entra y enero 26 sale');
  const [feb,aug]=model.recats;
  assert.equal(feb.closed,false);close(feb.value,sold+pace*11/31);
  assert.equal(feb.category,'E');assert.equal(feb.change,'down');close(feb.feeDiff,108_267.51-129_930.65);
  close(aug.value,15_500_000+2_450_000+pace*11/31+6*pace,'julio 26 a junio 27');
  assert.equal(aug.category,'F');assert.equal(aug.change,'same');close(aug.feeDiff,0);
  assert.equal(model.cross,null);assert.equal(model.alert,false);assert.equal(model.alertReason,null);
});

test('a faster pace crosses the cap after the next recategorization: no dashboard alert, category up in August',()=>{
  const model=mono.monotributoModel({today:'2026-12-20',months:months2026(),category:'F',pace:6_000_000});
  close(model.path[0].value,31_050_000+6_000_000*11/31);
  assert.equal(model.cross.month,'2027-03');
  close(model.cross.value,31_050_000+6_000_000*11/31+3*6_000_000-1_150_000-1_300_000-1_850_000);
  assert.equal(model.recats[0].category,'E','febrero mira 2026 completo: 33,2 M');
  assert.equal(model.recats[1].category,'H');assert.equal(model.recats[1].change,'up');close(model.recats[1].feeDiff,317_895.01-129_930.65);
  assert.equal(model.alert,false,'cruza en marzo, después de diciembre (cierre de la recategorización de febrero)');
  assert.equal(model.exit,null);
  // Un ritmo absurdo saca a la tienda del monotributo.
  const out=mono.monotributoModel({today:'2026-12-20',months:months2026(),category:'F',pace:40_000_000});
  assert.equal(out.recats[1].change,'out');assert.equal(out.recats[1].category,null);assert.equal(out.recats[1].fee,null);assert.ok(out.exit);
  // Un ritmo negativo no existe.
  close(mono.monotributoModel({today:'2026-12-20',months:months2026(),category:'F',pace:-5}).pace,0);
});

test('dashboard alert: within 15 % of the cap, or crossing before the next recategorization closes',()=>{
  // Categoría E: 31,05 M de 36,03 M = 86 %.
  const near=mono.monotributoModel({today:'2026-12-20',months:months2026(),category:'E'});
  assert.equal(near.alert,true);assert.equal(near.alertReason,'near');
  // Mayo de 2026, categoría F: 75 % del tope, pero a $ 10 M por mes lo pasa en junio (cierre de la de agosto).
  const months={'2026-05':1_000_000};
  for(let back=1;back<=11;back++)months[mono.addMonths('2026-05',-back)]=3_000_000;
  const calm=mono.monotributoModel({today:'2026-05-15',months,category:'F',pace:9_000_000});
  close(calm.actual12,34_000_000);assert.equal(calm.alert,false);
  close(calm.path[1].value,33_000_000+1_000_000+9_000_000*16/31+9_000_000-3_000_000);
  const fast=mono.monotributoModel({today:'2026-05-15',months,category:'F',pace:10_000_000});
  assert.equal(fast.cross.month,'2026-06');assert.equal(fast.alert,true);assert.equal(fast.alertReason,'cross');
  // 10 de enero: diciembre ya cerró y la recategorización de febrero usa lo real.
  const closed=mono.monotributoModel({today:'2027-01-10',months:{...months2026(),'2026-12':4_000_000,'2027-01':500_000},category:'D'});
  assert.equal(closed.recats[0].closed,true);close(closed.recats[0].value,28_600_000+4_000_000);
  assert.equal(closed.recats[0].category,'E');assert.equal(closed.alertReason,'cross');
  assert.equal(mono.monotributoAlertKind(near),'near');assert.equal(mono.monotributoAlertKind(fast),'cross');assert.equal(mono.monotributoAlertKind(calm),null);
});

test('during the filing days the closed recategorization decides the alert, even if the rolling 12 months are lower',()=>{
  // 3 de febrero de 2027, categoría D: enero de 2026 fue grande. Enero a diciembre = 32 M (> 30,63 M) → pasa a la E,
  // aunque los 12 meses móviles (sin enero de 2026) den 28 M + lo poco de enero de 2027.
  const months={'2026-01':4_000_000,'2027-01':300_000,'2027-02':50_000};
  for(let m=2;m<=12;m++)months[`2026-${String(m).padStart(2,'0')}`]=28_000_000/11;
  const model=mono.monotributoModel({today:'2027-02-03',months,category:'D',pace:200_000});
  assert.equal(model.dataStart,'2026-01');
  close(model.recats[0].value,32_000_000);assert.equal(model.recats[0].closed,true);assert.equal(model.recats[0].category,'E');
  assert.ok(model.actual12<model.cap*0.85,'los 12 meses móviles solos no avisarían');
  assert.equal(model.alert,true);assert.equal(model.cross,null);
  assert.equal(mono.monotributoAlertKind(model),'recat');
  // Pasado el tope hoy: manda «Pasaste el tope».
  const over=mono.monotributoModel({today:'2027-02-03',months:{...months,'2027-01':6_000_000},category:'D',pace:200_000});
  assert.equal(mono.monotributoAlertKind(over),'over');
});

test('pace slider range is round and covers twice the pace',()=>{
  assert.deepEqual(mono.paceRange((3_050_000+3_300_000+3_600_000)/3,45_151_659.41),{min:0,max:7_600_000,step:100_000});
  const small=mono.paceRange(0,12_009_410.45);assert.ok(small.max>=12_009_410.45/6);assert.equal(small.max%small.step,0);
});

test('what to do now: one answer per situation, always about the next recategorization',()=>{
  const at=(today,category,months,over={})=>mono.monotributoModel({today,months,category,firstMonth:'2025-01',...over}),kind=(...args)=>mono.monotributoAdvice(at(...args));
  const open=at('2026-12-20','F',months2026());
  close(open.recats[0].sold,31_050_000);close(open.recats[0].room,45_151_659.41-31_050_000);
  assert.equal(mono.monotributoAdvice(open),'room');
  assert.equal(kind('2026-12-20','D',months2026()),'over','ya vendió 31,05 M y el tope de la D es 30,63 M');
  assert.equal(kind('2026-12-20','E',months2026(),{pace:20_000_000}),'tight');
  assert.equal(kind('2026-12-20','K',{...months2026(),'2026-11':120_000_000}),'exit','pasó el tope de la K: queda afuera ese día');
  const closed={...months2026(),'2026-12':4_000_000,'2027-01':500_000}; // 32,6 M en 2026
  assert.equal(kind('2027-01-10','D',closed),'up');assert.equal(kind('2027-01-10','E',closed),'same');assert.equal(kind('2027-01-10','G',closed),'down');
  assert.equal(mono.monotributoAlertKind(at('2027-01-10','G',closed)),'lower');
  assert.equal(mono.monotributoAlertKind(at('2027-01-10','G',closed,{firstMonth:'2026-06'})),null,'faltan meses: no se dice que puede bajar');
  assert.equal(at('2027-01-10','G',closed,{firstMonth:'2026-06'}).recats[0].partial,true);
});

test('the chip uses the same limits as the Dashboard alert',()=>{
  const status=(category,pace)=>mono.monotributoStatus(mono.monotributoModel({today:'2026-12-20',months:months2026(),category,pace}));
  assert.equal(status('E',0),'near','86 % del tope no es «Vas tranquilo»');assert.equal(status('D',0),'over');assert.equal(status('H',0),'calm');assert.equal(status('F',6_000_000),'cross');
  assert.equal(mono.lastDay('2027-02'),'2027-02-28');assert.equal(mono.daysBetween('2026-12-28','2027-02-05'),39);
});

test('settings: what the store saved wins; otherwise ARCA, the tax setup and the signup answer',()=>{
  const hints={arcaCondition:'monotributo',arcaCategory:'G VENTA DE COSAS MUEBLES',taxRegime:'ri',profileCondition:'responsable_inscripto'};
  assert.deepEqual(mono.resolveMonotributoSettings({enabled:true,category:'C',activity:'servicios'},hints),{enabled:true,category:'C',activity:'servicios',source:'saved'});
  assert.deepEqual(mono.resolveMonotributoSettings({enabled:false,category:'Z',activity:null},hints),{enabled:false,category:null,activity:'bienes',source:'saved'});
  assert.deepEqual(mono.resolveMonotributoSettings(null,hints),{enabled:true,category:'G',activity:'bienes',source:'arca'});
  assert.deepEqual(mono.resolveMonotributoSettings(null,{...hints,arcaCondition:'responsable_inscripto'}),{enabled:false,category:null,activity:'bienes',source:'arca'});
  assert.deepEqual(mono.resolveMonotributoSettings(null,{taxRegime:'mono',profileCondition:'responsable_inscripto'}),{enabled:true,category:null,activity:'bienes',source:'impuestos'});
  assert.deepEqual(mono.resolveMonotributoSettings(null,{profileCondition:'monotributo'}),{enabled:true,category:null,activity:'bienes',source:'registro'});
  assert.deepEqual(mono.resolveMonotributoSettings(null,{profileCondition:'no_se'}),{enabled:null,category:null,activity:'bienes',source:null});
});
