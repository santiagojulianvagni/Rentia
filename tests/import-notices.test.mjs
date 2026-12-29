import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {createTestDatabase} from './helpers/postgres.mjs';

// Avisos de pagos de importaciones: 3 días antes y cuando vencen sin marcarse como pagados.
registerHooks({resolve(specifier,context,next){
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
}});
const imports=await import('../lib/imports.ts');
const {buildAlerts,defaultAlertSettings}=await import('../lib/alerts.ts');
const {importPaymentsEmail}=await import('../lib/email/import-payments-email.ts');
const {setDatabase}=await import('../db/client.ts');
const database=await import('../db/database.ts');
const {importPaymentNoticesFor,dailyImportPaymentNotices}=await import('../lib/import-payment-notices.ts');

const lentes={id:7,name:'Anteojos Polarizados',payments:[
  {concept:'sena',amount:2750,currency:'USD',date:'2026-12-01',paid:true},
  {concept:'saldo',amount:6300,currency:'USD',date:'2026-12-18',paid:false},
  {concept:'flete',amount:1150,currency:'USD',date:'2026-12-10',paid:false},
  {concept:'impuestos',amount:2_700_000,currency:'ARS',date:'2026-12-16',paid:false},
  {concept:'despachante',amount:350_000,currency:'ARS',date:null,paid:false},
  {concept:'otro',label:'Depósito',amount:90_000,currency:'ARS',date:'2026-12-30',paid:false},
]};

const bought=(extra={})=>({name:'',lines:[{variantId:null,name:'',units:10,price:null,lost:0}],split:'value',planned:false,arrivalDate:null,received:false,receivedOn:null,recoversIva:null,payments:[],...extra});

test('qué pagos se avisan: los de los próximos 3 días y los vencidos',()=>{
  const {soon,overdue}=imports.importPaymentNotices([lentes],'2026-12-16');
  assert.deepEqual(soon.map(item=>[item.label,item.daysLeft]),[['Impuestos',0],['Saldo',2]]);
  assert.deepEqual(overdue.map(item=>[item.label,item.daysLeft]),[['Flete',-6]]);
  assert.equal(soon[1].ref,'7:saldo:2026-12-18:6300USD');
  assert.equal(imports.paymentAmount(soon[1]),'US$ 6.300');
  assert.equal(imports.paymentAmount(soon[0]),'$ 2.700.000');
  assert.equal(imports.paymentWhen(soon[0]),'hoy');
  assert.equal(imports.paymentWhen({date:'2026-12-17',daysLeft:1}),'mañana');
  assert.equal(imports.paymentWhen(soon[1]),'el viernes 18/12');
});

test('campanita del panel',()=>{
  const money=value=>`$ ${value}`;
  const base={metrics:null,previous:null,adsConnected:false,products:[],missingCosts:0,campaigns:[],settings:defaultAlertSettings,money};
  const one=buildAlerts({...base,importPayments:imports.importPaymentNotices([{...lentes,payments:[lentes.payments[1]]}],'2026-12-16')});
  assert.equal(one.find(alert=>alert.id==='import-payments-soon').title,'El viernes 18/12 vence saldo de Anteojos Polarizados: US$ 6.300');
  assert.equal(one.find(alert=>alert.id==='import-payments-soon').section,'importaciones');
  const many=buildAlerts({...base,importPayments:imports.importPaymentNotices([lentes],'2026-12-16')});
  assert.equal(many.find(alert=>alert.id==='import-payments-soon').title,'Se acercan 2 pagos de tus importaciones');
  const late=many.find(alert=>alert.id==='import-payments-overdue');
  assert.equal(late.kind,'danger');
  assert.equal(late.title,'Venció un pago de Anteojos Polarizados: US$ 1.150');
  const waiting=buildAlerts({...base,importArrivals:imports.importArrivals([{id:7,...bought({name:'Anteojos',arrivalDate:'2026-12-10'})}],'2026-12-16')}).find(alert=>alert.id==='import-late');
  assert.equal(waiting.title,'¿Ya llegó Anteojos?');
  assert.equal(buildAlerts({...base,importPayments:{soon:[],overdue:[]}}).some(alert=>alert.id.startsWith('import-payments')),false);
});

