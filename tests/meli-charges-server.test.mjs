import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import ts from 'typescript';
import {createTestDatabase} from './helpers/postgres.mjs';
registerHooks({resolve(specifier,context,next){
  if(specifier==='next/server')return next('next/server.js',context);
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
},load(url,context,next){
  if(!url.startsWith('file:')||!url.endsWith('.ts'))return next(url,context);
  return {format:'module',shortCircuit:true,source:ts.transpileModule(readFileSync(fileURLToPath(url),'utf8'),{fileName:fileURLToPath(url),compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText};
}});
Object.assign(process.env,{TOKEN_ENCRYPTION_KEY:Buffer.alloc(32,9).toString('base64'),MELI_APP_ID:'fixture',MELI_APP_SECRET:'fixture-secret'});
const {setDatabase}=await import('../db/client.ts');
const {encryptToken}=await import('../lib/token-crypto.ts');
const {syncMeliCharges}=await import('../lib/meli-billing-sync.ts');
const {meliChargesExport,meliChargesView}=await import('../server/meli-charges-view.ts');
const {billingCategory,normalizeBillingEntry}=await import('../lib/meli-billing-data.ts');
const {chargesControl,meliChargesUsers}=await import('../db/meli-billing.ts');
const {saveMercadoLibreConnection}=await import('../db/mercadolibre.ts');
const {connectionsView}=await import('../server/connections-view.ts');
const {billingPace,rejectionReason}=await import('../lib/mercadolibre-sync.ts');
billingPace.gapMs=0;

const DAY=86400000,now=Date.now(),iso=value=>new Date(value).toISOString(),day=value=>iso(value).slice(0,10);
const month=offset=>{const date=new Date(now-3*3600000);return new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+offset,1)).toISOString().slice(0,10);};
const OPEN=month(1),CLOSED=month(0);
const charge=(id,name,amount,{order=null,shipping=null,type='CHARGE',bonus=null,currency='ARS'}={})=>({charge_info:{detail_id:id,transaction_detail:name,detail_sub_type:'X',detail_type:type,detail_amount:amount,creation_date_time:iso(now-5*DAY),charge_bonified_id:bonus,legal_document_number:'0011A1'},sales_info:order?[{order_id:order,payer_nickname:'COMPRADOR_PRIVADO'}]:[],shipping_info:shipping?{shipping_id:shipping}:null,currency_info:{currency_id:currency}});
const bills=[charge(1,'Cargo por venta',150,{order:11}),charge(2,'Cargo por Mercado Envíos',90,{order:11}),charge(3,'Cargo por venta',400,{order:12}),charge(4,'Campañas de publicidad - Product Ads',80),charge(5,'Cargo por almacenamiento en Full',25),charge(6,'Cargo por Mercado Envíos',10,{shipping:900}),charge(7,'Costo raro',5,{currency:'USD'}),...Array.from({length:160},(_,index)=>charge(100+index,'Cargo por venta',1,{order:5000+index}))];
const credits=[charge(900,'Anulación',50,{order:12,type:'BONUS',bonus:3})];

