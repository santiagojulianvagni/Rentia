import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';

// Modo evento en vivo (lib/sales-event-live.ts): cada número de la pantalla con su regla, con cuentas a mano.
registerHooks({resolve(specifier,context,next){
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
}});
const live=await import('../lib/sales-event-live.ts');

const close=(actual,expected,message='')=>assert.ok(Math.abs(actual-expected)<1e-6,`${message} ${actual} ≠ ${expected}`);
// Hora de Argentina → milisegundos (UTC−3).
const ar=(day,hour,minute=0)=>Date.parse(`${day}T00:00:00Z`)+(hour+3)*3_600_000+minute*60_000;
// Hot Sale 2027: lunes 10 a miércoles 12 de mayo. Días normales: 4 semanas, del 5 de abril al 2 de mayo.
const START='2027-05-10',END='2027-05-12';
const normalDays=live.daysBetween('2027-04-05','2027-05-02');
// Cada día normal vende $ 2.000 a las 10 h y $ 4.000 a las 20 h.
const normalSlots=normalDays.flatMap(day=>[{day,hour:10,revenue:2000,orders:1},{day,hour:20,revenue:4000,orders:2}]);

test('the event clock follows Argentina time: before, during (with hour fractions) and after',()=>{
  assert.equal(normalDays.length,28);
  const before=live.eventClock(START,END,ar('2027-05-03',12));
  assert.deepEqual({status:before.status,startsInDays:before.startsInDays,days:before.days,totalHours:before.totalHours},{status:'upcoming',startsInDays:7,days:3,totalHours:72});
  // Las 0 h del lunes en Argentina son las 3 h UTC: a las 2:59 UTC todavía no empezó.
  assert.equal(live.eventClock(START,END,Date.parse('2027-05-10T02:59:00Z')).status,'upcoming');
  const during=live.eventClock(START,END,ar('2027-05-11',15,30));
  assert.equal(during.status,'live');close(during.elapsedHours,39.5);close(during.hoursLeft,32.5);
  assert.deepEqual({dayIndex:during.dayIndex,today:during.today,hour:during.hour},{dayIndex:2,today:'2027-05-11',hour:15});
  const after=live.eventClock(START,END,ar('2027-05-13',0));
  assert.deepEqual({status:after.status,dayIndex:after.dayIndex,elapsed:after.elapsedHours},{status:'finished',dayIndex:3,elapsed:72});
});

test('a normal day averages each hour over the same weekday, counting days without sales',()=>{
  const curve=live.normalCurve([...normalSlots,{day:'2027-04-12',hour:20,revenue:8000,orders:4},{day:'2027-03-01',hour:20,revenue:999999,orders:9}],normalDays);
  assert.deepEqual(curve.counts,[4,4,4,4,4,4,4]);
  // Lunes a las 20 h: (4 × 4.000 + 8.000) ÷ 4 lunes. El 1 de marzo no es un día normal de este evento.
  close(curve.revenue[1][20],6000);close(curve.orders[1][20],3);
  close(curve.revenue[2][20],4000);close(curve.revenue[1][9],0);
  // Un lunes sin ventas a las 10 h baja el promedio: 3 × 2.000 ÷ 4.
  const missing=live.normalCurve(normalSlots.filter(slot=>!(slot.day==='2027-04-05'&&slot.hour===10)),normalDays);
  close(missing.revenue[1][10],1500);
});

test('normal sales between two moments of the event count partial hours',()=>{
  const curve=live.normalCurve(normalSlots,normalDays);
  close(live.normalBetween(curve,START,0,72),3*6000);
  close(live.normalBetween(curve,START,0,10.5),1000,'media hora de las 10 h');
  close(live.normalBetween(curve,START,20.25,44),3000+2000);
});

test('goal, planned share and projection follow the normal hourly curve',()=>{
  const curve=live.normalCurve(normalSlots,normalDays);
  // Lunes 15 h: en un día normal ya pasó $ 2.000 de $ 18.000 de los 3 días → lo planeado es 1/9 de la meta.
  const forecast=live.liveForecast({start:START,end:END,now:ar(START,15),sold:12000,hourlySold:10000,curve,goal:900000});
  close(forecast.normalElapsed,2000);close(forecast.normalTotal,18000);close(forecast.expectedShare,1/9);
  close(forecast.lift,5,'vende 5 veces lo normal');
  // Proyección: 12.000 + 5 × (18.000 − 2.000) = 92.000.
  close(forecast.projection,92000);
  close(forecast.goal.expected,100000);close(forecast.goal.ahead,-88000);close(forecast.goal.share,12000/900000);
  assert.equal(forecast.goal.reaches,false);close(forecast.goal.missing,888000);
  // Antes de 2 horas no se proyecta; al terminar, la proyección es lo vendido.
  assert.equal(live.liveForecast({start:START,end:END,now:ar(START,1,59),sold:100,hourlySold:100,curve,goal:null}).projection,null);
  assert.equal(live.liveForecast({start:START,end:END,now:ar('2027-05-14',9),sold:777,hourlySold:700,curve,goal:500}).projection,777);
  assert.equal(live.liveForecast({start:START,end:END,now:ar(START,15),sold:1,hourlySold:1,curve,goal:0}).goal,null,'una meta en 0 no es meta');
});

