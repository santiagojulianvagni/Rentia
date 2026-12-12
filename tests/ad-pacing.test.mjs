import test from 'node:test';
import assert from 'node:assert/strict';
const {spendPacing,overBudgetStreak,pacingNotes,shiftDay}=await import('../lib/ad-pacing.ts');

// Gasto diario de dos campañas desde el 1/11 hasta hoy (11/12).
function rows() {
  const out=[];
  for (let day='2026-11-01';day<='2026-12-11';day=shiftDay(day,1)) {
    out.push({campaign:'a',date:day,spend:day==='2026-12-11'?5000:10000});
    out.push({campaign:'b',date:day,spend:day>='2026-12-07'?13000:8000});
  }
  return out;
}

test('pace: hoy, ayer, promedio de 30 días completos y proyección del mes',()=>{
  const pace=spendPacing({rows:rows(),today:'2026-12-11',activeBudget:20000});
  assert.equal(pace.today,13000+5000);
  assert.equal(pace.yesterday,23000);
  assert.equal(pace.days,30);
  // 26 días a 18.000 y 4 días (7 al 10/12) a 23.000. pace.average sale redondeado a centavos; las cuentas usan el exacto.
  const average=(26*18000+4*23000)/30;
  assert.equal(pace.average,Math.round(average*100)/100);
  assert.equal(pace.min,18000);assert.equal(pace.max,23000);
  // Uso del presupuesto y proyección: últimos 7 días completos (4 al 10/12: 3 a 18.000 y 4 a 23.000).
  const recent=(3*18000+4*23000)/7;
  assert.equal(pace.recentDays,7);
  assert.ok(Math.abs(pace.budgetUse-recent/20000)<1e-9);
  // Del 1 al 10/12: 6 días a 18.000 y 4 a 23.000, más hoy.
  assert.equal(pace.monthToDate,6*18000+4*23000+18000);
  assert.equal(pace.projection,Math.round((6*18000+4*23000+Math.max(18000,recent)+recent*20)*100)/100);
  // Con la lista de campañas activas, el gasto de las pausadas no cuenta para el uso del presupuesto.
  const onlyA=spendPacing({rows:rows(),today:'2026-12-11',activeBudget:10000,activeIds:['a']});
  assert.equal(onlyA.budgetUse,1,'la campaña a gastó 10.000 por día contra 10.000 de presupuesto');
  assert.equal(onlyA.monthToDate,pace.monthToDate,'el gasto del mes sigue siendo el de toda la cuenta');
});

test('pace: una cuenta nueva promedia solo desde su primer día con gasto',()=>{
  const pace=spendPacing({rows:[{campaign:'a',date:'2026-12-09',spend:1000},{campaign:'a',date:'2026-12-10',spend:3000}],today:'2026-12-11',activeBudget:0});
  assert.equal(pace.days,2);assert.equal(pace.average,2000);assert.equal(pace.budgetUse,null);assert.equal(pace.today,0);
});

test('pace: sin datos no inventa números',()=>{
  const pace=spendPacing({rows:[],today:'2026-12-11',activeBudget:5000});
  assert.equal(pace.days,0);assert.equal(pace.average,0);assert.equal(pace.projection,null);assert.equal(pace.vsAverage,null);
});

test('racha: días seguidos por encima del presupuesto, terminando ayer',()=>{
  assert.equal(overBudgetStreak(rows(),'b',10000,'2026-12-11'),4);
  assert.equal(overBudgetStreak(rows(),'a',10000,'2026-12-11'),0);
  assert.equal(overBudgetStreak(rows(),'b',0,'2026-12-11'),0);
});

test('lectura rápida: ritmo, racha y campañas activas que pierden plata',()=>{
  const pace=spendPacing({rows:rows(),today:'2026-12-11',activeBudget:30000});
  const notes=pacingNotes({pace,rows:rows(),today:'2026-12-11',breakEvenRoas:1.6,campaigns:[
    {id:'a',name:'Ganadores',active:true,dailyBudget:12000,spend:300000,roas:1.14},
    {id:'b',name:'Testing',active:true,dailyBudget:10000,spend:250000,roas:2.2},
    {id:'c',name:'Vieja',active:false,dailyBudget:0,spend:9000,roas:0.5},
  ]});
  assert.equal(notes[0].tone,'warning');assert.match(notes[0].text,/de su presupuesto diario/);
  assert.ok(notes.some(n=>n.campaign==='Testing'&&/4 días seguidos/.test(n.text)));
  assert.ok(notes.some(n=>n.campaign==='Ganadores'&&n.tone==='negative'));
  assert.ok(!notes.some(n=>n.campaign==='Vieja'),'las pausadas no generan avisos');
});

test('gráfico y promedio por campaña: días sin gasto en cero y el mismo período que el promedio',async()=>{
  const {dailySeries,campaignAverages,pacingNotes}=await import('../lib/ad-pacing.ts');
  const series=dailySeries([{campaign:'a',date:'2026-12-09',spend:1000},{campaign:'b',date:'2026-12-09',spend:500},{campaign:'a',date:'2026-12-11',spend:200}],'2026-12-11',3);
  assert.deepEqual(series,[{date:'2026-12-08',spend:0},{date:'2026-12-09',spend:1500},{date:'2026-12-10',spend:0},{date:'2026-12-11',spend:200}]);
  const pace=spendPacing({rows:rows(),today:'2026-12-11',activeBudget:20000});
  const averages=campaignAverages(rows(),'2026-12-11',pace.days);
  assert.equal(averages.a,10000);
  assert.equal(Math.round((averages.a+averages.b)*100)/100,pace.average);
  // Los avisos nombran la plataforma que corresponde.
  assert.match(pacingNotes({pace:{budgetUse:0.5},campaigns:[],today:'2026-12-11',breakEvenRoas:null,platform:'Mercado Libre'})[0].text,/Mercado Libre no llega/);
});