async function setup(connectedAt=iso(now-DAY)) {
  const {pg,driver}=await createTestDatabase();setDatabase(driver);
  await pg.query("INSERT INTO accounts (user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES ('a','a@example.invalid','Ana','Tienda',$1,$1,$1),('b','b@example.invalid','Beto','Otra',$1,$1,$1)",[iso(now-60*DAY)]);
  const token=await encryptToken(JSON.stringify({version:1,accessToken:'fixture-access',refreshToken:'fixture-refresh',expiresAt:now+3600000,sellerId:'999'}),process.env.TOKEN_ENCRYPTION_KEY);
  await pg.query("INSERT INTO integrations (user_id,provider,external_store_id,encrypted_access_token,token_iv,status,connected_at,updated_at) VALUES ('a','mercadolibre','999',$1,$2,'connected',$3,$3)",[token.encryptedToken,token.iv,connectedAt]);
  const order=(id,total,commission,shipping,extra={})=>pg.query("INSERT INTO orders (user_id,provider,external_order_id,total,source_created_at,status,payment_status,synced_at,source_commission_cost,source_shipping_cost) VALUES ('a','mercadolibre',$1,$2,$3,$4,$5,$3,$6,$7)",[id,total,extra.at||iso(now-2*3600000),extra.status||'open',extra.payment||'paid',commission,shipping]);
  return {pg,order};
}
function api(mode) {
  const seen=[];
  globalThis.fetch=async(input,options)=>{
    const url=new URL(String(input));seen.push(url.pathname+url.search);
    assert.equal(url.origin,'https://api.mercadolibre.com');assert.equal(options.headers.authorization,'Bearer fixture-access');
    if(mode.denied)return Response.json({code:'PA_UNAUTHORIZED_RESULT_FROM_POLICIES'},{status:403});
    if(url.pathname.endsWith('/monthly/periods'))return url.searchParams.get('group')==='MP'?Response.json({},{status:404}):Response.json({results:[
      {amount:760,unpaid_amount:760,period:{date_from:day(now-9*DAY),date_to:day(now+20*DAY)},key:OPEN,expiration_date:day(now+30*DAY),period_status:'OPEN'},
      {amount:900,unpaid_amount:0,period:{date_from:day(now-39*DAY),date_to:day(now-10*DAY)},key:CLOSED,expiration_date:day(now-DAY),period_status:'CLOSED'}]});
    if(url.pathname.endsWith('/summary/details')){if(mode.partial){mode.partial=false;return Response.json({},{status:206});}return Response.json({bill_includes:{total_amount:760,total_perceptions:30,charges:[{label:'Cargo por venta',amount:710,type:'CV'}],bonuses:[]},payment_collected:{operation_discount:700,total_payment:0,total_credit_note:0},errors:[]});}
    if(url.pathname.endsWith('/perceptions/summary'))return Response.json({summary:[{amount:30,tax_type:'IVA',regimen_tax_type_description:'Percepción IVA'}]});
    const rows=(url.pathname.includes(OPEN)?url.searchParams.get('document_type')==='BILL'?bills:credits:[]).filter(row=>row.charge_info.detail_id>Number(url.searchParams.get('from_id'))).slice(0,Number(url.searchParams.get('limit')));
    return Response.json({results:rows,last_id:rows.at(-1)?.charge_info.detail_id,errors:[]});
  };
  return seen;
}

test('the invoice, its charges and the check against each sale',async()=>{
  const {pg,order}=await setup(),mode={partial:true},seen=api(mode);
  await order('11',1000,150,90);await order('12',2000,300,100);await order('13',500,50,null);await order('14',900,90,10,{payment:'refunded'});await order('15',900,90,10,{status:'cancelled'});
  const before=await meliChargesView('a');
  assert.equal(before.connected,true);assert.equal(before.sync.due,true);assert.equal(before.invoice,null);
  assert.equal(before.keeps.now.orders,3);assert.equal(before.keeps.now.total,690);assert.equal(before.keeps.now.missing,1);assert.equal(before.keeps.now.ads,null);
  const cut=await syncMeliCharges('a');
  assert.equal(cut.error,'mercadolibre_partial_report');assert.ok(cut.retryAt>now);assert.equal((await meliChargesView('a')).sync.due,false);
  await pg.query("UPDATE sync_jobs SET state_json=jsonb_set(state_json::jsonb,'{retryAt}','0')::text WHERE provider='mercadolibre_invoices'");
  const done=await syncMeliCharges('a');
  assert.deepEqual([done.pending,done.error],[false,null]);
  const view=await meliChargesView('a');
  assert.equal(view.invoices.length,2);assert.equal(view.invoice.period,OPEN);assert.equal(view.invoice.complete,true);assert.equal(view.invoice.amount,76000);assert.equal(view.invoice.detail.perceptions[0].kind,'iva');
  assert.deepEqual(view.invoice.groups.map(row=>[row.category,row.charged,row.returned]),[['sales',71000,5000],['shipping',10000,0],['logistics',2500,0],['advertising',8000,0]]);
  assert.equal(view.invoice.otherCurrency,1);
  assert.deepEqual(view.invoice.loose,[{label:'Depósito de Full',category:'logistics',amount:2500,deducted:false},{label:'Publicidad',category:'advertising',amount:8000,deducted:false}],'un cargo con envío es de una venta');
  // La 11 coincide. En la 12 el envío todavía no vino en la factura: solo se compara la comisión.
  assert.equal(view.control.orders,2);assert.equal(view.control.different,1);assert.deepEqual(view.control.rows.map(row=>[row.orderId,row.ours,row.billed,row.diff]),[['12',300,350,50]]);
  assert.deepEqual((await meliChargesView('a',{order:'12'})).order.charges.map(row=>[row.name,row.amount,row.credit]),[['Cargo por venta',40000,false],['Anulación',5000,true]].sort((a,b)=>a[1]-b[1]).reverse());
  assert.deepEqual((await meliChargesView('a',{order:'99'})).order.charges,[]);
  const book=await meliChargesExport('a','ML',OPEN);assert.equal(book.charges.length,168);assert.equal(book.perceptions.length,2);assert.doesNotMatch(JSON.stringify(book),/COMPRADOR/);
  assert.equal((await meliChargesView('b')).connected,false);assert.deepEqual(await meliChargesExport('b','ML',OPEN),{charges:[],perceptions:[]});
  // Al día: no se vuelve a pedir.
  const count=seen.length;await syncMeliCharges('a');await syncMeliCharges('a',true);assert.equal(seen.length,count);
  assert.deepEqual(await meliChargesUsers(iso(now-6*3600000),10),[]);assert.deepEqual(await meliChargesUsers(iso(Date.now()+60000),10),['a']);
  // Mientras se relee, lo anterior se sigue viendo.
  await pg.query("UPDATE sync_jobs SET state_json=replace(state_json,(state_json::jsonb->>'completedAt'),$1) WHERE provider LIKE 'mercadolibre_%'",[iso(now-20*3600000)]);
  mode.denied=true;
  assert.equal((await syncMeliCharges('a')).error,'mercadolibre_permission_missing');
  const kept=await meliChargesView('a');assert.equal(kept.invoice.complete,true);assert.ok(kept.sync.updatedAt);assert.equal(kept.control.orders,2);
  await pg.close();
});

