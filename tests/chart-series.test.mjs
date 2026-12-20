import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {registerHooks} from 'node:module';

registerHooks({resolve(specifier,context,next){
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
}});
const {niceScale,signedScale}=await import('../lib/chart-scale.ts');
const {windowPeriod,fillDays,emptyTimelinePoint,seriesTotal,seriesAverage,bucketStart,groupDays,unitForDays,compactMoney,profitNote}=await import('../lib/chart-series.ts');
const {analyticsWindow}=await import('../db/database.ts');
const {argentinaDay}=await import('../lib/local-date.ts');

const ars=value=>new Intl.NumberFormat('es-AR',{style:'currency',currency:'ARS',maximumFractionDigits:0}).format(value);
const plain=text=>text.replace(/\s/g,' ');

test('without losses the axis is exactly the old one',()=>{
  for(const max of [1,3,124500,1641773]){const old=niceScale(max),scale=signedScale(0,max);assert.equal(scale.bottom,0);assert.equal(scale.top,old.max);assert.deepEqual(scale.values,old.values);}
  assert.deepEqual(signedScale(0,3,{integer:true}).values,niceScale(3,{integer:true}).values);
});

test('days with a loss go below $ 0: the axis reaches the biggest loss and keeps round, even steps',()=>{
  // Semana real del boceto: ganancias y pérdidas del 7 al 13 de diciembre.
  const week=[18400,64300,-62400,51900,-14200,-58100,-48232],revenue=[146500,239253,0,218700,108800,0,168014];
  const scale=signedScale(Math.min(0,...week,...revenue),Math.max(0,...week,...revenue));
  assert.ok(scale.bottom<=-62400&&scale.bottom<0,'la pérdida más grande entra en el eje');
  assert.ok(scale.top>=239253);
  assert.ok(scale.values.includes(0),'hay una línea de $ 0');
  for(let index=1;index<scale.values.length;index++)assert.equal(Math.round(scale.values[index]-scale.values[index-1]),scale.step);
  assert.equal(new Set(scale.values).size,scale.values.length);
  // Solo pérdidas: el cero queda arriba con un tramo positivo de aire.
  const losses=signedScale(-48332,0);
  assert.ok(losses.bottom<=-48332&&losses.top===losses.step&&losses.values.includes(0));
  // Datos enteros con negativos: tramos enteros, sin valores repetidos.
  const integer=signedScale(-3,5,{integer:true});
  assert.ok(Number.isInteger(integer.step)&&integer.values.every(Number.isInteger)&&integer.bottom<=-3&&integer.top>=5);
});

test('the chart period is the same window the dashboard uses, last day included',()=>{
  assert.deepEqual(windowPeriod(analyticsWindow(7,0,{start:'2026-12-14',end:'2026-12-20'})),{start:'2026-12-14',end:'2026-12-20'});
  assert.deepEqual(windowPeriod(analyticsWindow(1,0,{start:'2026-11-20',end:'2026-11-20'})),{start:'2026-11-20',end:'2026-11-20'});
  const quick=windowPeriod(analyticsWindow(30,0));
  assert.equal(quick.end,argentinaDay(new Date().toISOString()),'el período rápido termina hoy (hora argentina)');
  assert.equal((Date.parse(`${quick.end}T00:00:00Z`)-Date.parse(`${quick.start}T00:00:00Z`))/86400000+1,30);
  const previous=windowPeriod(analyticsWindow(30,30));
  assert.equal(Date.parse(`${previous.end}T00:00:00Z`)+86400000,Date.parse(`${quick.start}T00:00:00Z`),'el anterior termina el día antes');
});

test('every day of the period is drawn, in zero when nothing happened, and the totals do not change',()=>{
  const rows=[{date:'2026-12-13',carts:1,value:54999},{date:'2026-12-07',carts:1,value:65000}];
  const days=fillDays(rows,{start:'2026-12-06',end:'2026-12-14'},date=>({date,carts:0,value:0}));
  assert.equal(days.length,9);
  assert.deepEqual(days.map(day=>day.date).slice(0,3),['2026-12-06','2026-12-07','2026-12-08']);
  assert.equal(days[1].value,65000);assert.equal(days[2].value,0);
  assert.equal(seriesTotal(days.map(day=>day.value)),119999);
  // Sin período (respuesta vieja) quedan las filas como estaban, ordenadas.
  assert.deepEqual(fillDays(rows,undefined,emptyTimelinePoint).map(day=>day.date),['2026-12-07','2026-12-13']);
  assert.equal(fillDays(rows,{start:'2026-12-14',end:'2026-12-01'},emptyTimelinePoint).length,2,'período al revés: no inventa días');
  // Una fila fuera del período no se pierde.
  assert.equal(fillDays(rows,{start:'2026-12-10',end:'2026-12-14'},date=>({date,carts:0,value:0})).length,6);
  assert.deepEqual(emptyTimelinePoint('2026-12-01'),{date:'2026-12-01',orders:0,storeRevenue:0,externalRevenue:0,profit:0,adSpend:0,operatingCosts:0});
});

test('the daily average counts the days without sales as zero',()=>{
  const days=fillDays([{date:'2026-12-01',orders:3},{date:'2026-12-10',orders:6}],{start:'2026-12-01',end:'2026-12-30'},date=>({date,orders:0}));
  assert.equal(seriesAverage(days.map(day=>day.orders)),9/30);
  assert.equal(seriesAverage([]),0);
  assert.equal(seriesTotal([1,Number.NaN,2]),3);
});

