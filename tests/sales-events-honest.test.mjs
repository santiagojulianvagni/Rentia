import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
registerHooks({resolve(specifier,context,next){try{return next(specifier,context);}catch(error){if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);throw error;}}});
const {compareEvent,eventRange,eventWindows,missingCosts,missingCostsText}=await import('../lib/sales-events.ts');
const live=await import('../lib/sales-event-live.ts');
const {weekStoryLead}=await import('../lib/week-compare.ts');
const money=value=>`$${Math.round(value)}`;
const metrics=(revenue,orders,before,ads)=>({revenue,orders,profitBeforeAds:before,totalAdSpend:ads,profit:before-ads,fixedCosts:0});
const base=metrics(2800000,56,1680000,280000); // $100.000 por día, $50.000 de ganancia

test('an ongoing event compares only its complete days against the same number of normal days',()=>{
  const at=today=>eventWindows('2027-05-10','2027-05-12',today).compared;
  assert.equal(at('2027-05-09'),null);
  assert.equal(at('2027-05-10'),null,'el primer día todavía no hay un día completo');
  assert.deepEqual(at('2027-05-12'),{start:'2027-05-10',end:'2027-05-11',days:2});
  assert.deepEqual(at('2027-05-13'),{start:'2027-05-10',end:'2027-05-12',days:3});
  // Vende el doble de lo normal en el primer día: es un buen evento, no «vendiste menos».
  assert.equal(compareEvent({event:metrics(200000,4,110000,20000),baseline:base,eventDays:1,money}).verdict.tone,'good');
});

test('profit decides the verdict, not sales',()=>{
  const verdict=event=>compareEvent({event,baseline:base,eventDays:3,money}).verdict;
  assert.deepEqual([verdict(metrics(290000,6,200000,5000)).tone,verdict(metrics(290000,6,200000,5000)).title],['good','Vendiste menos, pero ganaste $45000 más']);
  assert.equal(verdict(metrics(200000,4,110000,20000)).title,'Ganaste $60000 menos que en días normales');
  assert.equal(verdict(metrics(900000,18,300000,400000)).title,'El evento perdió $100000');
  assert.match(verdict(metrics(900000,18,300000,400000)).text,/En 3 días normales ganás \$150000\./);
});

test('with very few normal sales nothing is concluded',()=>{
  const result=compareEvent({event:metrics(371518,4,234120,163002),baseline:metrics(247496,2,157642,19310),after:metrics(1050067,11,648686,498106),eventDays:3,money});
  assert.equal(result.verdict.title,'Muy pocas ventas para comparar');
  assert.match(result.verdict.text,/dejó \$71118 de ganancia .* solo 2 órdenes/);
  assert.ok(result.rows.every(row=>row.change===null));assert.equal(result.after,null);assert.deepEqual(result.notes,[]);
  // La curva por hora tampoco inventa «50 veces lo normal».
  const days=live.daysBetween('2027-04-05','2027-05-02');
  const curve=live.reliableCurve(live.normalCurve([{day:'2027-04-05',hour:10,revenue:80000,orders:9}],days));
  assert.equal(curve.sample,9);assert.equal(live.normalBetween(curve,'2027-05-10',0,24),0);
  const enough=live.normalCurve([{day:'2027-04-05',hour:10,revenue:80000,orders:10}],days);
  assert.equal(live.reliableCurve(enough),enough);
  const editions=live.compareEditions({current:metrics(900000,18,500000,100000),previous:metrics(100000,3,60000,0),currentDays:3,previousDays:3,previousName:'X 2025',money});
  assert.equal(editions.verdict.tone,'neutral');assert.ok(editions.rows.every(row=>row.change===null));
});

test('presets offer the last and the next edition, and start from the closest one',()=>{
  const black=live.presetEditions('blackfriday','2026-12-28');
  assert.deepEqual(black.last,{name:'Black Friday 2026',start:'2026-11-27',end:'2026-11-29'});
  assert.equal(black.next.name,'Black Friday 2027');assert.equal(black.closest,black.last);
  assert.equal(live.presetEditions('blackfriday','2026-11-20').closest.name,'Black Friday 2026');
  assert.equal(live.presetEditions('blackfriday','2026-11-28').closest.name,'Black Friday 2026','en curso');
  // Día de la Madre: tercer domingo de octubre (18/10/2026). Del Padre: tercer domingo de junio (21/6/2026).
  assert.deepEqual(live.presetEditions('madre','2026-12-28').last,{name:'Día de la Madre 2026',start:'2026-10-12',end:'2026-10-18'});
  assert.deepEqual(live.presetEditions('padre','2026-12-28').last,{name:'Día del Padre 2026',start:'2026-06-15',end:'2026-06-21'});
  assert.deepEqual(live.presetEditions('navidad','2026-12-28').last,{name:'Navidad 2026',start:'2026-12-10',end:'2026-12-24'});
});

test('other events inside the normal weeks are named once',()=>{
  const baseline=eventWindows('2026-12-10','2026-12-24','2026-12-28').baseline;
  assert.deepEqual(live.eventsInBaseline(baseline,{id:1,name:'Navidad 2026'},[{id:2,name:'BlackFriday 2026',start:'2026-11-27',end:'2026-11-30'}]),['BlackFriday 2026']);
  assert.deepEqual(live.eventsInBaseline({start:'2026-07-01',end:'2026-07-28'},{id:1,name:'X'},[]),[]);
});

test('ad advice waits for hours and sales, and never says raise while overspending',()=>{
  const advice=input=>live.adAdvice({tone:'good',pace:'ok',elapsedHours:10,orders:30,adSpend:1000,...input});
  assert.equal(advice({}),'raise');assert.equal(advice({elapsedHours:1}),'wait');assert.equal(advice({orders:9}),'wait');
  assert.equal(advice({pace:'fast'}),'good-fast');assert.equal(advice({tone:'bad'}),'bad');assert.equal(advice({adSpend:0}),'none');
});

test('short dates, missing costs and a week that just started',()=>{
  assert.equal(eventRange('2026-11-27','2026-11-29'),'27 al 29 de nov de 2026');
  assert.equal(eventRange('2026-10-30','2026-11-01'),'30 de oct al 1 de nov de 2026');
  assert.equal(eventRange('2026-12-30','2027-01-02'),'30 de dic de 2026 al 2 de ene de 2027');
  assert.equal(eventRange('2026-05-01','2026-05-01'),'1 de may de 2026');
  assert.equal(missingCosts({completeOrders:3,totalOrders:5}),2);assert.equal(missingCosts(null),0);
  assert.match(missingCostsText(1),/^A 1 venta del evento le falta/);
  const lead=weekStoryLead({revenue:0,orders:0,profit:-2548,margin:0,revenueChange:null,previousProfit:null,money,ongoing:true});
  assert.equal(lead.map(part=>part.text).join(''),'Todavía no hubo ventas esta semana. Los gastos ya suman $2548.');
});