test('the period list is asked without paging and older periods are optional',async()=>{
  const row=offset=>({amount:0,unpaid_amount:0,period:{date_from:month(offset-1),date_to:month(offset)},key:month(offset),expiration_date:month(offset),period_status:'CLOSED'});
  for(const older of ['ok','rejected']) {
    const {pg}=await setup(),lists=[];
    globalThis.fetch=async input=>{
      const url=new URL(String(input));
      if(url.pathname.endsWith('/monthly/periods')) {
        const offset=url.searchParams.get('offset');lists.push([url.searchParams.get('group'),offset]);
        if(url.searchParams.get('group')==='MP')return Response.json({},{status:404});
        if(offset===null)return Response.json({results:[0,-1,-2,-3,-4,-5].map(row)});
        return offset==='6'&&older==='ok'?Response.json({results:[-5,-6,-7].map(row)}):Response.json({message:'invalid offset'},{status:400});
      }
      if(url.pathname.endsWith('/summary/details'))return Response.json({},{status:404});
      return Response.json({results:[],errors:[]});
    };
    const warn=console.warn,logged=[];console.warn=(...parts)=>logged.push(JSON.stringify(parts));
    try{assert.equal((await syncMeliCharges('a')).error,null);}finally{console.warn=warn;}
    assert.deepEqual(lists,[['ML',null],['ML','6'],['MP',null]]);
    assert.equal((await meliChargesView('a')).invoices.length,older==='ok'?8:6);
    assert.equal(logged.length,older==='ok'?0:1);if(older!=='ok')assert.match(logged[0],/invalid offset/);
    await pg.close();
  }
  assert.equal(rejectionReason('{"message":"user 672505876 ana@example.invalid bad limit 12"}'),'{"message":"user [n] [mail] bad limit 12"}');
});