test('without normal history the goal is spread evenly and the projection keeps the same pace',()=>{
  const empty=live.normalCurve([],normalDays);
  const forecast=live.liveForecast({start:START,end:END,now:ar('2027-05-11',0),sold:300000,hourlySold:300000,curve:empty,goal:1200000});
  assert.equal(forecast.withHistory,false);assert.equal(forecast.lift,null);
  close(forecast.expectedShare,24/72);close(forecast.goal.expected,400000);
  close(forecast.projection,300000/24*72);assert.equal(forecast.goal.reaches,false);
});

test('hours of a day and the last complete hour compare against the same weekday',()=>{
  const curve=live.normalCurve(normalSlots,normalDays);
  const slots=[{day:START,hour:10,revenue:9000,orders:3},{day:START,hour:14,revenue:5000,orders:1},{day:'2027-05-11',hour:10,revenue:1,orders:1}];
  const hours=live.dayHours(slots,START,curve);
  assert.equal(hours.length,24);
  assert.deepEqual(hours[10],{hour:10,revenue:9000,orders:3,normal:2000,normalOrders:1});
  // A las 15:20, la última hora completa es de 14 a 15 h: un día normal no vende a esa hora.
  const last=live.lastHour(slots,curve,ar(START,15,20));
  assert.deepEqual({hour:last.hour,revenue:last.revenue,times:last.times},{hour:14,revenue:5000,times:null});
  const ten=live.lastHour(slots,curve,ar(START,11,5));
  close(ten.times,4.5);
  // A las 0:10 la última hora es la de 23 h del día anterior.
  assert.equal(live.lastHour(slots,curve,ar('2027-05-11',0,10)).day,START);
});

test('today vs a normal day counts only the minutes already gone of the current hour',()=>{
  // Normal: $ 600 por hora. A las 21:05 van $ 6.000 de 0 a 20 h y $ 100 en la hora de las 21.
  const hours=Array.from({length:24},(_,hour)=>({revenue:hour<21?6000/21:hour===21?100:0,normal:600}));
  const at=live.daySoFar(hours,21,5);
  close(at.sales,6100);close(at.normal,21*600+600*5/60);close(at.times,6100/12650);
  // Antes contaba la hora de las 21 entera: 13.200 de normal.
  assert.ok(at.normal<22*600);
  close(live.daySoFar(hours,21,0).normal,21*600);
  close(live.daySoFar(hours,0,30).normal,300);
  // Un día que ya terminó: el día entero.
  close(live.daySoFar(hours,null).normal,24*600);close(live.daySoFar(hours,null).sales,6100);
  assert.equal(live.daySoFar(hours.map(row=>({...row,normal:0})),12,0).times,null);
  // El reloj del evento da el minuto argentino.
  assert.equal(live.eventClock(START,START,ar(START,21,5)).minute,5);
});

test('ad pacing compares spent share with elapsed time; ads pay off above 1 ÷ margin',()=>{
  const fast=live.adPace({spent:400000,budget:650000,elapsedHours:36,totalHours:72});
  close(fast.spentShare,400000/650000);close(fast.timeShare,0.5);assert.equal(fast.tone,'fast');close(fast.projected,800000);close(fast.left,250000);
  assert.equal(live.adPace({spent:325000,budget:650000,elapsedHours:36,totalHours:72}).tone,'ok');
  assert.equal(live.adPace({spent:200000,budget:650000,elapsedHours:36,totalHours:72}).tone,'slow');
  const none=live.adPace({spent:100,budget:null,elapsedHours:2,totalHours:72});
  assert.deepEqual({tone:none.tone,share:none.spentShare,left:none.left,projected:none.projected},{tone:'none',share:null,left:null,projected:null});
  // Margen antes de publicidad 40 % → necesitás 2,5x. 3x es más de 2,5 × 1,15: rinde.
  const good=live.adReturn({revenue:3000000,profitBeforeAds:1200000,adSpend:1000000});
  close(good.margin,0.4);close(good.breakEven,2.5);close(good.roas,3);assert.equal(good.tone,'good');
  assert.equal(live.adReturn({revenue:2600000,profitBeforeAds:1040000,adSpend:1000000}).tone,'tight');
  assert.equal(live.adReturn({revenue:2000000,profitBeforeAds:800000,adSpend:1000000}).tone,'bad');
  assert.equal(live.adReturn({revenue:1000,profitBeforeAds:-50,adSpend:10}).tone,'none','sin margen no hay punto de equilibrio');
  assert.equal(live.adReturn({revenue:1000,profitBeforeAds:500,adSpend:0}).roas,null);
});

