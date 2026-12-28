import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';

registerHooks({resolve(specifier,context,next){
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
}});
const r=await import('../lib/report-view.ts');
const {reportBook}=await import('../lib/report-book.ts');
const {xlsxBook}=await import('../lib/xlsx-file.ts');
const today='2026-12-28';

test('un mes cerrado se compara con el anterior entero y el que está en curso, con los mismos días',()=>{
  assert.deepEqual(r.reportPeriod('month','2026-11',today),{range:{start:'2026-11-01',end:'2026-11-30'},previous:{start:'2026-10-01',end:'2026-10-31'},partial:false});
  assert.deepEqual(r.reportPeriod('month','2026-12',today),{range:{start:'2026-12-01',end:today},previous:{start:'2026-11-01',end:'2026-11-28'},partial:true});
  // El último día del mes el período ya está completo.
  assert.equal(r.reportPeriod('month','2026-12','2026-12-31').partial,false);
  // 30 de marzo contra febrero: no se pasa a marzo.
  assert.deepEqual(r.reportPeriod('month','2027-03','2027-03-30').previous,{start:'2027-02-01',end:'2027-02-28'});
});

test('semana, trimestre, año y otras fechas',()=>{
  assert.equal(r.currentKey('week',today),'2026-12-28');
  assert.deepEqual(r.reportPeriod('week','2026-12-21',today),{range:{start:'2026-12-21',end:'2026-12-27'},previous:{start:'2026-12-14',end:'2026-12-20'},partial:false});
  assert.equal(r.currentKey('quarter',today),'2026-10');
  assert.deepEqual(r.reportPeriod('quarter','2026-07',today),{range:{start:'2026-07-01',end:'2026-09-30'},previous:{start:'2026-04-01',end:'2026-06-30'},partial:false});
  assert.deepEqual(r.reportPeriod('year','2026',today).previous,{start:'2025-01-01',end:'2025-12-28'});
  assert.equal(r.reportPeriod('year','2028','2028-02-29').previous.end,'2027-02-28');
  assert.deepEqual(r.reportPeriod('custom','',today,{start:'2026-12-10',end:'2026-12-19'}),{range:{start:'2026-12-10',end:'2026-12-19'},previous:{start:'2026-11-30',end:'2026-12-09'},partial:false});
});

test('se eligen períodos desde la primera venta y los que el plan deja ver enteros',()=>{
  assert.deepEqual(r.periodChoices('month',today,'2026-10',null),['2026-12','2026-11','2026-10']);
  assert.deepEqual(r.periodChoices('month',today,'2025-01','2026-10-15'),['2026-12','2026-11']);
  assert.deepEqual(r.periodChoices('quarter',today,'2026-05',null),['2026-10','2026-07','2026-04']);
  assert.deepEqual(r.periodChoices('year',today,'2025-08',null),['2026','2025']);
  assert.equal(r.canCompare({start:'2026-10-01',end:'2026-10-31'},'2026-10',null),true);
  assert.equal(r.canCompare({start:'2026-09-01',end:'2026-09-30'},'2026-10',null),false);
  assert.equal(r.canCompare({start:'2026-10-01',end:'2026-10-31'},null,'2026-10-15'),false);
  assert.deepEqual(r.monthsIn({start:'2026-01-01',end:today},['2026-10','2025-12','2026-08']),['2026-08','2026-10']);
});

test('el nombre del período',()=>{
  assert.equal(r.periodLabel('month',{start:'2026-11-01',end:'2026-11-30'}),'Noviembre de 2026');
  assert.equal(r.periodLabel('year',{start:'2026-01-01',end:'2026-12-31'}),'2026');
  assert.match(r.periodLabel('quarter',{start:'2026-10-01',end:'2026-12-31'}),/^Octubre.+diciembre de 2026$/);
  assert.equal(r.periodLabel('month',{start:'2026-11-01',end:'2026-11-30'},'en'),'November 2026');
});

