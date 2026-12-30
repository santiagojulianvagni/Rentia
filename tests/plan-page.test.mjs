import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createTestDatabase} from './helpers/postgres.mjs';

// Plan y facturación: la estimación del mes, la recomendación, en qué quedó cada pago, la factura y el pedido de Enterprise.
const ts=(await import('typescript')).default;
registerHooks({resolve(specifier,context,next){
  if(specifier.endsWith('server/http/route')){const handler=JSON.stringify(new URL('../server/http/handler.ts',import.meta.url).href);return {url:'data:text/javascript,'+encodeURIComponent(`import {createRoute} from ${handler};export {HttpError,validate} from ${handler};export const route=createRoute({getUser:async()=>({id:'s',role:'owner',email:'s@b.com'}),canManage:()=>globalThis.manages!==false,publicOrigin:()=>'https://www.rentiaapp.com',logError:entry=>console.error(entry)});`),shortCircuit:true};}
  if(specifier.endsWith('server/team-permissions'))return {url:'data:text/javascript,'+encodeURIComponent('export const canEditArea=async()=>globalThis.manages!==false;'),shortCircuit:true};
  if(specifier.endsWith('server/rentia-owner'))return {url:'data:text/javascript,'+encodeURIComponent('export const rentiaOwner=async()=>globalThis.boss;'),shortCircuit:true};
  if(specifier==='next/server')return next('next/server.js',context);
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
},load(url,context,next){
  if(!url.startsWith('file:')||!url.endsWith('.ts'))return next(url,context);
  return {format:'module',shortCircuit:true,source:ts.transpileModule(readFileSync(fileURLToPath(url),'utf8'),{fileName:fileURLToPath(url),compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText};
}});
const {setDatabase}=await import('../db/client.ts');
const {planUsage,recommendedForUsage,planMonths,finishedMonths,monthsBefore}=await import('../lib/plan-usage.ts');
const {paymentState,nextCharge,parseBillingProfile,planLosses,GRACE_TEXT_DAYS}=await import('../lib/plan-billing.ts');
const {sentEmails,emailName,EMAIL_NAMES}=await import('../lib/email/names.ts');
const {GRACE_DAYS}=await import('../lib/mercadopago.ts');
const {RENTIA_PLANS,getPlan}=await import('../lib/plans.ts');
const page=await import('../db/plan-page.ts');
const month=(m,sales,skipped=0)=>({month:m,sales,skipped});

test('the first days of the month do not exaggerate the estimate',()=>{
  const day1=new Date('2027-01-01T15:00:00Z'),history=[month('2026-10',28),month('2026-11',30),month('2026-12',26)];
  // Cinco ventas el día 1: antes daba 155 y recomendaba un plan más caro.
  const usage=planUsage(5,100,day1,history);
  assert.equal(usage.known,true);assert.ok(usage.projected>=30&&usage.projected<=36,`${usage.projected}`);assert.equal(usage.state,'ok');
  assert.equal(recommendedForUsage(RENTIA_PLANS,5,0,day1,history).plan.id,'free');
  // Sin historia no se inventa un número.
  const blind=planUsage(5,100,day1);
  assert.deepEqual([blind.known,blind.projected,blind.state],[false,5,'ok']);
  // Desde el día 7, con lo vendido en el mes alcanza.
  assert.equal(planUsage(70,100,new Date('2027-01-07T15:00:00Z')).projected,310);
});

test('the recommendation also looks at the last finished months and warns about the best one',()=>{
  const now=new Date('2026-12-15T15:00:00Z');
  const advice=recommendedForUsage(RENTIA_PLANS,40,0,now,[month('2026-06',2000),month('2026-09',90),month('2026-10',300),month('2026-11',150,200)]);
  assert.deepEqual([advice.need,advice.low,advice.high,advice.finished],[300,90,350,3]);
  assert.equal(advice.plan.id,RENTIA_PLANS.find(plan=>plan.orders===null||plan.orders>=300).id);
  assert.deepEqual(advice.peak,{month:'2026-06',sales:2000});
  // Un pico aislado no empuja a un plan más caro; dos meses altos, o este que se pasa, sí.
  const spike=[month('2026-09',1120),month('2026-10',760),month('2026-11',810)];
  assert.equal(recommendedForUsage(RENTIA_PLANS,350,0,now,spike).plan.id,'growth');
  assert.equal(recommendedForUsage(RENTIA_PLANS,600,0,now,spike).plan.id,'pro');
  assert.equal(recommendedForUsage(RENTIA_PLANS,350,0,now,[spike[0],spike[1],month('2026-11',1200)]).plan.id,'pro');
  assert.equal(recommendedForUsage(RENTIA_PLANS,40,0,now,[month('2026-11',90)]).peak,null);
  assert.equal(monthsBefore('2026-01',1),'2025-12');
  // Un mes sin ventas en el medio cuenta como 0; los anteriores a la primera venta no aparecen.
  assert.deepEqual(finishedMonths([month('2026-09',4),month('2026-11',6)],now).map(row=>row.sales),[4,0,6]);
  assert.deepEqual(planMonths([month('2026-11',6)],now).map(row=>row.month),['2026-11','2026-12']);
});

test('every payment says how it ended and when the next one is',()=>{
  const paid={status:'approved',amount:24825,refunded:0,refunding:0};
  assert.equal(paymentState(paid),'paid');
  assert.equal(paymentState({...paid,refunded:24825}),'refunded');
  assert.equal(paymentState({...paid,status:'refunded'}),'refunded');
  assert.equal(paymentState({...paid,refunded:1000}),'partial');
  assert.equal(paymentState({...paid,refunding:24825}),'refunding');
  assert.equal(paymentState({...paid,status:'rejected'}),'rejected');
  assert.equal(paymentState({...paid,status:'charged_back'}),'disputed');
  assert.equal(paymentState({...paid,status:'in_process'}),'pending');
  const active={status:'active',providerStatus:'authorized',currentPeriodEnd:'2027-01-26',providerAmount:24825,billingCycle:'monthly'};
  assert.deepEqual(nextCharge(active),{date:'2027-01-26',amount:24825,annual:false});
  assert.equal(nextCharge({...active,cancelAtPeriodEnd:true}),null);assert.equal(nextCharge({...active,complimentary:true}),null);assert.equal(nextCharge({...active,status:'past_due'}),null);
  assert.deepEqual(nextCharge({...active,providerStatus:'cancelled',cancelAtPeriodEnd:true,scheduledPlanId:'starter',scheduledAmount:9000,scheduledBillingCycle:'annual'}),{date:'2027-01-26',amount:9000,annual:true});
  // Lo que la pantalla promete es lo que hace el sistema.
  assert.equal(GRACE_TEXT_DAYS,GRACE_DAYS);
});

test('billing data and what is lost with a smaller plan',()=>{
  const good={name:' Ana  Pérez ',cuit:'20-12345678-6',condition:'monotributo',address:'Calle 1'};
  assert.deepEqual(parseBillingProfile(good),{profile:{name:'Ana Pérez',cuit:'20123456786',condition:'monotributo',address:'Calle 1'},problem:null});
  assert.equal(parseBillingProfile({...good,cuit:'20-12345678-9'}).problem,'cuit');
  assert.equal(parseBillingProfile({...good,name:'A'}).problem,'name');
  assert.equal(parseBillingProfile({...good,condition:'no_se'}).problem,'condition');
  const losses=planLosses(getPlan('pro'),getPlan('free'),{people:4,usualSales:350});
  assert.deepEqual([losses.people,losses.sales],[{now:4,fit:getPlan('free').users},{usual:350,fit:getPlan('free').orders}]);
  assert.equal(losses.history,getPlan('free').historyMonths);
  assert.deepEqual(planLosses(getPlan('free'),getPlan('pro'),{people:null,usualSales:null}),{people:null,sales:null,history:null});
});

test('the mail list uses clear names, joins repeated ones and skips the copies to the team',()=>{
  const row=(kind,ref,sent_at,status='sent')=>({kind,ref,status,sent_at,created_at:sent_at});
  const list=sentEmails([row('store_ship_today','1','2026-12-27T12:00:05Z'),row('store_ship_today','2','2026-12-27T12:00:40Z'),row('weekly_summary','x@user_1','2026-12-27T11:00:00Z'),row('welcome','w','2026-12-26T11:00:00Z'),row('payment_failed','p','2026-12-26T10:00:00Z','failed')]);
  assert.deepEqual(list.map(item=>item.kind),['store_ship_today','welcome']);
  assert.equal(emailName('store_ship_today'),'Ventas para despachar hoy');assert.equal(emailName('algo_nuevo'),'Aviso de tu tienda');
  // Todos los mails que manda la app tienen nombre: ninguno puede mostrarse con su código.
  const sources=['lib/notifications.ts','server/invoicing-daily.ts'].map(file=>readFileSync(new URL(`../${file}`,import.meta.url),'utf8')).join('\n');
  for(const [,kind] of sources.matchAll(/(?:notify\([^,()]+,|claimEmail\([^,()]+,\s*)'([a-z_]+)'/g))if(kind!=='arca_permission_waiting')assert.ok(EMAIL_NAMES[kind],kind);
});

test('invoices, billing data and the Enterprise request, end to end',async()=>{
  const {pg,driver}=await createTestDatabase();setDatabase(driver);
  const account=id=>pg.query(`INSERT INTO accounts (user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES ('${id}','${id}@b.com','Ana','Tienda','2026-01-01','2026-01-01','2026-01-01')`);
  await account('s');await account('otra');
  await pg.query("INSERT INTO subscription_payments (user_id,provider,preapproval_id,provider_payment_id,mp_payment_id,amount,currency,status,paid_at,created_at) VALUES ('s','mercadopago','pre','p1','m1',24825,'ARS','approved','2026-12-26T12:00:00Z','2026-12-26T12:00:00Z')");
  const origin='https://www.rentiaapp.com',request=(path,method='GET',body)=>new Request(origin+path,method==='GET'?{}:{method,headers:{'content-type':'application/json',origin},body:JSON.stringify(body)});
  const data=await import('../app/api/subscription/billing-data/route.ts'),download=await import('../app/api/subscription/invoice/route.ts'),ask=await import('../app/api/subscription/enterprise/route.ts'),admin=await import('../app/api/admin/invoice/route.ts');

  // Los datos para la factura.
  assert.equal((await page.getBillingProfile('s')).saved,false);
  const bad=await data.PUT(request('/api/subscription/billing-data','PUT',{name:'Ana Pérez',cuit:'1',condition:'monotributo'}));
  assert.deepEqual([bad.status,(await bad.json()).error],[400,'invalid_cuit']);
  assert.equal((await data.PUT(request('/api/subscription/billing-data','PUT',{name:'Ana Pérez',cuit:'20-12345678-6',condition:'monotributo',address:''}))).status,200);
  assert.deepEqual(await page.getBillingProfile('s'),{profile:{name:'Ana Pérez',cuit:'20123456786',condition:'monotributo',address:''},saved:true});

  // La factura: solo la sube un dueño de Rentia, tiene que ser un PDF y solo la baja la tienda de ese pago.
  const pdf=Buffer.from('%PDF-1.4 prueba').toString('base64'),upload={action:'upload',userId:'s',paymentId:'p1',kind:'factura',fileName:'Factura Nº 1.pdf',content:pdf};
  globalThis.boss=null;assert.equal((await admin.POST(request('/api/admin/invoice','POST',upload))).status,403);
  assert.equal((await admin.GET(request('/api/admin/invoice?tienda=s&pago=p1&tipo=factura'))).status,403);
  globalThis.boss='jefe@b.com';
  assert.equal((await admin.POST(request('/api/admin/invoice','POST',{...upload,content:Buffer.from('<html>no soy un pdf').toString('base64')}))).status,400);
  assert.equal((await admin.POST(request('/api/admin/invoice','POST',{...upload,userId:'otra'}))).status,404);
  assert.equal((await admin.POST(new Request(origin+'/api/admin/invoice',{method:'POST',headers:{'content-type':'application/json',origin:'https://mala.com'},body:JSON.stringify(upload)}))).status,403);
  assert.equal((await admin.POST(request('/api/admin/invoice','POST',upload))).status,200);
  assert.deepEqual((await page.listPlanPayments('s')).map(item=>[item.id,item.invoices,item.refunded]),[['p1',['factura'],0]]);
  const file=await download.GET(request('/api/subscription/invoice?pago=p1&tipo=factura'));
  assert.deepEqual([file.status,file.headers.get('content-type'),await file.text()],[200,'application/pdf','%PDF-1.4 prueba']);
  assert.match(file.headers.get('content-disposition'),/^attachment; filename="[\w.-]+\.pdf"$/);
  assert.equal((await download.GET(request('/api/subscription/invoice?pago=p1&tipo=nota_credito'))).status,404);
  assert.equal(await page.getInvoiceFile('otra','p1','factura'),null);
  globalThis.manages=false;assert.equal((await download.GET(request('/api/subscription/invoice?pago=p1&tipo=factura'))).status,403);globalThis.manages=true;

  // El pedido de Enterprise queda en la administración hasta que se lo marca.
  const asked=await ask.POST(request('/api/subscription/enterprise','POST',{phone:'11 5555',message:'Vendemos mucho'}));
  assert.equal(asked.status,200);const {enterpriseAskedAt}=await asked.json();
  assert.equal(await page.openPlanRequest('s'),enterpriseAskedAt);
  assert.deepEqual((await page.listPlanRequests()).map(item=>[item.user_id,item.phone,item.message]),[['s','11 5555','Vendemos mucho']]);
  assert.equal((await admin.POST(request('/api/admin/invoice','POST',{action:'contacted',userId:'s'}))).status,200);
  assert.equal(await page.openPlanRequest('s'),null);
  assert.equal((await admin.POST(request('/api/admin/invoice','POST',{action:'remove',userId:'s',paymentId:'p1',kind:'factura'}))).status,200);
  assert.deepEqual((await page.listPlanPayments('s'))[0].invoices,[]);
  await pg.close();
});

test('a refunded payment and the sales of each month come from the database',async()=>{
  const {pg,driver}=await createTestDatabase();setDatabase(driver);
  await pg.query("INSERT INTO accounts (user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES ('s','s@b.com','Ana','Tienda','2026-01-01','2026-01-01','2026-01-01')");
  let id=0;const order=(created,status='paid',payment='paid',provider='tiendanube')=>pg.query("INSERT INTO orders (user_id,provider,external_order_id,order_number,status,payment_status,total,subtotal,discount,source_created_at,synced_at) VALUES ('s',$1,$2,$2,$3,$4,1000,1000,0,$5,'2026-12-15')",[provider,String(++id),status,payment,created]);
  await order('2026-11-10T15:00:00Z');await order('2026-11-11T15:00:00Z');
  // Las 23 h del 30 de noviembre en Argentina ya es diciembre en hora universal: cuenta en noviembre.
  await order('2026-12-01T02:00:00Z');
  await order('2026-12-05T15:00:00Z');await order('2026-12-05T15:00:00Z','cancelled');await order('2026-12-05T15:00:00Z','paid','refunded');await order('2026-12-05T15:00:00Z','paid','paid','directa_local');
  await pg.query("INSERT INTO skipped_orders (user_id,provider,external_order_id,source_created_at,skipped_at) VALUES ('s','tiendanube','900','2026-12-20T15:00:00Z','2026-12-20')");
  assert.deepEqual(await page.monthlyPlanSales('s','2026-01'),[month('2026-11',3),month('2026-12',1,1)]);
  assert.deepEqual(await page.monthlyPlanSales('s','2026-12'),[month('2026-12',1,1)]);
  const pay=(payment,paid)=>pg.query("INSERT INTO subscription_payments (user_id,provider,preapproval_id,provider_payment_id,mp_payment_id,amount,currency,status,paid_at,created_at) VALUES ('s','mercadopago','pre',$1,$2,24825,'ARS','approved',$3,$3)",[payment,'m'+payment,paid]);
  await pay('1','2026-10-01');await pay('2','2026-11-01');await pay('3','2026-12-01');
  const refund=(payment,amount,status,resolved)=>pg.query("INSERT INTO billing_refunds (user_id,provider,reason,mp_payment_id,paid_amount,refund_amount,currency,status,created_at,resolved_at) VALUES ('s','mercadopago','withdrawal',$1,24825,$2,'ARS',$3,'2026-12-02',$4)",['m'+payment,amount,status,resolved]);
  await refund('3',24825,'done','2026-12-03');await refund('2',10000,'pending',null);
  assert.deepEqual((await page.listPlanPayments('s')).map(item=>[item.id,paymentState(item)]),[['3','refunded'],['2','refunding'],['1','paid']]);
  await pg.query("INSERT INTO email_log (user_id,kind,ref,status,created_at,sent_at) VALUES ('s','welcome','w','sent','2026-12-01','2026-12-01'),('s','invoice','9','sent','2026-12-01','2026-12-01')");
  assert.deepEqual((await page.listOwnerEmails('s')).map(item=>item.kind),['welcome']);
  await pg.close();
});