test('stock risks use the event pace and only flag what runs out before the end',()=>{
  const now=ar(START,12);
  const clock=live.eventClock(START,END,now);
  const risks=live.stockRisks([
    {name:'Deos 50 ml',sku:'D50',stock:5,unitsSold:10},
    {name:'Crema',sku:'C1',stock:100,unitsSold:10},
    {name:'Jabón',sku:null,stock:0,unitsSold:3},
    {name:'Sin control',sku:null,stock:null,unitsSold:8},
    {name:'Quieto',sku:null,stock:4,unitsSold:0},
  ],clock,now);
  // 10 unidades en 12 horas = 20 por día: 5 unidades duran 6 horas (quedan 60). 100 duran 120 horas: alcanzan.
  assert.deepEqual(risks.map(risk=>[risk.name,risk.out]),[['Jabón',true],['Deos 50 ml',false]]);
  close(risks[1].rate,20);close(risks[1].hoursToOut,6);assert.equal(risks[1].at,ar(START,18));
  assert.equal(live.whenLabel(risks[1].at,now),'hoy cerca de las 18 h');
  assert.equal(live.whenLabel(ar('2027-05-11',3),now),'mañana cerca de las 3 h');
  assert.equal(live.whenLabel(ar('2027-05-12',10),now),'el miércoles cerca de las 10 h');
  // En la primera hora no se calcula; un evento terminado tampoco avisa.
  assert.deepEqual(live.stockRisks([{name:'x',sku:null,stock:1,unitsSold:5}],live.eventClock(START,END,ar(START,0,40)),now),[]);
  assert.deepEqual(live.stockRisks([{name:'x',sku:null,stock:1,unitsSold:5}],live.eventClock(START,END,ar('2027-05-20',0)),now),[]);
});

test('freshness reads as minutes, hours or days since the last sync',()=>{
  const now=Date.parse('2027-05-10T18:00:00Z');
  assert.equal(live.freshnessLabel('2027-05-10T17:59:40Z',now),'Actualizado recién');
  assert.equal(live.freshnessLabel('2027-05-10T17:53:00Z',now),'Actualizado hace 7 min');
  assert.equal(live.freshnessLabel('2027-05-10T15:00:00Z',now),'Actualizado hace 3 h');
  assert.equal(live.freshnessLabel('2027-05-06T18:00:00Z',now),'Actualizado hace 4 días');
  assert.equal(live.freshnessLabel(null,now),null);assert.equal(live.freshnessLabel('cualquier cosa',now),null);
});

test('the Dashboard entry shows the live event, or one starting within 7 days',()=>{
  const events=[{id:1,name:'Hot Sale 2027',start:START,end:END},{id:2,name:'Navidad',start:'2027-12-20',end:'2027-12-24'},{id:3,name:'Viejo',start:'2026-05-11',end:'2026-05-13'}];
  assert.equal(live.eventForBanner(events,ar(START,9)).event.id,1);
  assert.equal(live.eventForBanner(events,ar('2027-05-03',23)).event.id,1,'faltan 7 días');
  assert.equal(live.eventForBanner(events,ar('2027-05-02',23)),null,'faltan 8 días');
  assert.equal(live.eventForBanner(events,ar('2027-05-13',0)),null,'ya terminó');
  assert.equal(live.eventForBanner([],ar(START,9)),null);
});

