import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
registerHooks({resolve(specifier,context,next){try{return next(specifier,context);}catch(error){if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);throw error;}}});
const {ONGOING,panelWeek,weekBefore,weekAccount,weekCampaigns,weekAlerts}=await import('../lib/week-view.ts');
const {pointsText,weekStoryLead,previousWeekNote,profitChangeSentence}=await import('../lib/week-compare.ts');
const {achievements}=await import('../lib/achievements.ts');
const money=value=>`$ ${Math.round(value)}`;

test('the ongoing week runs from Monday to today and is compared with the same days before',()=>{
  const sunday=Date.parse('2026-12-27T23:30:00Z'),monday=Date.parse('2026-12-28T04:00:00Z');
  assert.deepEqual(panelWeek(ONGOING,sunday),{start:'2026-12-21',end:'2026-12-27'});
  assert.deepEqual(panelWeek(0,sunday),{start:'2026-12-14',end:'2026-12-20'});
  // 01:00 del lunes en Argentina: empieza la semana nueva, y la que terminó pasa a ser la última completa.
  assert.deepEqual(panelWeek(ONGOING,monday),{start:'2026-12-28',end:'2026-12-28'});
  assert.deepEqual(panelWeek(0,monday),{start:'2026-12-21',end:'2026-12-27'});
  // 23:30 del domingo en Argentina ya es lunes en UTC, pero sigue siendo domingo acá.
  assert.deepEqual(panelWeek(ONGOING,Date.parse('2026-12-28T02:30:00Z')),{start:'2026-12-21',end:'2026-12-27'});
  assert.deepEqual(weekBefore({start:'2026-12-28',end:'2026-12-30'}),{start:'2026-12-21',end:'2026-12-23'});
  assert.deepEqual(weekBefore(panelWeek(1,sunday)),panelWeek(2,sunday));
});

test('the account adds up: what was sold minus every step is the profit',()=>{
  const m={revenue:1000,productCost:200,shipping:100,commissions:50,taxes:0,refundLoss:0,profitBeforeAds:640,totalAdSpend:500,fixedCosts:40,profit:100,externalRevenue:70};
  const account=weekAccount(m);
  assert.deepEqual(account.steps.map(step=>[step.key,step.amount]),[['productos',200],['envios',100],['comisiones',50],['otros',10],['anuncios',500],['fijos',40]]);
  assert.equal(account.sold-account.steps.reduce((sum,step)=>sum+step.amount,0),account.left);
  assert.equal(account.steps[4].per100,50);assert.equal(account.external,70);
  // Semana sin ventas: quedan los gastos, sin proporción.
  assert.deepEqual(weekAccount({revenue:0,profitBeforeAds:0,profit:-40,fixedCosts:40}).steps,[{key:'fijos',amount:40,per100:null}]);
});

test('every campaign with spend is listed, biggest spend first, even at the limit',()=>{
  const rows=[{key:'a',spend:12,verdict:'pierde'},{key:'b',spend:275,verdict:'limite'},{key:'c',spend:0,verdict:'gana'},{key:'d',spend:30,verdict:'sin-margen'}];
  assert.deepEqual(weekCampaigns(rows).map(row=>row.key),['b','d','a']);
});

test('week alerts skip what the cards already say, and stock only counts for the recent weeks',()=>{
  const alerts=['campaigns','margin-low','margin-drop','sales-drop','products','stock','sync'].map(id=>({id,kind:'warning',title:id,action:'',section:''}));
  const ids=(quality,offset)=>weekAlerts(alerts,quality,offset).map(alert=>alert.id);
  assert.deepEqual(ids({completeOrders:4,totalOrders:4},0),['products','stock','sync']);
  assert.deepEqual(ids({completeOrders:2,totalOrders:4},3),['week-costs','products']);
  assert.deepEqual(ids(null,ONGOING),['products','stock','sync']);
});

test('comparisons say it in words and name the same days in the ongoing week',()=>{
  assert.deepEqual([6.04,-1,0.02,-2.55].map(pointsText),['6 puntos más','1 punto menos','Igual','2,5 puntos menos']);
  assert.match(weekStoryLead({revenue:500,orders:2,profit:50,margin:10,revenueChange:-44,previousProfit:9,money,ongoing:true})[0].text,/^Vendiste \$ 500 \(-44% frente a los mismos días de la semana anterior\) en 2 órdenes y/);
  assert.equal(previousWeekNote(-5,money,true),'En los mismos días de la semana anterior perdiste $ 5.');
  assert.equal(profitChangeSentence(5,3,money,true),'Ganaste $ 2 más que en los mismos días de la semana anterior.');
});

test('a weak week has nothing to celebrate',()=>{
  const days=['14','15','16'].map(day=>({date:`2026-12-${day}`,storeRevenue:100}));
  // La plataforma se anota ventas, pero la semana dio pérdida: no hay "publicidad que rinde".
  assert.deepEqual(achievements({revenue:786,profit:-245,margin:-31,orders:11,reportedRoas:3.4,adSpend:672},{revenue:1100,profit:-63,margin:-5.7,orders:15},days,money),[]);
  assert.deepEqual(achievements({revenue:492,profit:3,margin:0.6,orders:6},{revenue:881,profit:-48,margin:-5.5,orders:11},days,money),[]);
});
