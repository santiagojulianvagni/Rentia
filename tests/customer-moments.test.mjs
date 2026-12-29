import test from 'node:test';
import assert from 'node:assert/strict';

const {MOMENTS,DAY_SHORT,momentTotals,standOut,bestMoment}=await import('../lib/customer-moments.ts');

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

test('a day is only the best one when the difference cannot be chance',()=>{
  // 36 ventas repartidas así pasan seguido por casualidad: no se dice nada.
  const chance=bestMoment(DAYS,HOURS);
  assert.deepEqual([chance.total,chance.days,chance.moments,chance.slow],[36,[],[],null]);
  const evening=Array(24).fill(0).map((_,h)=>h===20?60:h===10?10:0);
  const clear=bestMoment([8,8,1,8,8,7,30],evening);
  assert.deepEqual(clear.days,[{index:6,phrase:'los domingos',orders:30}]);
  assert.deepEqual(clear.moments,[{index:4,phrase:'a la noche, de 19 a 24 h',orders:60}]);
  assert.deepEqual(clear.slow,{index:2,phrase:'Los miércoles',orders:1});
});

test('days that almost tie go together',()=>{
  assert.deepEqual(standOut([40,20,20,38,20,20,20]),[0,3]);
  assert.deepEqual(standOut([10,10,10,10,10,10,10]),[]);
  // Cuatro o más arriba del resto: no hay un mejor día.
  assert.deepEqual(standOut([40,40,40,40,5,5,5]),[]);
});

test('with few orders there is no conclusion',()=>{
  const few=bestMoment([9,0,0,0,0,0,0],Array(24).fill(0).map((_,h)=>h===9?9:0));
  assert.deepEqual([few.days,few.moments,few.slow],[[],[],null]);
  assert.equal(bestMoment(Array(7).fill(0),Array(24).fill(0)).total,0);
});
