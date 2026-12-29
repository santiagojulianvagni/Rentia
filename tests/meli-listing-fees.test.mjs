import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createTestDatabase} from './helpers/postgres.mjs';

// Publicaciones de Mercado Libre: tarifa de cada una (para avisar si Mercado Libre la cambia),
// Clásica ↔ Premium en el simulador, "Avisame" y el motivo de los reclamos. Los .ts se
// transpilan como en meli-dispatch (la sincronización usa propiedades en el constructor).
const ts=(await import('typescript')).default;
registerHooks({resolve(specifier,context,next){
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
},load(url,context,next){
  if(!url.startsWith('file:')||!url.endsWith('.ts'))return next(url,context);
  const source=readFileSync(fileURLToPath(url),'utf8');
  return {format:'module',shortCircuit:true,source:ts.transpileModule(source,{fileName:fileURLToPath(url),compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText};
}});
Object.assign(process.env,{MELI_APP_ID:'12345',MELI_APP_SECRET:'synthetic',TOKEN_ENCRYPTION_KEY:process.env.TOKEN_ENCRYPTION_KEY||Buffer.alloc(32,7).toString('base64'),RENTIA_PUBLIC_ORIGIN:'https://rentia.example.invalid'});
const fees=await import('../lib/meli-listing-fees.ts');
const {setDatabase}=await import('../db/client.ts');
const meliDb=await import('../db/mercadolibre.ts');
const reputation=await import('../lib/meli-reputation.ts');
const {normalizeMeliClaims,readMeliPostSale}=await import('../lib/meli-post-sale.ts');

const row=(values={})=>({item_id:'MLA1',listing_type:'gold_pro',category_id:'MLA1234',price:34999,fee_rate:27,fee_checked_at:'2026-12-14T09:00:00Z',previous_fee_rate:null,fee_changed_at:null,notify:false,last_state:null,state_at:null,...values});
const seen=(values={})=>({item:'MLA1',listingType:'gold_pro',categoryId:'MLA1234',price:34999,percentage:27,...values});

test('a fee change is only Mercado Libre changing the % for the same listing type and category',()=>{
  const now='2026-12-15T09:00:00Z';
  // Primera vez: se anota, sin cambio.
  assert.deepEqual(fees.nextFeeRecord(null,seen(),now),{listing_type:'gold_pro',category_id:'MLA1234',price:34999,fee_rate:27,fee_checked_at:now,previous_fee_rate:null,fee_changed_at:null,changed:false});
  // Igual (o una diferencia de redondeo): sin cambio, pero queda la fecha de la consulta.
  assert.equal(fees.nextFeeRecord(row(),seen({percentage:27.04}),now).changed,false);
  assert.equal(fees.nextFeeRecord(row(),seen(),now).fee_checked_at,now);
  // Subió de 27 % a 28,4 %: cambio, con el anterior y la fecha.
  const up=fees.nextFeeRecord(row(),seen({percentage:28.4}),now);
  assert.deepEqual([up.changed,up.previous_fee_rate,up.fee_rate,up.fee_changed_at],[true,27,28.4,now]);
  // Un cambio anterior se conserva mientras la tarifa siga igual.
  const kept=fees.nextFeeRecord(row({fee_rate:28.4,previous_fee_rate:27,fee_changed_at:now}),seen({percentage:28.4}),'2026-12-16T09:00:00Z');
  assert.deepEqual([kept.changed,kept.previous_fee_rate,kept.fee_changed_at],[false,27,now]);
  // La tienda la pasó a Clásica (o cambió de categoría): no es un cambio de Mercado Libre y se borra el aviso.
  const swapped=fees.nextFeeRecord(row({previous_fee_rate:25,fee_changed_at:now}),seen({listingType:'gold_special',percentage:14.5}),now);
  assert.deepEqual([swapped.changed,swapped.previous_fee_rate,swapped.fee_changed_at,swapped.fee_rate],[false,null,null,14.5]);
  assert.equal(fees.nextFeeRecord(row(),seen({categoryId:'MLA999',percentage:30}),now).changed,false);
  // Sin % en la respuesta: queda la tarifa anterior.
  const unknown=fees.nextFeeRecord(row(),seen({percentage:null}),now);
  assert.deepEqual([unknown.fee_rate,unknown.fee_checked_at,unknown.changed],[27,'2026-12-14T09:00:00Z',false]);
});

test('what a fee change costs per sale, and when it is still recent',()=>{
  // Mockup: Premium en Belleza de 27 % a 28,4 % con «Pack X10» a $ 34.999 → $ 490 menos por venta.
  const change=row({fee_rate:28.4,previous_fee_rate:27,fee_changed_at:'2026-12-15T09:00:00Z'});
  assert.ok(Math.abs(fees.feeChangePerSale(change)-(-489.986))<1e-6);
  assert.equal(Math.round(-fees.feeChangePerSale(change)),490);
  assert.ok(fees.feeChangePerSale({...change,fee_rate:25})>0,'a lower fee leaves more');
  assert.equal(fees.feeChangePerSale({...change,previous_fee_rate:null}),0);
  assert.equal(fees.recentFeeChange(change,Date.parse('2026-12-20T00:00:00Z')),true);
  assert.equal(fees.recentFeeChange(change,Date.parse('2027-01-20T00:00:00Z')),false,'after 30 days the panel stops showing it');
  assert.equal(fees.feePct(28.4),'28,4 %');
  assert.deepEqual([fees.listingTypeShort('gold_special'),fees.listingTypeShort('gold_pro'),fees.listingTypeShort('x')],['Clásica','Premium',null]);
  assert.deepEqual([fees.otherListingType('gold_special'),fees.otherListingType('gold_pro'),fees.otherListingType('free')],['gold_pro','gold_special',null]);
});

test('"Avisame" fires when a listing goes from making money (or at the limit) to losing it',()=>{
  const previous=new Map([['A','gana'],['B','limite'],['C','pierde'],['D',null],['E','gana']]);
  const result=fees.losingTransitions(previous,[{id:'A',state:'pierde'},{id:'B',state:'pierde'},{id:'C',state:'pierde'},{id:'D',state:'pierde'},{id:'E',state:'incompleto'},{id:'F',state:'gana'}]);
  assert.deepEqual(result.started,['A','B'],'already losing or first time: no alert');
  assert.deepEqual(result.states,[{id:'A',state:'pierde'},{id:'B',state:'pierde'},{id:'D',state:'pierde'},{id:'F',state:'gana'}],'"faltan datos" keeps the last known state');
  assert.equal(fees.watches([{item_id:'A',notify:true}],'A'),true);
  assert.equal(fees.watches([{item_id:'A',notify:true}],'B'),false);
  assert.equal(fees.watches([{item_id:'*',notify:true}],'B'),true,'"*" watches every listing');
  assert.equal(fees.watches([{item_id:'*',notify:false},{item_id:'B',notify:false}],'B'),false);
});

test('fees, "Avisame" and states are stored per store and listing',async()=>{
  const {pg,driver}=await createTestDatabase();setDatabase(driver);
  for(const user of ['s','t'])await pg.query("INSERT INTO accounts (user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES ($1,$1||'@example.invalid','Ana','Casa','2026-11-01','2026-11-01','2026-11-01')",[user]);
  await meliDb.saveMeliListingFee('s',seen(),'2026-12-14T09:00:00Z');
  const changed=await meliDb.saveMeliListingFee('s',seen({percentage:28.4}),'2026-12-15T09:00:00Z');
  assert.equal(changed.changed,true);
  await meliDb.setMeliListingNotify('s','MLA1',true);
  await meliDb.setMeliListingNotify('s','*',true);
  await meliDb.setMeliListingNotify('s','*',false);
  await meliDb.saveMeliListingStates('s',[{id:'MLA1',state:'gana'}],'2026-12-15T09:00:00Z');
  // Prender "Avisame" no pisa la tarifa guardada, y otra tienda no ve nada.
  const rows=await meliDb.getMeliListingFees('s');
  assert.deepEqual(rows.map(item=>[item.item_id,item.notify,item.fee_rate,item.previous_fee_rate,item.last_state]),[['*',false,null,null,null],['MLA1',true,28.4,27,'gana']]);
  assert.deepEqual(await meliDb.getMeliListingFees('t'),[]);
  // A revisar: las más vendidas de los 60 días y las que tienen "Avisame", sin las revisadas hace poco.
  const order=(id,item,quantity)=>pg.query("INSERT INTO orders (user_id,provider,external_order_id,order_number,status,payment_status,total,source_created_at,source_updated_at,synced_at) VALUES ('s','mercadolibre',$1,$1,'paid','paid',1000,'2026-12-10T10:00:00Z','2026-12-10T10:00:00Z','2026-12-10T10:00:00Z')",[id]).then(()=>pg.query("INSERT INTO order_items (user_id,provider,external_order_id,external_line_id,external_product_id,external_variant_id,name,quantity,unit_price) VALUES ('s','mercadolibre',$1,$1||'-1',$2,$2,'Item',$3,1000)",[id,item,quantity]));
  await order('1','MLA2',1);await order('2','MLA3',5);await order('3','MLA1',9);
  assert.deepEqual(await meliDb.meliListingsToCheck('s','2026-11-01T00:00:00Z','2026-12-15T00:00:00Z'),['MLA3','MLA2'],'MLA1 was checked after the stale mark');
  assert.deepEqual(await meliDb.meliListingsToCheck('s','2026-11-01T00:00:00Z','2026-12-16T00:00:00Z'),['MLA1','MLA3','MLA2'],'watched listings go first');
  assert.deepEqual(await meliDb.meliListingsToCheck('s','2026-11-01T00:00:00Z','2026-12-16T00:00:00Z',1),['MLA1']);
  // Solo las tiendas con Mercado Libre conectado y algún "Avisame".
  assert.deepEqual(await meliDb.meliListingWatchUsers(),[]);
  await pg.query("INSERT INTO integrations (user_id,provider,external_store_id,encrypted_access_token,token_iv,status,connected_at,updated_at) VALUES ('s','mercadolibre','777','x','y','connected','2026-11-01','2026-11-01')");
  assert.deepEqual(await meliDb.meliListingWatchUsers(),['s']);
});

test('the daily check reads each listing and its fee from Mercado Libre, and quotes Clásica/Premium (simulated API)',async()=>{
  const {encryptToken}=await import('../lib/token-crypto.ts');
  const {refreshMeliListingFees,meliListingAlertEmail}=await import('../server/meli-listing-watch.ts');
  const {quoteMeliPrices}=await import('../lib/meli-price.ts');
  const {pg,driver}=await createTestDatabase();setDatabase(driver);
  await pg.query("INSERT INTO accounts (user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES ('s','s@example.invalid','Ana','Casa','2026-11-01','2026-11-01','2026-11-01')");
  const token=await encryptToken(JSON.stringify({version:1,accessToken:'fixture-access',refreshToken:'fixture-refresh',expiresAt:Date.now()+3600000,sellerId:'777'}),process.env.TOKEN_ENCRYPTION_KEY);
  await pg.query("INSERT INTO integrations (user_id,provider,external_store_id,encrypted_access_token,token_iv,status,connected_at,updated_at) VALUES ('s','mercadolibre','777',$1,$2,'connected','2026-11-01','2026-11-01')",[token.encryptedToken,token.iv]);
  await meliDb.saveMeliListingFee('s',seen({percentage:27}),new Date(Date.now()-2*86400000).toISOString());
  await meliDb.setMeliListingNotify('s','MLA1',true);
  let premium=28.4;const asked=[];
  const original=globalThis.fetch;
  globalThis.fetch=async input=>{
    const url=new URL(String(input));
    if(url.pathname==='/items/MLA1')return Response.json({id:'MLA1',seller_id:777,title:'Pack X10',price:34999,currency_id:'ARS',listing_type_id:'gold_pro',category_id:'MLA1234',shipping:{mode:'me2',logistic_type:'drop_off',free_shipping:true,tags:['mandatory_free_shipping']}});
    if(url.pathname==='/sites/MLA/listing_prices'){
      const type=url.searchParams.get('listing_type_id');asked.push(type);
      const rate=type==='gold_pro'?premium:14.5,price=Number(url.searchParams.get('price'));
      return Response.json([{listing_type_id:type,sale_fee_amount:Math.round(price*rate)/100,sale_fee_details:{percentage_fee:rate,fixed_fee:0}}]);
    }
    if(url.pathname==='/users/777/shipping_options/free')return Response.json({coverage:{all_country:{list_cost:16580,billable_weight:500}}});
    throw new Error(`Unexpected route ${url.pathname}`);
  };
  try {
    const result=await refreshMeliListingFees('s');
    assert.deepEqual(result,{checked:1,changed:1});
    const stored=(await meliDb.getMeliListingFees('s')).find(item=>item.item_id==='MLA1');
    assert.deepEqual([stored.listing_type,stored.fee_rate,stored.previous_fee_rate,stored.price],['gold_pro',28.4,27,34999]);
    assert.deepEqual(await refreshMeliListingFees('s'),{checked:0,changed:0},'checked less than 20 hours ago: not asked again');
    // Simulador: mismo precio como Clásica. El precio de hoy va con su tipo (Premium) y el propuesto con el otro.
    asked.length=0;
    const swap=await quoteMeliPrices('s','MLA1',null,{threshold:33000,freeShippingBelow:null,listingType:'gold_special'});
    assert.deepEqual(asked,['gold_pro','gold_special']);
    assert.equal(swap.proposedType,'gold_special');
    assert.equal(swap.sides.length,2);
    assert.equal(swap.sides[0].saleFee,Math.round(34999*28.4)/100);
    assert.equal(swap.sides[1].saleFee,Math.round(34999*14.5)/100);
    assert.equal(swap.sides[1].price,34999);
    // Sin otro tipo, como antes: una sola cotización.
    asked.length=0;
    const same=await quoteMeliPrices('s','MLA1',null,{threshold:33000,freeShippingBelow:null});
    assert.deepEqual([asked,same.sides.length,same.proposedType],[['gold_pro'],1,'gold_pro']);
  } finally {globalThis.fetch=original;}
  const email=meliListingAlertEmail({ownerName:'Ana Pérez',storeName:'Casa',losing:[{id:'MLA1',title:'Pack X10',net:-5117}],fees:[{id:'MLA1',title:'Pack X10',type:'Premium',from:27,to:28.4,perSale:-489.986}]});
  assert.equal(email.subject,'«Pack X10» empezó a perder plata en Mercado Libre');
  assert.match(email.text,/Pack X10: −\$ 5\.117 por venta/);
  assert.match(email.text,/Pack X10 \(Premium\): 27 % → 28,4 % · \$ 490 menos por venta/);
  assert.match(email.text,/¡Hola, Ana!/);
  assert.equal(meliListingAlertEmail({ownerName:null,storeName:'Casa',losing:[],fees:[{id:'MLA1',title:'Pack X10',type:null,from:27,to:25,perSale:700}]}).subject,'Mercado Libre cambió la tarifa de «Pack X10»');
});

test('the claim reason from Mercado Libre is stored and shown in plain words',()=>{
  const claims=normalizeMeliClaims({paging:{total:2},data:[
    {id:1,resource:'order',resource_id:500,status:'opened',type:'mediations',stage:'claim',reason_id:'PDD9939',players:[{role:'respondent',user_id:777}]},
    {id:2,resource:'order',resource_id:500,status:'closed',type:'mediations',stage:'claim',reason_id:'<script>',players:[{role:'respondent',user_id:777}]},
  ]},'500','777');
  assert.deepEqual(claims.map(claim=>claim.reason),['PDD9939',null],'only well-formed codes are kept');
  // Lo guardado antes (sin motivo) se sigue leyendo.
  assert.ok(readMeliPostSale(JSON.stringify({version:1,refundAmount:null,refundStatus:'none',claims:[{id:'9',status:'opened',type:'mediations',stage:'claim',resolution:null}],claimsChecked:true,claimsError:null})));
  assert.ok(readMeliPostSale(JSON.stringify({version:1,refundAmount:null,refundStatus:'none',claims,claimsChecked:true,claimsError:null})));
  assert.equal(reputation.claimReasonLabel('PNR3430'),'no le llegó el producto');
  assert.equal(reputation.claimReasonLabel('PDD9939'),'el producto es distinto o vino con fallas');
  assert.equal(reputation.claimReasonLabel('CS1'),'pidió cancelar la compra');
  assert.equal(reputation.claimReasonLabel('XYZ1'),null);
  const row=(id,status='paid')=>({external_order_id:id,item_name:'Deos 30 ml',source_created_at:'2026-12-03T10:00:00Z',total:54999,status,payment_status:'paid'});
  const claim=(reason,status='closed',type='mediations')=>({status,type,reason});
  assert.deepEqual([reputation.hurtSale(row('1'),[claim('PDD9939','opened')]),reputation.hurtSale(row('2'),[claim('PNR1')]),reputation.hurtSale(row('3','cancelled'),[claim('CS9521','closed','cancel_sale')])].map(sale=>[sale.kind,sale.open,sale.cause,sale.reason]),[
    ['claim',true,'faulty','el producto es distinto o vino con fallas'],['claim',false,'missing','no le llegó el producto'],['cancelled',false,null,null]],'a cancelled sale is not a claim');
});

test('"Avisame" mails a listing that started losing money and a recent fee change, once',async()=>{
  const {meliListingNotices}=await import('../server/meli-listing-watch.ts');
  const {pg,driver}=await createTestDatabase();setDatabase(driver);
  await pg.query("INSERT INTO accounts (user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES ('s','s@example.com','Ana','Casa','2026-11-01','2026-11-01','2026-11-01')");
  const sent=[];const send=async(to,email,options)=>{sent.push({to,email,options});return {sent:true,id:`m${sent.length}`};};
  let listings=[{id:'MLA1',name:'Pack X10',state:'gana',perSale:{net:900}},{id:'MLA2',name:'Inhalador',state:'gana',perSale:{net:400}}];
  const load=async()=>listings;
  const now=new Date('2026-12-16T09:30:00Z');
  assert.deepEqual(await meliListingNotices('s',{now,send,listings:load}),{sent:false,reason:'not_watching'});
  await meliDb.setMeliListingNotify('s','MLA1',true);
  // Primera vez: solo se anota cómo está cada una.
  assert.equal((await meliListingNotices('s',{now,send,listings:load})).sent,false);
  assert.deepEqual((await meliDb.getMeliListingFees('s')).map(row=>[row.item_id,row.last_state]),[['MLA1','gana'],['MLA2','gana']]);
  // Las dos pasan a perder, pero solo MLA1 tiene "Avisame". Mercado Libre además le cambió la tarifa ayer.
  listings=[{id:'MLA1',name:'Pack X10',state:'pierde',perSale:{net:-5117}},{id:'MLA2',name:'Inhalador',state:'pierde',perSale:{net:-20}}];
  await meliDb.saveMeliListingFee('s',seen({percentage:27}),'2026-12-14T09:00:00Z');
  await meliDb.saveMeliListingFee('s',seen({percentage:28.4}),'2026-12-15T09:00:00Z');
  const result=await meliListingNotices('s',{now,send,listings:load});
  assert.equal(result.sent,true);
  assert.equal(sent.length,1);
  assert.equal(sent[0].to,'s@example.com');
  assert.match(sent[0].email.text,/Pack X10: −\$ 5\.117 por venta/);
  assert.doesNotMatch(sent[0].email.text,/Inhalador/,'without "Avisame" there is no mail for it');
  assert.match(sent[0].email.text,/27 % → 28,4 % · \$ 490 menos por venta/);
  // Al otro día sigue perdiendo: no se repite.
  assert.equal((await meliListingNotices('s',{now:new Date('2026-12-17T09:30:00Z'),send,listings:load})).sent,false);
  assert.equal(sent.length,1);
  // Con "Avisame" para todas, la que pasa a perder después también avisa.
  await meliDb.setMeliListingNotify('s','*',true);
  listings=[{id:'MLA1',name:'Pack X10',state:'pierde',perSale:{net:-5117}},{id:'MLA2',name:'Inhalador',state:'limite',perSale:{net:10}}];
  await meliListingNotices('s',{now:new Date('2026-12-18T09:30:00Z'),send,listings:load});
  listings=[{id:'MLA1',name:'Pack X10',state:'pierde',perSale:{net:-5117}},{id:'MLA2',name:'Inhalador',state:'pierde',perSale:{net:-30}}];
  await meliListingNotices('s',{now:new Date('2026-12-19T09:30:00Z'),send,listings:load});
  assert.equal(sent.length,2);
  assert.equal(sent[1].email.subject,'«Inhalador» empezó a perder plata en Mercado Libre');
  assert.doesNotMatch(sent[1].email.text,/28,4/,'a fee change older than 3 days is not mailed again');
});

test('the real calculation runs on the store data (no sales: nothing to mail)',async()=>{
  const {meliListingNotices}=await import('../server/meli-listing-watch.ts');
  const {pg,driver}=await createTestDatabase();setDatabase(driver);
  await pg.query("INSERT INTO accounts (user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES ('s','s@example.com','Ana','Casa','2026-11-01','2026-11-01','2026-11-01')");
  await meliDb.setMeliListingNotify('s','*',true);
  const result=await meliListingNotices('s',{now:new Date('2026-12-16T09:30:00Z'),send:async()=>{throw new Error('no mail expected');}});
  assert.deepEqual(result,{sent:false,reason:'nothing_new'});
});

test('daily watch: stores rotate by oldest check, foreign or broken listings stop using the budget, "Avisame" only for own listings',async()=>{
  const {encryptToken}=await import('../lib/token-crypto.ts');
  const {refreshMeliListingFees,dailyMeliListingWatch}=await import('../server/meli-listing-watch.ts');
  const {pg,driver}=await createTestDatabase();setDatabase(driver);
  for(const user of ['s','t','u'])await pg.query("INSERT INTO accounts (user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES ($1,$1||'@example.invalid','Ana','Casa','2026-11-01','2026-11-01','2026-11-01')",[user]);
  const token=await encryptToken(JSON.stringify({version:1,accessToken:'fixture-access',refreshToken:'fixture-refresh',expiresAt:Date.now()+3600000,sellerId:'777'}),process.env.TOKEN_ENCRYPTION_KEY);
  for(const [user,seller] of [['s','777'],['t','778'],['u','779']])await pg.query("INSERT INTO integrations (user_id,provider,external_store_id,encrypted_access_token,token_iv,status,connected_at,updated_at) VALUES ($1,'mercadolibre',$2,$3,$4,'connected','2026-11-01','2026-11-01')",[user,seller,token.encryptedToken,token.iv]);
  // Rotación: primero la que nunca se revisó, después la revisada hace más tiempo.
  await meliDb.saveMeliListingFee('s',seen(),'2026-12-15T09:00:00Z');
  await meliDb.saveMeliListingFee('t',seen(),'2026-12-10T09:00:00Z');
  assert.deepEqual(await meliDb.meliUsersForListingFees(),['u','t','s']);
  // "Avisame" solo de publicaciones de la tienda: sincronizadas o con ventas.
  await pg.query("INSERT INTO product_variants (user_id,provider,external_product_id,external_variant_id,synced_at) VALUES ('s','mercadolibre','MLA5','MLA5:123','2026-12-01')");
  await pg.query("INSERT INTO order_items (user_id,provider,external_order_id,external_line_id,external_product_id,external_variant_id,name,quantity,unit_price) VALUES ('s','mercadolibre','o1','o1-1','MLA6','MLA6','Item',1,1000)");
  assert.equal(await meliDb.meliItemBelongsToUser('s','MLA5'),true);
  assert.equal(await meliDb.meliItemBelongsToUser('s','MLA6'),true);
  assert.equal(await meliDb.meliItemBelongsToUser('s','MLA7'),false);
  assert.equal(await meliDb.meliItemBelongsToUser('t','MLA5'),false,'de otra tienda');
  await meliDb.setMeliListingNotify('s','MLA5',true);await meliDb.setMeliListingNotify('s','*',true);
  assert.equal(await meliDb.countMeliListingWatches('s'),2);
  // Una publicación que no es de la cuenta (una vieja con "Avisame"): falla, queda revisada y no se vuelve a pedir hoy.
  await meliDb.setMeliListingNotify('s','MLA9',true);
  const asked=[];const original=globalThis.fetch;
  globalThis.fetch=async input=>{const url=new URL(String(input));asked.push(url.pathname);
    if(url.pathname==='/items/MLA9')return Response.json({id:'MLA9',seller_id:999,title:'Ajena',price:100,currency_id:'ARS',listing_type_id:'gold_pro'});
    if(url.pathname==='/items/MLA5')return Response.json({id:'MLA5',seller_id:777,title:'Propia',price:1000,currency_id:'ARS',listing_type_id:'gold_special',category_id:'MLA1234'});
    if(url.pathname==='/sites/MLA/listing_prices')return Response.json([{listing_type_id:'gold_special',sale_fee_amount:145,sale_fee_details:{percentage_fee:14.5,fixed_fee:0}}]);
    throw new Error(`Unexpected route ${url.pathname}`);};
  try {
    const now=new Date();
    assert.deepEqual(await refreshMeliListingFees('s',{now}),{checked:1,changed:0});
    assert.ok(asked.includes('/items/MLA9'));
    const stale=new Date(now.getTime()-20*3600000).toISOString();
    assert.deepEqual(await meliDb.meliListingsToCheck('s','2026-01-01T00:00:00Z',stale),[],'MLA9 no vuelve a gastar el cupo hoy');
    const nine=(await meliDb.getMeliListingFees('s')).find(row=>row.item_id==='MLA9');
    assert.deepEqual([nine.notify,nine.fee_rate,Boolean(nine.fee_checked_at)],[true,null,true]);
  } finally {globalThis.fetch=original;}
  // Sin tiempo para los avisos: no se calcula ninguno y quedan para mañana (primeros en la fila).
  const notices=await dailyMeliListingWatch(new Date(),async()=>({sent:true}),{budget:0,feesBudget:0});
  assert.deepEqual([notices.stores,notices.watched,notices.pending],[0,0,1]);
  // Estados de cientos de publicaciones, de a tandas.
  await meliDb.saveMeliListingStates('u',Array.from({length:450},(_,index)=>({id:`MLA${1000+index}`,state:index%2?'gana':'pierde'})),'2026-12-16T09:00:00Z');
  const states=await meliDb.getMeliListingFees('u');
  assert.equal(states.length,450);assert.equal(states.filter(row=>row.last_state==='pierde').length,225);
});
