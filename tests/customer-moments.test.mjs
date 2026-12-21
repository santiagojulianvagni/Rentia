import test from 'node:test';
import assert from 'node:assert/strict';

const {MOMENTS,DAY_SHORT,momentTotals,bestIndex,bestMoment}=await import('../lib/customer-moments.ts');

// Los números del boceto aprobado: 36 órdenes.
const DAYS=[5,5,1,6,5,3,11];
const HOURS=[2,0,1,0,0,0,0,1,3,1,3,2,3,5,0,2,2,2,1,2,3,1,2,0];

test('moments of the day use the approved buckets and add up every hour',()=>{
  assert.deepEqual(MOMENTS.map(m=>[m.name,m.from,m.to,m.range]),[
    ['Madrugada',0,7,'0 a 7 h'],['Mañana',7,12,'7 a 12 h'],['Mediodía',12,15,'12 a 15 h'],['Tarde',15,19,'15 a 19 h'],['Noche',19,24,'19 a 24 h'],
  ]);
  // Las franjas cubren las 24 horas sin huecos ni repetidas.
  const covered=MOMENTS.flatMap(m=>Array.from({length:m.to-m.from},(_,i)=>m.from+i));
  assert.deepEqual(covered,Array.from({length:24},(_,h)=>h));
  assert.deepEqual(momentTotals(HOURS).map(m=>m.orders),[3,10,8,7,8]);
  assert.equal(momentTotals(Array(24).fill(0)).reduce((s,m)=>s+m.orders,0),0);
  assert.equal(DAY_SHORT.length,7);
});

test('the best day and moment match the approved sentence',()=>{
  const best=bestMoment(DAYS,HOURS);
  assert.deepEqual(best.day,{index:6,phrase:'los domingos',orders:11});
  assert.deepEqual(best.moment,{index:1,phrase:'a la mañana, de 7 a 12 h',orders:10});
  assert.equal(best.total,36);
  assert.deepEqual(best.slow,{index:2,phrase:'Los miércoles',orders:1});
});

test('ties go to the first one and the slow day only shows when it stands out',()=>{
  assert.equal(bestIndex([3,5,5,1]),1);
  assert.equal(bestIndex([0,0]),-1);
  assert.equal(bestIndex([]),-1);
  const even=bestMoment([3,3,3,3,3,3,3],Array(24).fill(0).map((_,h)=>h===20?21:0));
  assert.equal(even.day.phrase,'los lunes');
  assert.equal(even.moment.phrase,'a la noche, de 19 a 24 h');
  assert.equal(even.slow,null);
  // Un día sin ventas: se menciona.
  const zero=bestMoment([4,4,0,4,4,4,4],Array(24).fill(0).map((_,h)=>h===9?24:0));
  assert.deepEqual(zero.slow,{index:2,phrase:'Los miércoles',orders:0});
});

test('with very few orders there is no conclusion',()=>{
  assert.equal(bestMoment([1,1,0,1,0,0,1],[0,0,0,0,0,0,0,0,0,0,4,0,0,0,0,0,0,0,0,0,0,0,0,0]),null);
  assert.equal(bestMoment([0,0,0,0,0,0,0],Array(24).fill(0)),null);
  // Pocas órdenes (menos de 14): sin "día flojo".
  assert.equal(bestMoment([5,0,0,0,0,0,1],Array(24).fill(0).map((_,h)=>h===9?6:0)).slow,null);
});