test('five requests per minute: it stops, keeps its place and goes on a minute later',async()=>{
  const {pg}=await setup();let tokens=5,calls=[];
  globalThis.fetch=async input=>{
    const url=new URL(String(input));
    if(tokens--<=0)return Response.json({message:'Rate limit exceeded: 5 requests per minute. Available tokens: 0'},{status:429});
    calls.push(url.pathname+url.search);
    if(url.pathname.endsWith('/monthly/periods'))return url.searchParams.get('group')==='MP'?Response.json({},{status:404}):Response.json({results:[-1,20,50].map((ago,index)=>({amount:10,unpaid_amount:0,period:{date_from:day(now-(ago+30)*DAY),date_to:day(now-ago*DAY)},key:index?`${day(now-ago*DAY).slice(0,8)}01`:OPEN,expiration_date:'9999-12-31T00:00:00',period_status:index?'CLOSED':'OPEN'}))});
    if(url.pathname.endsWith('/summary/details'))return Response.json({bill_includes:{total_amount:10,total_perceptions:0,charges:[],bonuses:[]},payment_collected:{}});
    return Response.json({results:[],errors:[]});
  };
  let result=await syncMeliCharges('a'),turns=1;
  assert.equal(result.error,null,'no es una falla');assert.equal(result.pending,true);assert.ok(result.retryAt>Date.now()+55_000&&result.retryAt<=Date.now()+90_000);
  assert.equal((await meliChargesView('a')).invoice.expiresAt,null,'una factura abierta no tiene vencimiento');
  while(result.pending&&turns<6){tokens=5;turns++;await pg.query("UPDATE sync_jobs SET state_json=jsonb_set(state_json::jsonb,'{retryAt}','0')::text WHERE provider LIKE 'mercadolibre_%'");result=await syncMeliCharges('a');}
  assert.equal(result.pending,false);assert.equal(turns,3);assert.equal(new Set(calls).size,calls.length,'no repite pedidos');assert.equal(calls.some(path=>path.includes('perceptions')),false);
  await pg.close();
});

test('a period without its summary never holds back its charges nor the other periods',async()=>{
  const {pg}=await setup();const CLOSED=day(now-20*DAY).slice(0,8)+'01',read=[];let broken=true;
  globalThis.fetch=async input=>{
    const url=new URL(String(input)),key=url.pathname.split('/')[5];
    if(url.pathname.endsWith('/monthly/periods'))return url.searchParams.get('group')==='MP'?Response.json({},{status:404}):Response.json({results:[
      {amount:10,unpaid_amount:10,period:{date_from:day(now-9*DAY),date_to:day(now+20*DAY)},key:OPEN,expiration_date:'9999-12-31T00:00:00',period_status:'OPEN'},
      {amount:20,unpaid_amount:0,period:{date_from:day(now-40*DAY),date_to:day(now-10*DAY)},key:CLOSED,expiration_date:day(now-5*DAY),period_status:'CLOSED'}]});
    if(url.pathname.endsWith('/summary/details')){read.push(key);return broken&&key===OPEN?Response.json({message:'Http status error with code 429'},{status:400}):Response.json({bill_includes:{total_amount:20,total_perceptions:0,charges:[],bonuses:[]},payment_collected:{}});}
    if(url.pathname.endsWith('/perceptions/summary'))return Response.json({summary:[]});
    return Response.json({results:[],errors:[]});
  };
  const wake=()=>pg.query("UPDATE sync_jobs SET state_json=jsonb_set(state_json::jsonb,'{retryAt}','0')::text WHERE provider='mercadolibre_invoices'");
  let first;
  for(let turn=0;turn<2;turn++){first=await syncMeliCharges('a');assert.equal(first.error,null);assert.ok(first.retryAt<=Date.now()+90_000,'saturado: espera un minuto y repite');await wake();}
  first=await syncMeliCharges('a');
  assert.equal(first.pending,true);assert.equal(first.error,'mercadolibre_billing_busy');assert.ok(first.retryAt>Date.now()+10*60_000,'se vuelve a pedir más tarde, sin insistir');
  assert.ok(read.includes(CLOSED),'el otro período se lee igual');
  const rows=(await pg.query('SELECT period,detail_at FROM meli_invoices ORDER BY period')).rows;
  assert.equal(rows.find(row=>row.period===CLOSED).detail_at!==null,true);assert.equal(rows.find(row=>row.period===OPEN).detail_at,null);
  assert.equal((await meliChargesView('a',{group:'ML',period:OPEN})).invoice.complete,true,'sus cargos uno por uno ya están');
  await wake();read.length=0;await syncMeliCharges('a');assert.ok(read.every(key=>key===OPEN),'solo se repite lo que falta');
  let last,turns=1;do{await wake();last=await syncMeliCharges('a');turns++;}while(last.pending&&turns<30);
  assert.equal(last.pending,false,'si nunca llega, espera a la próxima lectura');assert.ok(turns<=13,String(turns));
  broken=false;await pg.close();
});

