import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
registerHooks({resolve(specifier,context,next){
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
}});
const {adsByMonth,groupCharges,keeps,lastMonths,looseCharges,monthCharges}=await import('../lib/meli-charges.ts');
const {defaultInvoice,invoiceState,invoicesToRead,readInvoicePeriods,readInvoiceSummary,readPerceptions}=await import('../lib/meli-invoices.ts');
const {billingCategory,billingPaused,billingPermission,billingPeriod}=await import('../lib/meli-billing-data.ts');

const today='2026-12-29',months=lastMonths(today,12);
const sale=(month,orders,revenue,commissions,shipping,missing=0)=>({month,orders,revenue,commissions,shipping,missing});

test('what Mercado Libre keeps of each 100, against the three months before',()=>{
  assert.deepEqual(months.slice(0,3),['2026-12','2026-11','2026-10']);assert.equal(months.at(-1),'2026-01');
  const ads=new Map(months.map(month=>[month,0]));ads.set('2026-12',2000);
  const rows=monthCharges([sale('2026-12',6,100000,15000,9000),sale('2026-11',4,50000,7500,4500),sale('2026-08',8,100000,15000,5000)],ads,months);
  assert.deepEqual(rows.map(row=>[row.month,row.total,row.rate]),[['2026-12',26000,26],['2026-11',12000,24],['2026-08',20000,20]]);
  const result=keeps(rows,today);
  assert.equal(result.scope,'recent');assert.equal(result.now.total,38000);assert.ok(Math.abs(result.now.rate-25.333)<.01);assert.equal(result.few,false);
  assert.ok(Math.abs(result.trend.diff-5.333)<.01);assert.equal(result.trend.before,20);assert.equal(result.trend.cause,'shipping');
  // Sin la publicidad de un mes se compara sin ella: si no, parecería que subió.
  ads.set('2026-08',null);
  const partial=keeps(monthCharges([sale('2026-12',6,100000,15000,5000),sale('2026-08',8,100000,15000,5000)],ads,months),today);
  assert.equal(partial.trend.diff,0);assert.equal(partial.trend.cause,null);
});

test('few or old sales never become a trend',()=>{
  const ads=new Map(months.map(month=>[month,0]));
  const few=keeps(monthCharges([sale('2026-12',2,1000,200,100),sale('2026-09',9,1000,200,0)],ads,months),today);
  assert.equal(few.trend,null);assert.equal(few.few,true);
  const old=keeps(monthCharges([sale('2026-05',20,1000,200,100)],ads,months),today);
  assert.equal(old.scope,'year');assert.equal(old.now.rate,30);assert.equal(old.trend,null);
  assert.equal(keeps([],today),null);
});

test('a month without its advertising read is unknown, not zero',()=>{
  const result=adsByMonth(['2026-12','2026-11','2026-10','2026-09'],[{date:'2026-10-03',spend:120.5}],[{from:'2026-11-10',to:'2026-12-28'},{from:'2026-10-20',to:'2026-11-12'}],'2026-12-28');
  assert.deepEqual([...result],[['2026-12',0],['2026-11',0],['2026-10',120.5],['2026-09',null]]);
  assert.equal(monthCharges([],result,['2026-12','2026-10']).length,1,'un mes con publicidad y sin ventas también se ve');
});

test('charges are grouped by type with their refund alongside',()=>{
  const lines=[{name:'Cargo por venta',amount:1000,direction:'charge'},{name:'Bonificación por cargo por venta',amount:200,direction:'credit'},{name:'Anulación',amount:50,direction:'credit',original:'Cargo por Mercado Envíos'},{name:'Cargo por Mercado Envíos',amount:500,direction:'charge'},{name:'Campañas de publicidad - Product Ads',amount:300,direction:'charge'},{name:'Cargo por almacenamiento en Full',amount:80,direction:'charge'},{name:'Percepción IVA',amount:30,direction:'charge'}];
  const groups=groupCharges(lines);
  assert.deepEqual(groups.map(row=>[row.label,row.charged,row.returned]),[['Comisiones por venta',1000,200],['Envíos',500,50],['Depósito de Full',80,0],['Publicidad',300,0],['Impuestos',30,0]]);
  assert.deepEqual(groups[0].concepts,[{name:'Cargo por venta',charged:1000,returned:200}]);
  assert.deepEqual(looseCharges(lines.slice(4),true).map(row=>[row.category,row.amount,row.deducted]),[['logistics',80,false],['advertising',300,true]],'las percepciones van aparte');
  assert.equal(looseCharges(lines.slice(4),false)[1].deducted,false);
  assert.equal(billingCategory('Cargo por envíos Full'),'shipping');
  assert.deepEqual(looseCharges([{name:'Cargo por cobrar con Mercado Pago',amount:500,direction:'charge'}],false).map(row=>[row.label,row.deducted]),[['Comisión de Mercado Pago',true]],'ya se resta en cada venta de la tienda');
});