test('long periods are grouped by week (Monday to Sunday) or by month without losing money',()=>{
  assert.equal(bucketStart('2026-12-20','semana'),'2026-12-14','el domingo es de la semana que empezó el lunes');
  assert.equal(bucketStart('2026-12-14','semana'),'2026-12-14');
  assert.equal(bucketStart('2026-12-20','mes'),'2026-12-01');
  assert.equal(bucketStart('2026-12-20','día'),'2026-12-20');
  const add=(total,row)=>({...total,carts:total.carts+row.carts,value:total.value+row.value});
  const days=fillDays([{date:'2026-12-13',carts:2,value:100},{date:'2026-12-14',carts:1,value:50},{date:'2026-12-20',carts:1,value:25}],{start:'2026-12-07',end:'2026-12-21'},date=>({date,carts:0,value:0}));
  const weeks=groupDays(days,'semana',add);
  assert.deepEqual(weeks.map(row=>[row.date,row.carts,row.value]),[['2026-12-07',2,100],['2026-12-14',2,75],['2026-12-21',0,0]]);
  const months=groupDays([{date:'2026-11-30',carts:1,value:10},{date:'2026-12-01',carts:1,value:20}],'mes',add);
  assert.deepEqual(months.map(row=>[row.date,row.value]),[['2026-11-01',10],['2026-12-01',20]]);
  assert.deepEqual([7,30,31,32,90,179,180,365].map(unitForDays),['día','día','día','semana','semana','semana','mes','mes']);
});

test('axis amounts are short ($ 240 mil, $ 1,5 M) and keep the currency of the panel',()=>{
  assert.equal(plain(compactMoney(240000,ars)),'$ 240 mil');
  assert.equal(plain(compactMoney(1500000,ars)),'$ 1,5 M');
  assert.equal(plain(compactMoney(-48332,ars)),plain(ars(-48332)).replace('48.332','48 mil'),'la pérdida conserva el signo');
  assert.equal(compactMoney(950,ars),ars(950),'debajo de mil, el monto completo');
  assert.equal(compactMoney(0,ars),ars(0));
  assert.equal(plain(compactMoney(999600,ars)),'$ 1 M','no muestra "1.000 mil"');
  const usd=value=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:2}).format(value);
  assert.equal(compactMoney(240000,usd,'en'),'$240k');
  assert.equal(compactMoney(1234.56,usd,'en'),'$1k');
  const usdEs=value=>new Intl.NumberFormat('es-AR',{style:'currency',currency:'USD',maximumFractionDigits:2}).format(value);
  assert.equal(plain(compactMoney(2500000,usdEs)),plain(usdEs(2500000)).replace(/[\d.,]+/,'2,5 M'));
});

test('the tooltip explains each loss with the profit rule (sales − costs − ads − fixed costs)',()=>{
  assert.equal(profitNote({revenue:146500,profit:-14200,adsDeducted:60000,fixedCosts:3000}),'Las ventas no alcanzaron a cubrir la publicidad del día.');
  assert.equal(profitNote({revenue:146500,profit:-80000,adsDeducted:60000}),'Las ventas no alcanzaron a cubrir la publicidad y los costos del día.');
  assert.equal(profitNote({revenue:10000,profit:-2000,fixedCosts:3000}),'Las ventas no alcanzaron a cubrir los costos del día.');
  assert.equal(profitNote({revenue:0,profit:-58100,adsDeducted:55000,fixedCosts:3100}),'No hubo ventas, pero la publicidad siguió corriendo.');
  assert.equal(profitNote({revenue:0,profit:-3100,fixedCosts:3100}),'No hubo ventas y quedaron los gastos fijos del día sin cubrir.');
  assert.equal(profitNote({revenue:0,profit:-500}),'No hubo ventas y quedaron costos sin cubrir.');
  assert.equal(profitNote({revenue:239253,profit:64300}),'Este día dejó ganancia.');
  assert.equal(profitNote({revenue:0,profit:0}),null);
  assert.equal(profitNote({revenue:100,profit:-50,adsDeducted:80},'semana'),'Las ventas no alcanzaron a cubrir la publicidad de la semana.');
  assert.equal(profitNote({revenue:100,profit:50},'mes'),'Este mes dejó ganancia.');
});

test('chart lines are drawn whole on any width (no fixed 2000 px dash) and losses are not clamped to $ 0',()=>{
  const css=readFileSync(new URL('../app/panel/rp.css',import.meta.url),'utf8');
  const rule=css.split('\n').find(line=>line.includes('.p-chart path.p-line{'));
  assert.ok(rule&&!rule.includes('2000')&&rule.includes('stroke-dasharray:1'),rule);
  const chart=readFileSync(new URL('../components/panel/rp-chart.tsx',import.meta.url),'utf8');
  assert.ok(!chart.includes('Math.max(0,value)'),'el gráfico ya no aplasta las pérdidas en $ 0');
  assert.equal((chart.match(/className="p-line"/g)||[]).length,(chart.match(/className="p-line" pathLength=\{1\}/g)||[]).length,'toda línea usa largo normalizado');
});