test('without the billing permission it says so and tries again after reconnecting',async()=>{
  const {pg,order}=await setup('2026-10-11T12:00:00.000Z'),mode={denied:true},seen=api(mode);
  await order('11',1000,150,90);
  assert.deepEqual(await meliChargesUsers(iso(now),10),['a']);
  assert.equal((await syncMeliCharges('a')).error,'mercadolibre_permission_missing');
  const view=await meliChargesView('a');
  assert.equal(view.sync.permission,'reconnect');assert.equal(view.sync.due,false);assert.equal(view.keeps.now.total,240,'lo de cada venta se ve igual');
  assert.deepEqual(await meliChargesUsers(iso(Date.now()+1000),10),[]);
  const count=seen.length;await syncMeliCharges('a');await syncMeliCharges('a',true);assert.equal(seen.length,count,'sin insistir');
  const missed=async()=>(await connectionsView('a')).facts.find(fact=>fact.key==='mercadolibre').missed;
  assert.equal((await missed()).count,1,'la venta entró sin aviso');
  // «Volver a conectar» de verdad: cuenta como conexión nueva, no conserva la fecha de la primera.
  mode.denied=false;await new Promise(done=>setTimeout(done,5));
  const token=await encryptToken(JSON.stringify({version:1,accessToken:'fixture-access',refreshToken:'fixture-refresh',expiresAt:now+3600000,sellerId:'999'}),process.env.TOKEN_ENCRYPTION_KEY);
  assert.equal(await saveMercadoLibreConnection({userId:'a',sellerId:'555',encryptedToken:token.encryptedToken,iv:token.iv,scopes:'read'}),false,'otra cuenta de Mercado Libre no entra');
  assert.equal((await missed()).count,1,'y no cambia nada');
  assert.equal(await saveMercadoLibreConnection({userId:'a',sellerId:'999',encryptedToken:token.encryptedToken,iv:token.iv,scopes:'read'}),true);
  assert.equal(await missed(),null,'al reconectar se va el aviso de ventas sin aviso');
  assert.equal((await meliChargesView('a')).sync.due,true);assert.deepEqual(await meliChargesUsers(iso(Date.now()+1000),10),['a']);
  assert.equal((await syncMeliCharges('a')).error,null);assert.equal((await meliChargesView('a')).sync.permission,null);
  await pg.close();
});

test('the check leaves out what the buyer paid for shipping, and never accuses without knowing it',async()=>{
  const {pg,order}=await setup(),ready=[{g:'ML',p:CLOSED,v:'g'}];
  let id=0;
  const bill=(orderId,name,cents,buyer)=>pg.query("INSERT INTO meli_billing_entries (user_id,seller_id,period,billing_group,detail_id,generation,name,code,direction,amount_cents,currency,created_at,order_ids,entry_json,imported_at) VALUES ('a','999',$1,'ML',$2,'g',$3,'X','charge',$4,'ARS',$5,$6,$7,$5)",[CLOSED,String(++id),name,cents,iso(now),JSON.stringify([orderId]),JSON.stringify(buyer===undefined?{}:{buyerShippingCents:buyer})]);
  // 21: el comprador pagó $ 4.460 del envío. 22: igual, pero no lo sabemos. 23: cobro de más real. 24: comisión de más y envío sin saber.
  for(const [name,buyer] of [['21',446000],['22',undefined],['23',0],['24',undefined]]) {
    await order(name,51000,name==='24'?7000:12393,7470);
    await bill(name,'Cargo por vender',790500,buyer);await bill(name,'Costo por ofrecer cuotas',448800,buyer);await bill(name,'Cargo por envíos de Mercado Libre',1193000,buyer);
  }
  await order('25',29930,7519.5,0);await bill('25','Cargo por vender',448950);await bill('25','Costo por unidad vendida',303000);
  const names=['Cargo por vender','Costo por ofrecer cuotas','Cargo por envíos de Mercado Libre','Costo por unidad vendida'];
  assert.equal(normalizeBillingEntry({charge_info:{detail_id:1,detail_type:'CHARGE',detail_amount:10},currency_info:{currency_id:'ARS'},shipping_info:{shipping_id:5,receiver_shipping_cost:4.5}},'BILL').buyerShippingCents,450);
  assert.deepEqual(names.map(billingCategory),['sales','financing','shipping','sales']);
  const control=await chargesControl('a','999',ready,{fees:[names[0],names[1],names[3]],shipping:[names[2]]});
  assert.equal(control.orders,4);assert.deepEqual(control.rows.map(row=>[row.orderId,row.ours,row.billed]),[['24',7000,12393],['23',19863,24323]]);
  await pg.close();
});
