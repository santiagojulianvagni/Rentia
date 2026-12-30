import test from 'node:test';
import assert from 'node:assert/strict';
import {achievementHistory,ORDER_MILESTONES} from '../lib/achievement-history.ts';
import {ORDER_MILESTONES as PANEL_MILESTONES} from '../lib/mascot.ts';
import {goalReachedOn} from '../lib/goal-history.ts';

test('the achievements page and the panel celebrate the same sales goals',()=>{
  assert.deepEqual(ORDER_MILESTONES,PANEL_MILESTONES);
});

const DAY=86400000;
const iso=value=>new Date(value).toISOString().slice(0,10);
// `count` días seguidos con ventas desde `start`.
const run=(start,count,revenue=()=>100000,orders=()=>2)=>Array.from({length:count},(_,i)=>({date:iso(Date.parse(`${start}T00:00:00Z`)+i*DAY),orders:orders(i),revenue:revenue(i)}));
const of=(data,kind)=>data.events.filter(event=>event.kind===kind);

test('without sales there are no achievements and the first goal is 10 sales',()=>{
  const data=achievementHistory([],'2026-11-20');
  assert.deepEqual([data.events,data.records,data.firstSale],[[],{},null]);
  assert.deepEqual(data.next,{goal:10,remaining:10,progress:0,days:null});
});

test('a best day needs 14 previous days with sales and keeps its previous mark',()=>{
  const days=[...run('2026-10-01',20),{date:'2026-10-21',orders:5,revenue:250000}];
  const data=achievementHistory(days,'2026-11-20');
  assert.deepEqual(of(data,'day'),[{id:'day-2026-10-21',kind:'day',date:'2026-10-21',value:250000,previous:100000,previousDate:'2026-10-01'}]);
  assert.equal(data.records.day.value,250000);
  // El mismo día también es el de más ventas en cantidad.
  assert.deepEqual([data.records.sales.date,data.records.sales.value,data.records.sales.previous],['2026-10-21',5,2]);
  // Un pico en los primeros días es la mejor marca de hoy, pero no un logro.
  const early=achievementHistory([...run('2026-10-01',3),{date:'2026-10-04',orders:1,revenue:900000}],'2026-11-20');
  assert.equal(of(early,'day').length,0);assert.equal(early.records.day.value,900000);assert.equal(early.records.day.previous,null);
});

test('only the current mark of each kind stays as record: the rest are superseded',()=>{
  const days=[...run('2026-10-01',20),{date:'2026-10-21',orders:2,revenue:250000},{date:'2026-10-22',orders:2,revenue:300000}];
  const data=achievementHistory(days,'2026-11-20');
  assert.deepEqual(of(data,'day').map(event=>[event.value,Boolean(event.superseded)]),[[300000,false],[250000,true]]);
  assert.ok(of(data,'orders').every(event=>!event.superseded));
});

test('each streak is one achievement with its real length, and the longest is the record',()=>{
  const data=achievementHistory([...run('2026-01-01',50),...run('2026-03-10',8),...run('2026-04-01',3)],'2026-06-01');
  assert.deepEqual(of(data,'streak').map(event=>[event.value,event.date,Boolean(event.superseded)]),[[8,'2026-03-17',true],[50,'2026-02-19',false]]);
  assert.equal(data.records.streak.value,50);
  assert.deepEqual(data.streakNow,{days:0,best:50});
  // Vendió ayer y hoy todavía no: la racha sigue viva.
  const alive=achievementHistory(run('2026-05-01',9),'2026-05-10');
  assert.deepEqual(alive.streakNow,{days:9,best:9});assert.equal(alive.records.streak.ongoing,true);assert.equal(alive.records.streak.date,'2026-05-09');
  // Con venta hoy, cuenta el día de hoy.
  assert.equal(achievementHistory(run('2026-05-01',10),'2026-05-10').records.streak.date,'2026-05-10');
});

test('sales goals are dated and the next one says how long it takes at this pace',()=>{
  const data=achievementHistory(run('2026-01-01',40,()=>10000,()=>3),'2026-02-09');
  assert.equal(data.events.find(event=>event.id==='orders-100').date,'2026-02-03'); // 34 días × 3 = 102
  assert.equal(data.totalOrders,120);
  assert.deepEqual(data.next,{goal:250,remaining:130,progress:20/150,days:44}); // 90 ventas en 30 días
  // Sin ventas en el último mes no se inventa una fecha.
  assert.equal(achievementHistory(run('2026-01-01',40),'2026-06-01').next.days,null);
});

test('best weeks, best months and growing weeks are detected once',()=>{
  // Ventas que crecen todos los días durante 5 meses.
  const days=run('2026-06-01',150,i=>10000+i*1000);
  const data=achievementHistory(days,'2026-11-20');
  assert.deepEqual(of(data,'month').map(event=>event.id),['month-2026-10','month-2026-09']);
  const weeks=of(data,'week');
  assert.equal(new Set(weeks.map(event=>event.id)).size,weeks.length);assert.ok(weeks.length>5);
  // Una sola racha de semanas creciendo, con todas sus semanas cerradas.
  const growth=of(data,'growth');
  assert.equal(growth.length,1);assert.equal(growth[0].value,20);assert.equal(growth[0].date,'2026-10-25');
  const dates=data.events.map(event=>event.date);
  assert.deepEqual(dates,[...dates].sort().reverse());
  assert.equal(data.records.month.id,'month-2026-10');
  assert.equal(data.records.month.value,days.filter(day=>day.date.startsWith('2026-10')).reduce((sum,day)=>sum+day.revenue,0));
});

test('the month in progress says what is left to be the best one',()=>{
  const data=achievementHistory([...run('2026-09-01',10),...run('2026-10-01',5)],'2026-10-05');
  assert.deepEqual(data.monthRace,{month:'2026-10',current:500000,best:1000000,bestMonth:'2026-09',remaining:500000,progress:.5,beaten:false});
  assert.equal(achievementHistory([...run('2026-09-01',3),...run('2026-10-01',5)],'2026-10-05').monthRace.beaten,true);
  assert.equal(achievementHistory(run('2026-10-01',5),'2026-10-05').monthRace,null);
});

test('the most profitable month only counts finished months with profit',()=>{
  const days=run('2026-01-01',200),profits=[['2026-01',100],['2026-02',300],['2026-03',-50],['2026-04',200],['2026-05',500],['2026-07',9000]].map(([month,profit])=>({month,profit}));
  const data=achievementHistory(days,'2026-07-15',{profits});
  assert.deepEqual([data.records.profit.id,data.records.profit.value,data.records.profit.previous,data.records.profit.previousDate,data.records.profit.date],['profit-2026-05',500,300,'2026-02','2026-05-31']);
  assert.equal(of(data,'profit').length,1);
  assert.equal(achievementHistory(days,'2026-07-15',{profits:[{month:'2026-03',profit:-50}]}).records.profit,undefined);
});

test('a monthly goal becomes an achievement the day it is reached',()=>{
  const days=run('2026-05-01',20);
  assert.equal(goalReachedOn([...days].reverse(),1000000),'2026-05-10');
  assert.equal(goalReachedOn(days,3000000),null);assert.equal(goalReachedOn(days,0),null);
  const data=achievementHistory(days,'2026-06-20',{goals:[{month:'2026-05',amount:500000,reachedOn:'2026-05-05'},{month:'2026-05',amount:1000000,reachedOn:'2026-05-10'},{month:'2026-06',amount:9,reachedOn:null}]});
  assert.deepEqual(of(data,'goal').map(event=>[event.id,event.value,event.date]),[['goal-2026-05',1000000,'2026-05-10']]);
});