const channels=[
  {provider:'mercadolibre',label:'Mercado Libre',orders:2,revenue:1000.4,productCost:300,shipping:100,commissions:150,taxes:0,additional:0,refundLoss:50},
  {provider:'shopify',label:'Shopify',orders:3,revenue:3000.3,productCost:900.5,shipping:200,commissions:100,taxes:0,additional:0},
  {provider:'tiendanube',label:'Tiendanube',orders:0,revenue:0},
  {provider:'external',label:'Facturación externa',orders:4,revenue:500},
];
const metrics={revenue:4000.7,refundLoss:50,productCost:1200.5,shipping:300,commissions:250,taxes:0,additional:0,profitBeforeAds:2200.2,totalAdSpend:1000,fixedCosts:200,profit:1000.2,orders:5};

test('lo que dejó cada canal, menos publicidad y gastos fijos, da la ganancia real',()=>{
  const rows=r.channelResults(channels,metrics.profitBeforeAds);
  assert.deepEqual(rows.map(row=>row.label),['Shopify','Mercado Libre']);
  const lines=r.reportLines(metrics);
  assert.equal(rows.reduce((sum,row)=>sum+row.left,0)+r.lineAmount(lines,'ads')+r.lineAmount(lines,'fixed'),r.lineAmount(lines,'net'));
  assert.equal(r.lineAmount(lines,'net'),1000);
  for(const row of rows)assert.equal(row.revenue-row.costs,row.left);
  const only=r.reportMetrics(metrics,channels,'shopify');
  assert.equal(only.totalAdSpend,0);assert.equal(only.orders,3);assert.equal(Math.round(only.profit),1800);
});

test('los avisos dicen lo que falta, y sin nada pendiente no hay ninguno',()=>{
  const none={partial:null,taxPending:false,adMonths:null,adMonthsBefore:null,incomplete:0,refundsPending:0,externalRevenue:null,planFrom:null};
  assert.deepEqual(r.reportNotes(none),[]);
  const notes=r.reportNotes({...none,taxPending:true,adMonths:'diciembre de 2025 y agosto',incomplete:1,refundsPending:2,partial:'28 de dic de 2026'});
  assert.deepEqual(notes.map(note=>note.id),['taxes','ads','costs','refunds','partial']);
  assert.match(notes[1].text,/diciembre de 2025 y agosto/);
  assert.equal(notes.at(-1).fix,false);
  assert.match(r.reportNotes({...none,adMonthsBefore:'octubre'})[0].text,/^En el período anterior no figura publicidad en octubre/);
});

test('una suba desde cero no da un porcentaje',()=>{
  assert.equal(r.changeOf(100,0).percent,null);
  assert.equal(r.changeOf(150,100).percent,.5);
});

test('el Excel tiene una hoja por tema y un número por celda',()=>{
  const lines=r.reportLines(metrics),book=reportBook({title:'Informe mensual',store:'Mi tienda',period:'Noviembre de 2026',previousPeriod:'Octubre de 2026',channel:'Todos los canales',notes:r.reportNotes({partial:null,taxPending:true,adMonths:null,adMonthsBefore:null,incomplete:0,refundsPending:0,externalRevenue:null,planFrom:null}),taxPending:true,lines,previousLines:lines,orders:5,previousOrders:4,
    days:[{date:'2026-11-01',orders:5,revenue:4000.7,profit:1000.2,ads:1000}],withAds:true,channels:r.channelResults(channels,metrics.profitBeforeAds),ads:1000,fixed:200,net:1000,
    products:[{name:'Deos',sku:null,channel:'Shopify',units:3,orders:3,revenue:3000.3,costs:1200.5,profit:1799.8,margin:59.98,complete:true,stock:10}],
    campaigns:[{name:'Ganadores',platform:'Meta Ads',spend:1000,revenue:1500,roas:1.5,profit:-175}],refunds:[{date:'2026-11-03',order:'123',channel:'Mercado Libre',state:'Reembolsada',amount:50}]},text=>text);
  assert.deepEqual(book.map(sheet=>sheet.name),['Resumen','Día por día','Canales','Productos','Campañas','Reclamos y reembolsos']);
  const taxes=book[0].rows.find(row=>row[0]==='Impuestos');
  assert.equal(taxes[1],'Sin confirmar');
  assert.equal(book[2].rows.at(-1)[4].value,1000);
  assert.equal(book[2].rows.length-1,book[2].bold[0]);
  for(const sheet of book)for(const row of sheet.rows)assert.ok(row.length<=sheet.headers.length,`${sheet.name}: ${row.length}`);
  assert.ok(xlsxBook(book).length>1000);
});