test('mail del aviso',()=>{
  const {soon,overdue}=imports.importPaymentNotices([lentes],'2026-12-16');
  const single=importPaymentsEmail({ownerName:'Santiago Vagni',storeName:'Naturae',soon:[soon[1]],overdue:[]});
  assert.equal(single.subject,'El viernes 18/12 vence saldo de Anteojos Polarizados: US$ 6.300');
  assert.match(single.html,/¡Hola, Santiago!/);
  assert.match(single.html,/section=importaciones/);
  const mixed=importPaymentsEmail({ownerName:null,storeName:'Naturae',soon,overdue});
  assert.equal(mixed.subject,'Se acercan 2 pagos de tus importaciones');
  assert.match(mixed.text,/1 pago vencido/);
  assert.match(mixed.text,/Anteojos Polarizados · Flete \(era el 10\/12\): US\$ 1\.150/);
});

test('cada pago se avisa una sola vez por mail',async()=>{
  const {pg,driver}=await createTestDatabase();setDatabase(driver);
  for(const user of ['a','b'])await pg.query(`INSERT INTO accounts (user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES ('${user}','${user}@example.com','Ana','Tienda ${user}','2026-08-01','2026-08-01','2026-08-01')`);
  await database.createImport('a',bought({name:'Anteojos Polarizados',payments:lentes.payments}));
  await database.createImport('b',bought({name:'Todo pago',received:true,payments:[{concept:'saldo',amount:100,currency:'USD',date:'2026-12-17',paid:true}]}));
  const sent=[];
  const send=async(to,email)=>{sent.push({to,subject:email.subject});return {sent:true,id:`re_${sent.length}`};};
  const morning=new Date('2026-12-16T09:00:00Z');
  assert.deepEqual(await dailyImportPaymentNotices(morning,send),{sent:1,checked:1});
  assert.deepEqual(sent,[{to:'a@example.com',subject:'Se acercan 2 pagos de tus importaciones'}]);
  // Mismo día, otra pasada: no se repite nada.
  assert.equal((await importPaymentNoticesFor('a',{now:new Date('2026-12-16T15:00:00Z'),send})).sent,false);
  // Al otro día los impuestos del 16 vencieron sin marcarse: llega solo ese aviso.
  await importPaymentNoticesFor('a',{now:new Date('2026-12-17T09:00:00Z'),send});
  assert.equal(sent.at(-1).subject,'Venció un pago de Anteojos Polarizados: $ 2.700.000');
  // Se marca el saldo como pagado: el 19 ya no hay nada nuevo para avisar.
  const [saved]=await database.listImports('a');
  await database.updateImport('a',saved.id,{...saved,payments:saved.payments.map(payment=>payment.concept==='saldo'?{...payment,paid:true}:payment)});
  assert.equal((await importPaymentNoticesFor('a',{now:new Date('2026-12-19T09:00:00Z'),send})).sent,false);
  assert.equal(sent.length,2);
  // Pasó la fecha de llegada: se pregunta una vez. Lo que se está evaluando no avisa nada.
  const [paid]=await database.listImports('b');
  await database.updateImport('b',paid.id,{...paid,received:false,arrivalDate:'2026-12-20'});
  await database.createImport('b',bought({name:'Idea',planned:true,arrivalDate:'2026-12-01',payments:lentes.payments}));
  const later=new Date('2026-12-21T09:00:00Z');
  assert.equal((await importPaymentNoticesFor('b',{now:later,send})).sent,true);
  assert.equal(sent.at(-1).subject,'¿Ya llegó Todo pago? La esperabas el 20/12');
  assert.equal((await importPaymentNoticesFor('b',{now:later,send})).sent,false);
});