test('Argentine calendar presets match past editions and roll to next year',()=>{
  const at=(key,today)=>live.presetDates(key,today);
  // Hot Sale: segundo lunes de mayo (2024: 13-15, 2025: 12-14, 2026: 11-13).
  assert.deepEqual(at('hotsale','2024-01-10'),{name:'Hot Sale 2024',start:'2024-05-13',end:'2024-05-15'});
  assert.deepEqual(at('hotsale','2025-01-10'),{name:'Hot Sale 2025',start:'2025-05-12',end:'2025-05-14'});
  assert.deepEqual(at('hotsale','2026-05-13'),{name:'Hot Sale 2026',start:'2026-05-11',end:'2026-05-13'});
  assert.deepEqual(at('hotsale','2026-05-14'),{name:'Hot Sale 2027',start:'2027-05-10',end:'2027-05-12'});
  // CyberMonday: primer lunes desde el 30 de octubre (2023: 30/10, 2024: 4/11, 2025: 3/11).
  assert.equal(at('cybermonday','2023-06-01').start,'2023-10-30');
  assert.equal(at('cybermonday','2024-06-01').start,'2024-11-04');
  assert.deepEqual(at('cybermonday','2025-06-01'),{name:'CyberMonday 2025',start:'2025-11-03',end:'2025-11-05'});
  // Black Friday: viernes después del cuarto jueves de noviembre, hasta el domingo.
  assert.deepEqual(at('blackfriday','2026-06-01'),{name:'Black Friday 2026',start:'2026-11-27',end:'2026-11-29'});
  assert.deepEqual(at('blackfriday','2026-12-21'),{name:'Black Friday 2027',start:'2027-11-26',end:'2027-11-28'});
});

test('the previous edition is the latest earlier event with the same name without the year',()=>{
  assert.equal(live.editionKey('Hot Sale 2027'),'hotsale');
  assert.equal(live.editionKey('Cyber Monday 2025'),live.editionKey('CyberMonday 2026'));
  assert.equal(live.editionKey('Día de la Madre'),'diadelamadre');
  const events=[
    {id:5,name:'Hot Sale 2027',start:START,end:END},
    {id:4,name:'hot sale 2026',start:'2026-05-11',end:'2026-05-13'},
    {id:3,name:'Hot Sale 2025',start:'2025-05-12',end:'2025-05-14'},
    {id:2,name:'Black Friday 2026',start:'2026-11-27',end:'2026-11-29'},
  ];
  assert.equal(live.previousEdition(events,events[0]).id,4);
  assert.equal(live.previousEdition(events,events[1]).id,3);
  assert.equal(live.previousEdition(events,events[2]),null);
  assert.equal(live.previousEdition(events,events[3]),null);
  assert.equal(live.previousEdition([{id:1,name:'2026',start:'2026-01-01',end:'2026-01-01'},{id:2,name:'2027',start:'2027-01-01',end:'2027-01-01'}],{id:2,name:'2027',start:'2027-01-01',end:'2027-01-01'}),null,'un nombre que es solo un año no arma ediciones');
});

test('editions compare totals, or the per-day average when they lasted different days',()=>{
  const money=value=>`$${Math.round(value)}`;
  const metrics=(revenue,orders,profitBeforeAds,ads,fixed=0)=>({revenue,orders,profitBeforeAds,totalAdSpend:ads,profit:profitBeforeAds-ads-fixed,fixedCosts:fixed});
  // Mismo largo: ganancia antes de fijos 1.400.000 − 400.000 = 1.000.000 contra 800.000 − 300.000 = 500.000.
  const better=live.compareEditions({current:metrics(4000000,50,1400000,400000,90000),previous:metrics(2500000,40,800000,300000,60000),currentDays:3,previousDays:3,previousName:'Hot Sale 2026',money});
  assert.equal(better.scaled,false);close(better.extra,500000);
  assert.equal(better.verdict.tone,'good');assert.equal(better.verdict.title,'Ganaste $500000 más que en Hot Sale 2026');
  const row=key=>better.rows.find(item=>item.key===key);
  close(row('revenue').change,60);close(row('orders').change,25);close(row('ticket').event,80000);close(row('ticket').normal,62500);
  close(row('margin').change,35-32);assert.equal(row('ads').inverse,true);
  // La edición anterior duró 4 días: se lleva a 3 (×0,75).
  const scaled=live.compareEditions({current:metrics(3000000,30,900000,300000),previous:metrics(4000000,40,1200000,400000),currentDays:3,previousDays:4,previousName:'Black Friday 2026',money});
  assert.equal(scaled.scaled,true);close(scaled.rows[0].normal,3000000);close(scaled.extra,0);
  assert.equal(scaled.verdict.tone,'bad');
  const warn=live.compareEditions({current:metrics(3000000,30,700000,400000),previous:metrics(2000000,20,800000,200000),currentDays:3,previousDays:3,previousName:'X',money});
  assert.equal(warn.verdict.tone,'warn');assert.match(warn.verdict.title,/Vendiste más que en X, pero ganaste \$300000 menos/);
  assert.equal(live.compareEditions({current:metrics(1,1,1,0),previous:metrics(0,0,0,0),currentDays:1,previousDays:1,previousName:'X',money}).verdict.tone,'neutral');
});
