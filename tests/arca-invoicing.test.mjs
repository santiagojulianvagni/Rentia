import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {createTestDatabase} from './helpers/postgres.mjs';

// Facturador de punta a punta contra una base de prueba y un ARCA simulado.
registerHooks({resolve(specifier,context,next){
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
}});
const {setDatabase,database}=await import('../db/client.ts');
// Activar la facturación (en la pantalla es el botón "Activar facturación").
const activate=()=>database().prepare("UPDATE arca_settings SET activated_at='2026-12-16T00:00:00Z' WHERE user_id='a'").run();
const invoicing=await import('../server/arca-invoicing.ts');
const {ArcaTimeout}=await import('../lib/arca/client.ts');

// ARCA simulado: lleva la numeración por punto de venta y tipo, y permite forzar fallas.
function fakeArca({points=[{number:5,kind:'CAE',blocked:false,closedAt:null}],delegated=true}={}) {
  const issued=new Map(),calls=[];
  const state={timeoutNext:false,rejectNext:false};
  const key=(pv,type)=>`${pv}-${type}`;
  const client={
    async pointsOfSale(){return delegated?{points,errors:[]}:{points:[],errors:[{code:600,message:'ValidacionDeToken: No apareció CUIT en lista de relaciones'}]};},
    async lastAuthorized(pv,type){const list=issued.get(key(pv,type))||[];return {number:list.length?list.at(-1).number:0,errors:[]};},
    async authorize(request){
      calls.push(request);
      if(state.rejectNext){state.rejectNext=false;return {result:'R',cae:null,caeDue:null,number:request.number,observations:[],errors:[{code:10016,message:'El número no es el próximo'}]};}
      const list=issued.get(key(request.pointOfSale,request.voucherType))||[];
      const record={...request,cae:String(70000000000000+calls.length)};
      list.push(record);issued.set(key(request.pointOfSale,request.voucherType),list);
      // ARCA autorizó pero la respuesta no llegó.
      if(state.timeoutNext){state.timeoutNext=false;throw new ArcaTimeout();}
      return {result:'A',cae:record.cae,caeDue:'20261226',number:request.number,observations:[],errors:[]};
    },
    async consult(pv,type,number){
      const found=(issued.get(key(pv,type))||[]).find(item=>item.number===number);
      return found?{found:true,errors:[],cae:found.cae,caeDue:'20261226',date:found.date,totalCents:found.totalCents,docType:99,docNumber:'0'}:{found:false,errors:[]};
    },
    // Otro sistema emite en el mismo punto de venta.
    foreign(pv,type){const list=issued.get(key(pv,type))||[];list.push({number:(list.at(-1)?.number||0)+1,cae:'1',totalCents:1});issued.set(key(pv,type),list);},
  };
  return {client,calls,issued,state};
}

const taxpayer=(condition,extra={})=>({cuit:'30719669081',name:'IMPORTADORA SOLDOUT S.R.L.',personType:'JURIDICA',active:true,condition,address:'GORRITI 5000, PALERMO',monotributoCategory:null,problems:[],...extra});

function services(arca,{condition='responsable_inscripto',external=new Set(),externalFails=new Set(),carts=new Set(),unknown=new Set(),uploads=[],uploadResult=()=>({ok:true}),padronCalls=[],contacts={},mails=[],mailResult=()=>({sent:true,id:'re_1'})}={}) {
  const info={condition};
  invoicing.setArcaServices({
    wsfe:async()=>arca.client,
    padron:async cuit=>{padronCalls.push(cuit);return taxpayer(info.condition);},
    externalInvoice:async(user,provider,id)=>{if(externalFails.has(id))throw new Error('ML caído');return external.has(id)?'invoiced':carts.has(id)?'cart':unknown.has(id)?'unknown':'clear';},
    uploadToChannel:async(user,provider,id,pdf,filename)=>{uploads.push({provider,id,filename,size:pdf.length});return uploadResult(id);},
    buyerContact:async(user,provider,id)=>provider==='tiendanube'?(contacts[id]??{email:null,identification:null,businessName:null}):null,
    mail:async(to,email,options)=>{mails.push({to,email,options});return mailResult(to);},
  });
  return info;
}