test('the invoice is read as Mercado Libre reports it',()=>{
  const [invoice]=readInvoicePeriods({results:[{amount:15320.55,unpaid_amount:320.1,period:{date_from:'2026-11-19',date_to:'2026-12-18'},key:'2026-12-01',expiration_date:'2027-01-05',debt_expiration_date:'2027-01-07',period_status:'CLOSED'}]},'ML');
  assert.deepEqual(invoice,{group:'ML',period:'2026-12-01',from:'2026-11-19',to:'2026-12-18',expiresAt:'2027-01-07',status:'closed',amount:1532055,unpaid:32010});
  assert.equal(invoiceState(invoice,today).kind,'due');assert.equal(invoiceState(invoice,'2027-01-08').kind,'late');assert.equal(invoiceState({...invoice,unpaid:0},today).kind,'paid');assert.equal(invoiceState({...invoice,status:'open'},today).kind,'open');
  assert.throws(()=>readInvoicePeriods({results:[{amount:1,key:'2026-12-01'}]},'ML'));assert.throws(()=>readInvoicePeriods({},'ML'));
  const perceptions=readPerceptions({summary:[{amount:100,tax_type:'IVA',tax_type_description:'Percepción IVA',regimen_tax_type_description:'RG 2408',taxable_amount:3333.33,aliquot:3,bill_date:'2026-12-18'},{amount:55.5,tax_type:'IIBB',regimen_tax_type_description:'Ingresos Brutos CABA'},{amount:1,tax_type:'X'}]});
  assert.deepEqual(perceptions.map(row=>[row.kind,row.amount]),[['iva',10000],['iibb',5550],['other',100]]);
  const detail=readInvoiceSummary({bill_includes:{total_amount:15320.55,total_perceptions:155.5,charges:[{label:'Cargo por venta',amount:900,type:'CV'}],bonuses:[{label:'Anulación por cargo por venta',amount:-90}]},payment_collected:{operation_discount:15000.45,total_payment:0,total_credit_note:0},errors:[]},perceptions);
  assert.equal(detail.perceptionsTotal,15550);assert.equal(detail.fromSales,1500045);assert.deepEqual(detail.lines[1],{name:'Anulación por cargo por venta',amount:9000,direction:'credit'});
  assert.throws(()=>readInvoiceSummary({errors:['x']},[]),/partial/);
});

test('only what can change is read again',()=>{
  const now=Date.parse('2026-12-29T12:00:00Z'),row=(period,to,status='closed',extra={})=>({group:'ML',period,from:to,to,expiresAt:null,status,amount:100,unpaid:0,...extra}),kept=item=>({...item,detailAt:'x'});
  const open=row('2027-01-01','2027-01-18','open'),recent=row('2026-12-01','2026-12-18'),old=row('2026-06-01','2026-06-18'),changed=row('2026-05-01','2026-05-18'),unread=row('2026-04-01','2026-04-18');
  assert.deepEqual(invoicesToRead([unread,changed,old,recent,open],[kept(open),kept(recent),kept(old),kept({...changed,unpaid:50}),{...unread,detailAt:null}],now).map(item=>item.period),['2027-01-01','2026-12-01','2026-05-01','2026-04-01']);
  assert.equal(defaultInvoice([row('2027-01-01','2027-01-18','open',{amount:0}),recent,old]).period,'2026-12-01');
  assert.equal(defaultInvoice([open,row('2026-12-01','2026-12-18','closed',{unpaid:5})]).period,'2026-12-01','primero, la que falta pagar');
  assert.equal(defaultInvoice([]),null);
});

test('reconnecting ends the wait for the billing permission',()=>{
  const now=Date.parse('2026-12-29T12:00:00Z'),failed=now-3600_000,state={retryAt:failed+12*3600_000,error:'mercadolibre_permission_missing'};
  assert.equal(billingPaused(state,'2026-10-11T00:00:00Z',false,now),true);
  assert.equal(billingPaused(state,'2026-10-11T00:00:00Z',true,now),false,'a mano se puede probar ya');
  assert.equal(billingPaused(state,new Date(failed+60_000).toISOString(),false,now),false);
  assert.equal(billingPaused({retryAt:now+1000,error:'mercadolibre_rate_limit'},new Date(now).toISOString(),true,now),true,'el límite de pedidos se respeta siempre');
  assert.equal(billingPermission('mercadolibre_permission_missing','2026-10-11T00:00:00Z'),'reconnect');assert.equal(billingPermission('mercadolibre_permission_missing','2026-12-30T00:00:00Z'),'denied');assert.equal(billingPermission('mercadolibre_rate_limit','2026-10-11'),null);
  const next=new Date();next.setUTCDate(1);next.setUTCMonth(next.getUTCMonth()+1);
  assert.ok(billingPeriod(`${next.toISOString().slice(0,7)}-01`));assert.throws(()=>billingPeriod('2020-01-01'));
});

test('the Excel keeps one value per column',async()=>{
  const {chargesBook}=await import('../lib/meli-charges-book.ts'),{xlsxBook}=await import('../lib/xlsx-file.ts');
  const ads=new Map(months.map(month=>[month,null])),invoice={group:'ML',period:'2026-12-01',from:'2026-11-19',to:'2026-12-18',expiresAt:null,status:'closed',amount:100,unpaid:0};
  const view={today,months:monthCharges([sale('2026-12',6,100000,15000,9000)],ads,months),invoices:[invoice],control:{orders:1,different:1,extra:60,rows:[{orderId:'11',orderNumber:null,date:'2026-12-01T10:00:00Z',ours:1,billed:61,diff:60}]}};
  const detail={charges:[{date:'2026-12-01',name:'Anulación por cargo por venta',type:'credit',amount:500,currency:'ARS',order:'11',document:null}],perceptions:[{kind:'iva',name:'IVA',amount:100,base:3000,rate:3,date:null,document:null,group:'ML',from:'2026-11-19',to:'2026-12-18'}]};
  const sheets=chargesBook(view,detail,text=>text,month=>month);
  assert.deepEqual(sheets.map(sheet=>sheet.name),['Mes por mes','Facturas','Cargos','Percepciones','Para revisar']);
  for(const sheet of sheets)for(const row of sheet.rows)assert.equal(row.length,sheet.headers.length,sheet.name);
  assert.equal(sheets[2].rows[0][2],'Comisiones por venta');assert.equal(sheets[2].rows[0][4].value,-5,'las devoluciones restan');assert.equal(sheets[0].rows[0][5],null);
  assert.ok(xlsxBook(sheets).length>1000);
});