async function setup() {
  const {pg,driver}=await createTestDatabase();
  setDatabase(driver);
  for(const user of ['a','b'])await pg.query(`INSERT INTO accounts (user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES ('${user}','${user}@example.invalid','Owner','Store','2026-08-01','2026-08-01','2026-08-01')`);
  const order=async(user,provider,id,{total,discount=0,status='paid',payment='paid',created='2026-12-14T15:00:00Z',items})=>{
    await pg.query(`INSERT INTO orders (user_id,provider,external_order_id,order_number,status,payment_status,total,subtotal,discount,source_created_at,synced_at) VALUES ($1,$2,$3,$3,$4,$5,$6,$6,$7,$8,$8)`,[user,provider,id,status,payment,total,discount,created]);
    let line=0;
    for(const [name,quantity,price,product] of items)await pg.query(`INSERT INTO order_items (user_id,provider,external_order_id,external_line_id,external_product_id,name,quantity,unit_price) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,[user,provider,id,String(++line),product||null,name,quantity,price]);
  };
  // Anteojos 2 × 42.000 con descuento de 4.000 y envío de 6.500 cobrado al comprador.
  await order('a','tiendanube','1001',{total:84000-4000+6500,discount:4000,items:[['Anteojos de sol',2,42000,'p-anteojos']]});
  await order('a','tiendanube','1002',{total:23500,items:[['Crema hidratante',1,23500,'p-crema']]});
  await order('a','tiendanube','1003',{total:9000,status:'cancelled',items:[['Crema hidratante',1,9000]]});
  await order('a','tiendanube','1004',{total:9000,payment:'pending',items:[['Crema hidratante',1,9000]]});
  await order('a','tiendanube','0999',{total:9000,created:'2026-11-20T15:00:00Z',items:[['Crema hidratante',1,9000]]});
  await order('a','mercadolibre','2001',{total:15000,items:[['Estuche',1,15000]]});
  await order('a','mercadolibre','2002',{total:15000,items:[['Estuche',1,15000]]});
  await order('a','mercadolibre','2003',{total:15000,items:[['Estuche',1,15000]]});
  // Los productos no suman lo cobrado: tiene que quedar para revisar.
  await order('a','tiendanube','1005',{total:5000,items:[['Estuche',1,9000]]});
  await order('b','tiendanube','1001',{total:1000,items:[['Otro',1,1000]]});
  return pg;
}

const SETTINGS={cuit:'30-71966908-1',pointOfSale:5,mode:'manual',channels:['tiendanube'],defaultIvaRate:21,startDate:'2026-12-01',grossIncomeId:null,activityStart:'2020-03-01'};
const now=new Date('2026-12-16T15:00:00Z');

test('los datos fiscales salen de ARCA y un CUIT mal escrito no se guarda',async()=>{
  await setup();
  const arca=fakeArca();
  const padronCalls=[];
  services(arca,{padronCalls});
  assert.deepEqual(await invoicing.saveArcaSettings('a',{...SETTINGS,cuit:'30-71966908-2'},now),{ok:false,code:'invalid_cuit',problems:['El CUIT no es válido. Revisá que tenga los 11 números.']});
  assert.equal(padronCalls.length,0);
  invoicing.setArcaServices({padron:async()=>taxpayer(null,{problems:['ARCA no muestra a este CUIT inscripto en IVA ni en monotributo.']})});
  const bad=await invoicing.saveArcaSettings('a',SETTINGS,now);
  assert.equal(bad.ok,false);
  assert.equal(bad.code,'taxpayer_problem');
  assert.equal(await invoicing.getArcaSettings('a'),null);
  services(arca,{padronCalls});
  const saved=await invoicing.saveArcaSettings('a',{...SETTINGS,mode:'auto'},now);
  assert.equal(saved.ok,true);
  assert.equal(saved.settings.cuit,'30719669081');
  assert.equal(saved.settings.businessName,'IMPORTADORA SOLDOUT S.R.L.');
  assert.equal(saved.settings.ivaCondition,'responsable_inscripto');
  // El automático se habilita recién después de 3 facturas aprobadas a mano.
  assert.equal(saved.autoBlocked,true);
  assert.equal(saved.settings.mode,'manual');
  // Guardar de nuevo con el mismo CUIT no vuelve a consultar.
  await invoicing.saveArcaSettings('a',SETTINGS,now);
  assert.deepEqual(padronCalls,['30719669081']);
});

test('de la venta cobrada a la factura autorizada, con numeración correlativa',async()=>{
  await setup();
  const arca=fakeArca();
  services(arca);
  await invoicing.saveArcaSettings('a',SETTINGS,now);
  // Antes de activar, la tienda ve qué se va a facturar.
  const preview=await invoicing.previewInvoicing('a',{channels:['tiendanube','mercadolibre'],startDate:'2026-12-01'});
  assert.equal(preview.count,6);
  assert.equal(preview.byChannel.tiendanube,3);
  assert.equal(preview.byChannel.mercadolibre,3);
  assert.equal(preview.totalCents,(86500+23500+5000+45000)*100);
  // Sin verificar no se arma nada.
  assert.deepEqual(await invoicing.queueInvoices('a',now),{created:0,external:0});
  assert.equal((await invoicing.verifyArcaSettings('a',now)).status,'verified');
  // Verificado pero sin activar: todavía no se arma nada.
  assert.deepEqual(await invoicing.queueInvoices('a',now),{created:0,external:0});
  const activated=await invoicing.saveArcaSettings('a',{...SETTINGS,activate:true},now);
  assert.ok(activated.settings.activatedAt);
  assert.deepEqual(await invoicing.queueInvoices('a',now),{created:3,external:0});
  assert.deepEqual(await invoicing.queueInvoices('a',now),{created:0,external:0});
  const list=await invoicing.listInvoices('a');
  const review=list.find(item=>item.externalOrderId==='1005');
  assert.equal(review.status,'needs_review');
  assert.match(review.statusDetail,/menor que los productos/);
  const first=list.find(item=>item.externalOrderId==='1001');
  assert.equal(first.status,'draft');
  assert.equal(first.letter,'B');
  assert.equal(first.totalCents,8650000);
  assert.equal(first.netCents+first.ivaCents,first.totalCents);
  // En modo manual no sale nada hasta aprobar.
  assert.equal((await invoicing.processInvoiceQueue('a',now)).authorized,0);
  const ids=list.filter(item=>item.status==='draft').map(item=>item.id);
  assert.equal(await invoicing.approveInvoices('a',ids,now),2);
  assert.equal((await invoicing.processInvoiceQueue('a',now)).authorized,2);
  const done=(await invoicing.listInvoices('a',{status:['authorized']})).sort((x,y)=>x.number-y.number);
  assert.deepEqual(done.map(item=>item.number),[1,2]);
  assert.ok(done.every(item=>item.cae&&item.invoiceDate==='20261214'));
  assert.equal(arca.calls[0].receiverIvaCondition,5);
  assert.equal(arca.calls[0].docType,99);
  // Descartar la que estaba para revisar la vuelve a armar en la próxima pasada.
  assert.equal(await invoicing.discardInvoice('a',review.id),true);
  assert.equal(await invoicing.discardInvoice('a',done[0].id),false);
  assert.deepEqual(await invoicing.queueInvoices('a',now),{created:1,external:0});
  // Otro vendedor no ve nada.
  assert.deepEqual(await invoicing.listInvoices('b'),[]);
  assert.equal(await invoicing.getInvoice('b',done[0].id),null);
});

test('IVA por producto y ventas de Mercado Libre que ya tienen factura',async()=>{
  await setup();
  const arca=fakeArca();
  services(arca,{external:new Set(['2001']),externalFails:new Set(['2003'])});
  await invoicing.saveArcaSettings('a',{...SETTINGS,channels:['tiendanube','mercadolibre']},now);
  await invoicing.verifyArcaSettings('a',now);
  await activate();
  await invoicing.setProductIva('a','tiendanube','p-crema',10.5,now);
  // 2001 ya tiene factura en ML; 2003 no se pudo consultar y espera a la próxima pasada.
  assert.deepEqual(await invoicing.queueInvoices('a',now),{created:4,external:1});
  const list=await invoicing.listInvoices('a');
  assert.equal(list.find(item=>item.externalOrderId==='2001').status,'external');
  assert.equal(list.find(item=>item.externalOrderId==='2003'),undefined);
  const cream=list.find(item=>item.externalOrderId==='1002');
  assert.deepEqual(cream.iva.map(bucket=>bucket.rate),[10.5]);
  assert.equal(cream.iva[0].base+cream.iva[0].amount,2350000);
  await assert.rejects(()=>invoicing.setProductIva('a','tiendanube','p-crema',19,now));
});

test('si ARCA no responde, se consulta antes de reintentar y no se duplica',async()=>{
  await setup();
  const arca=fakeArca();
  services(arca);
  await invoicing.saveArcaSettings('a',SETTINGS,now);
  await invoicing.verifyArcaSettings('a',now);
  await activate();
  await invoicing.queueInvoices('a',now);
  await invoicing.approveInvoices('a',(await invoicing.listInvoices('a',{status:['draft']})).map(item=>item.id),now);
  arca.state.timeoutNext=true;
  assert.equal((await invoicing.processInvoiceQueue('a',now)).retry,1);
  const waiting=(await invoicing.listInvoices('a',{status:['issuing']}))[0];
  assert.equal(waiting.number,1);
  const later=new Date(now.getTime()+6*60_000);
  assert.equal((await invoicing.processInvoiceQueue('a',later)).authorized,2);
  assert.equal(arca.calls.length,2);
  assert.deepEqual((await invoicing.listInvoices('a',{status:['authorized']})).map(item=>item.number).sort(),[1,2]);
});

test('punto de venta usado por otro sistema: se frena y avisa',async()=>{
  await setup();
  const arca=fakeArca();
  services(arca);
  await invoicing.saveArcaSettings('a',SETTINGS,now);
  // Ya tiene facturas B que no hizo Rentia.
  arca.client.foreign(5,6);
  const shared=await invoicing.verifyArcaSettings('a',now);
  assert.equal(shared.status,'point_of_sale_shared');
  assert.match(shared.statusDetail,/no hizo Rentia/);
  // Con un punto de venta limpio sí, pero si después otro sistema emite ahí, se frena.
  const clean=fakeArca();
  services(clean);
  assert.equal((await invoicing.verifyArcaSettings('a',now)).status,'verified');
  await activate();
  await invoicing.queueInvoices('a',now);
  await invoicing.approveInvoices('a',(await invoicing.listInvoices('a',{status:['draft']})).map(item=>item.id),now);
  const ids=(await invoicing.listInvoices('a',{status:['pending']})).map(item=>item.id).sort((x,y)=>x-y);
  assert.equal(await invoicing.issueInvoice('a',ids[0],now),'authorized');
  clean.client.foreign(5,6);
  assert.equal(await invoicing.issueInvoice('a',ids[1],now),'blocked');
  assert.equal((await invoicing.getArcaSettings('a')).status,'point_of_sale_shared');
  assert.equal((await invoicing.getInvoice('a',ids[1])).number,null);
  assert.equal(clean.calls.length,1);
});

test('si la inscripción cambia en ARCA, lo armado con la anterior queda para revisar',async()=>{
  await setup();
  const arca=fakeArca();
  const info=services(arca,{condition:'monotributo'});
  await invoicing.saveArcaSettings('a',SETTINGS,now);
  await invoicing.verifyArcaSettings('a',now);
  await activate();
  await invoicing.queueInvoices('a',now);
  const draft=(await invoicing.listInvoices('a',{status:['draft']}))[0];
  assert.equal(draft.letter,'C');
  // 31 días después ARCA dice que pasó a responsable inscripto.
  info.condition='responsable_inscripto';
  const later=new Date(now.getTime()+31*86_400_000);
  const settings=await invoicing.refreshTaxpayer('a',later);
  assert.equal(settings.ivaCondition,'responsable_inscripto');
  assert.match(settings.statusDetail,/responsable inscripto/);
  const stale=await invoicing.getInvoice('a',draft.id);
  assert.equal(stale.status,'needs_review');
  // Aprobarla no sirve: hay que descartarla y se arma de nuevo como B.
  assert.equal(await invoicing.approveInvoices('a',[draft.id],later),0);
  await invoicing.discardInvoice('a',draft.id);
  await invoicing.queueInvoices('a',later);
  const rebuilt=(await invoicing.listInvoices('a')).find(item=>item.externalOrderId===draft.externalOrderId);
  assert.equal(rebuilt.letter,'B');
});

test('rechazo, nota de crédito y permiso que falta',async()=>{
  await setup();
  const arca=fakeArca();
  services(arca,{condition:'monotributo'});
  await invoicing.saveArcaSettings('a',SETTINGS,now);
  await invoicing.verifyArcaSettings('a',now);
  await activate();
  await invoicing.queueInvoices('a',now);
  await invoicing.approveInvoices('a',(await invoicing.listInvoices('a',{status:['draft']})).map(item=>item.id),now);
  arca.state.rejectNext=true;
  assert.equal((await invoicing.processInvoiceQueue('a',now)).rejected,1);
  const rejected=(await invoicing.listInvoices('a',{status:['rejected']}))[0];
  assert.equal(rejected.number,null);
  assert.match(rejected.statusDetail,/10016/);
  assert.equal(rejected.voucherType,11);
  assert.equal(rejected.ivaCents,0);
  await invoicing.approveInvoices('a',[rejected.id],now);
  await invoicing.processInvoiceQueue('a',now);
  const authorized=await invoicing.listInvoices('a',{status:['authorized']});
  assert.equal(authorized.length,2);
  const note=await invoicing.createCreditNote('a',authorized[0].id,now);
  assert.equal(note.voucherType,13);
  assert.equal((await invoicing.createCreditNote('a',authorized[0].id,now)).id,note.id);
  await invoicing.processInvoiceQueue('a',now);
  const credit=await invoicing.getInvoice('a',note.id);
  assert.equal(credit.status,'authorized');
  assert.equal(credit.number,1);
  assert.deepEqual(arca.calls.at(-1).associated,{type:11,pointOfSale:5,number:authorized[0].number,cuit:'30719669081',date:authorized[0].invoiceDate});
  // Con 2 facturas aprobadas todavía no se puede pasar a automático (hacen falta 3).
  services(arca,{condition:'monotributo'});
  const second=await invoicing.saveArcaSettings('a',{...SETTINGS,mode:'auto'},now);
  assert.equal(second.autoBlocked,true);
  // Una tienda que todavía no delegó.
  services(fakeArca({delegated:false}),{condition:'monotributo'});
  assert.equal((await invoicing.verifyArcaSettings('a',now)).status,'delegation_missing');
  // Punto de venta que no existe en ARCA.
  services(fakeArca({points:[{number:2,kind:'CAE',blocked:false,closedAt:null}]}),{condition:'monotributo'});
  const missing=await invoicing.verifyArcaSettings('a',now);
  assert.equal(missing.status,'point_of_sale_missing');
  assert.match(missing.statusDetail,/Los activos son: 2/);
  invoicing.setArcaServices(null);
});

test('comprador con datos de empresa: no sale como B y se puede marcar como facturada aparte',async()=>{
  await setup();
  const arca=fakeArca();
  services(arca,{contacts:{'1002':{email:'compras@empresa.example',identification:'30-71966908-1',businessName:null}}});
  await invoicing.saveArcaSettings('a',SETTINGS,now);
  await invoicing.verifyArcaSettings('a',now);
  await activate();
  await invoicing.queueInvoices('a',now);
  const business=(await invoicing.listInvoices('a')).find(item=>item.externalOrderId==='1002');
  assert.equal(business.status,'needs_review');
  assert.match(business.statusDetail,/Factura A/);
  assert.equal(await invoicing.approveInvoices('a',[business.id],now),0);
  assert.equal(await invoicing.markInvoiceExternal('a',business.id,now),true);
  assert.equal((await invoicing.getInvoice('a',business.id)).status,'external');
  // Una tienda monotributista hace Factura C a cualquiera: no hace falta mirar al comprador.
  await setup();
  services(fakeArca(),{condition:'monotributo',contacts:{'1002':{email:null,identification:'30719669081',businessName:'Empresa SA'}}});
  await invoicing.saveArcaSettings('a',SETTINGS,now);
  await invoicing.verifyArcaSettings('a',now);
  await activate();
  await invoicing.queueInvoices('a',now);
  assert.equal((await invoicing.listInvoices('a')).find(item=>item.externalOrderId==='1002').status,'draft');
});

test('PDF y mail al comprador: una sola vez, con la factura adjunta',async()=>{
  const pg=await setup();
  await pg.query("UPDATE accounts SET store_name='Naturae Beauty' WHERE user_id='a'");
  const arca=fakeArca(),mails=[],uploads=[];
  let transient=true;
  services(arca,{mails,uploads,contacts:{'1001':{email:'ana@example.com',identification:null,businessName:null}},mailResult:()=>transient?{sent:false,reason:'not_configured'}:{sent:true,id:'re_1'}});
  await invoicing.saveArcaSettings('a',{...SETTINGS,channels:['tiendanube','mercadolibre'],grossIncomeId:'901-123456-7'},now);
  await invoicing.verifyArcaSettings('a',now);
  await activate();
  await invoicing.queueInvoices('a',now);
  const drafts=await invoicing.listInvoices('a',{status:['draft']});
  await invoicing.approveInvoices('a',drafts.map(item=>item.id),now);
  await invoicing.processInvoiceQueue('a',now);
  const authorized=await invoicing.listInvoices('a',{status:['authorized']});
  assert.equal(authorized.length,5);
  assert.deepEqual(authorized[0].issuer,{name:'IMPORTADORA SOLDOUT S.R.L.',cuit:'30719669081',address:'GORRITI 5000, PALERMO',condition:'responsable_inscripto',grossIncomeId:'901-123456-7',activityStart:'2020-03-01'});
  // Sin el servicio de mail configurado, queda para la próxima pasada.
  const first=await invoicing.sendInvoiceEmails('a',now);
  assert.equal(first.retry,1);
  // Las 3 de Mercado Libre se suben a la venta (ahí el comprador no tiene mail visible).
  assert.equal(first.sent,3);
  assert.deepEqual(uploads.map(item=>item.id).sort(),['2001','2002','2003']);
  assert.ok(uploads.every(item=>item.provider==='mercadolibre'&&/^Factura-B-00005-\d{8}\.pdf$/.test(item.filename)&&item.size<1_000_000));
  transient=false;
  const second=await invoicing.sendInvoiceEmails('a',now);
  assert.equal(second.sent,1);
  assert.deepEqual(await invoicing.sendInvoiceEmails('a',now),{sent:0,skipped:0,failed:0,retry:0});
  const sent=mails.at(-1);
  assert.equal(sent.to,'ana@example.com');
  assert.equal(sent.options.fromName,'Naturae Beauty');
  assert.equal(sent.options.replyTo,null);
  assert.match(sent.email.subject,/^\[PRUEBA\] Tu factura de Naturae Beauty · compra #1001$/);
  assert.match(sent.options.attachments[0].filename,/^Factura-B-00005-0000000\d\.pdf$/);
  assert.ok(sent.options.attachments[0].content.toString('latin1').startsWith('%PDF'));
  const byOrder=Object.fromEntries((await invoicing.listInvoices('a')).map(item=>[item.externalOrderId,item]));
  assert.equal(byOrder['1001'].emailStatus,'sent');
  assert.equal(byOrder['1002'].emailStatus,'no_email');
  assert.equal(byOrder['2001'].emailStatus,'uploaded');
  // La nota de crédito también se manda, con su factura asociada en el PDF.
  const note=await invoicing.createCreditNote('a',byOrder['1001'].id,now);
  await invoicing.processInvoiceQueue('a',now);
  await invoicing.sendInvoiceEmails('a',now);
  assert.match(mails.at(-1).email.subject,/Tu nota de crédito/);
  const document=await invoicing.invoicePdfFor('a',note.id);
  assert.equal(document.name,'Nota de crédito B 00005-00000001');
  assert.equal(document.filename,'Nota-de-credito-B-00005-00000001.pdf');
  // Un comprobante sin autorizar no tiene PDF, y otro vendedor no puede pedirlo.
  assert.equal(await invoicing.invoicePdfFor('a',byOrder['1005'].id),null);
  assert.equal(await invoicing.invoicePdfFor('b',note.id),null);
  invoicing.setArcaServices(null);
});

test('pantalla: resumen, tarea completa y reenvío del mail',async()=>{
  const pg=await setup();
  await pg.query("INSERT INTO integrations (user_id,provider,external_store_id,encrypted_access_token,token_iv,scopes,status,connected_at,updated_at) VALUES ('a','tiendanube','1','x','y','','connected','2026-08-01','2026-08-01')").catch(()=>pg.query("INSERT INTO integrations (user_id,provider,external_store_id,encrypted_access_token,token_iv,scopes,status,connected_at) VALUES ('a','tiendanube','1','x','y','','connected','2026-08-01')"));
  const arca=fakeArca(),mails=[];
  services(arca,{mails,contacts:{'1001':{email:'ana@example.com',identification:null,businessName:null}}});
  let view=await invoicing.invoicingView('a',now);
  assert.equal(view.settings,null);
  assert.equal(view.active,false);
  assert.deepEqual(view.connected,['tiendanube']);
  await invoicing.saveArcaSettings('a',SETTINGS,now);
  await invoicing.verifyArcaSettings('a',now);
  // Sin activar, la tarea completa no hace nada.
  assert.equal(await invoicing.runInvoicing('a',now),null);
  await invoicing.saveArcaSettings('a',{...SETTINGS,activate:true},now);
  const first=await invoicing.runInvoicing('a',now);
  assert.equal(first.queued.created,3);
  view=await invoicing.invoicingView('a',now);
  assert.equal(view.active,true);
  assert.deepEqual(view.summary,{monthCents:0,monthCount:0,drafts:2,review:1});
  await invoicing.approveInvoices('a',view.invoices.filter(item=>item.status==='draft').map(item=>item.id),now);
  const second=await invoicing.runInvoicing('a',now);
  assert.equal(second.issued.authorized,2);
  assert.equal(second.emails.sent,1);
  view=await invoicing.invoicingView('a',now);
  assert.equal(view.summary.monthCount,2);
  assert.equal(view.summary.monthCents,(86500+23500)*100);
  assert.equal(view.authorizedCount,2);
  const sent=view.invoices.find(item=>item.emailStatus==='sent');
  // Reenviar manda otro mail del mismo comprobante.
  assert.equal(await invoicing.resendInvoiceEmail('a',sent.id,new Date(now.getTime()+60_000)),true);
  assert.equal(mails.length,2);
  // Nota de crédito: la factura queda marcada y el mes descuenta el importe.
  await invoicing.createCreditNote('a',sent.id,now);
  await invoicing.runInvoicing('a',now);
  view=await invoicing.invoicingView('a',now);
  assert.equal(view.invoices.find(item=>item.id===sent.id).hasCreditNote,true);
  assert.equal(view.summary.monthCents,(86500+23500)*100-sent.totalCents);
  invoicing.setArcaServices(null);
});

test('Mercado Libre: compras de carrito, ventas sin confirmar y subida rechazada',async()=>{
  await setup();
  const arca=fakeArca(),uploads=[];
  services(arca,{carts:new Set(['2002']),unknown:new Set(['2003']),uploads,uploadResult:id=>id==='2001'?{ok:false,reason:'forbidden'}:{ok:true}});
  await invoicing.saveArcaSettings('a',{...SETTINGS,channels:['mercadolibre'],mode:'auto'},now);
  await invoicing.verifyArcaSettings('a',now);
  await activate();
  await invoicing.queueInvoices('a',now);
  const byOrder=Object.fromEntries((await invoicing.listInvoices('a')).map(item=>[item.externalOrderId,item]));
  assert.equal(byOrder['2002'].status,'needs_review');
  assert.match(byOrder['2002'].statusDetail,/carrito/);
  // Sin confirmar en Mercado Libre: se arma pero espera aprobación.
  assert.equal(byOrder['2003'].status,'draft');
  assert.match(byOrder['2003'].statusDetail,/No pudimos confirmar/);
  await invoicing.approveInvoices('a',[byOrder['2001'].id,byOrder['2003'].id],now);
  await invoicing.runInvoicing('a',now);
  const after=Object.fromEntries((await invoicing.listInvoices('a')).map(item=>[item.externalOrderId,item]));
  assert.equal(after['2001'].status,'authorized');
  assert.equal(after['2001'].emailStatus,'failed');
  assert.match(after['2001'].emailError,/permiso/);
  assert.equal(after['2003'].emailStatus,'uploaded');
  // La nota de crédito no se sube: Mercado Libre acepta un solo PDF por venta.
  await invoicing.createCreditNote('a',after['2003'].id,now);
  await invoicing.runInvoicing('a',now);
  const note=(await invoicing.listInvoices('a')).find(item=>item.kind==='nota_credito');
  assert.equal(note.emailStatus,'not_applicable');
  assert.equal(uploads.length,2);
  invoicing.setArcaServices(null);
});
