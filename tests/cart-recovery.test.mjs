import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createTestDatabase} from './helpers/postgres.mjs';

// Carritos que después se compraron: la orden guarda un código anónimo del contacto y se lee junto
// con sus productos para cruzarla con los carritos. Los .ts se transpilan como en meli-dispatch.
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
// Los códigos de contacto son un HMAC con la clave del servidor.
process.env.TOKEN_ENCRYPTION_KEY||=Buffer.alloc(32,7).toString('base64');
const {setDatabase}=await import('../db/client.ts');
const {upsertOrders}=await import('../db/database.ts');
const {getRecoveryOrders,firstCartAt,markCartContacted,getCartSettings,saveCartSettings,cartMailUsers,contactBackfillSince,fillContactKeys,contactBackfillDone}=await import('../db/cart-recovery.ts');
const {contactKeys,tiendanubeOrderExtras}=await import('../lib/order-customer.ts');
const {matchRecoveredCarts}=await import('../lib/abandoned-carts.ts');

test('orders keep the anonymous contact code and are read with their products to match carts',async()=>{
  const {pg,driver}=await createTestDatabase();setDatabase(driver);
  await pg.query("INSERT INTO accounts (user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES ('s','a@b.com','Ana','Tienda','2026-11-01','2026-11-01','2026-11-01')");
  const extras=tiendanubeOrderExtras({contact_email:'Maira@Example.com',contact_phone:'11 5555-0000',customer:{id:9}});
  assert.equal(extras.contactKeys,contactKeys('maira@example.com',['1155550000']));
  const order=(id,values={})=>({externalId:id,number:id,currency:'ARS',status:'open',paymentStatus:'paid',paymentMethod:null,paymentType:null,paymentInstallments:null,shippingStatus:null,shippingCost:null,total:93498,subtotal:93498,discount:0,createdAt:'2026-12-19T09:00:00Z',updatedAt:'2026-12-19T09:00:00Z',contactKeys:extras.contactKeys,
    items:[{externalLineId:`${id}-1`,productId:'10',variantId:'101',name:'Desodorante Deos',sku:null,quantity:2,unitPrice:46749,unitCost:0}],...values});
  await upsertOrders('s','tiendanube',[order('578'),order('579',{paymentStatus:'pending'}),order('580',{createdAt:'2026-12-01T09:00:00Z',updatedAt:'2026-12-01T09:00:00Z'})]);
  // Una actualización sin contacto (por ejemplo, un aviso parcial) no borra el código guardado.
  await upsertOrders('s','tiendanube',[order('578',{contactKeys:null,updatedAt:'2026-12-19T10:00:00Z'})]);
  const orders=await getRecoveryOrders('s','2026-12-10T00:00:00Z','2026-12-27T00:00:00Z');
  assert.deepEqual(orders.map(row=>[row.id,row.paid]),[['578',true],['579',false]],'orders outside the window are left out; unpaid ones are told apart');
  assert.deepEqual(orders[0].contactKeys,extras.contactKeys.split(' '));
  assert.equal(orders[0].total,93498);
  const cart={externalId:'77',createdAt:'2026-12-18T10:00:00Z',completedAt:null,total:1,currency:'ARS',units:1,items:[],contactKeys:contactKeys('maira@example.com',[null]).split(' ')};
  assert.equal(matchRecoveredCarts([cart],orders).bought.get('77').orderNumber,'578');
  // Desde cuándo hay carritos: sin carritos no hay con qué comparar la tasa.
  assert.equal(await firstCartAt('s'),null);
  await pg.query("INSERT INTO abandoned_checkouts (user_id,provider,external_id,created_at,total,items_json,synced_at) VALUES ('s','tiendanube','1','2026-11-20T10:00:00Z',1,'[]','2026-12-20'),('s','tiendanube','2','2026-11-25T10:00:00Z',1,'[]','2026-12-20')");
  assert.equal(await firstCartAt('s'),'2026-11-20T10:00:00Z');
  await pg.close();
});

test('many contacts are decrypted with the key imported once',async()=>{
  const {encryptToken,decryptToken,tokenDecrypter}=await import('../lib/token-crypto.ts');
  const key=Buffer.alloc(32,3).toString('base64');
  const sealed=await encryptToken(JSON.stringify({email:'ana@example.com'}),key);
  const decrypt=await tokenDecrypter(key);
  assert.equal(await decrypt(sealed.encryptedToken,sealed.iv),await decryptToken(sealed.encryptedToken,sealed.iv,key));
  await assert.rejects(tokenDecrypter('corta'));
  await assert.rejects((await tokenDecrypter(Buffer.alloc(32,4).toString('base64')))(sealed.encryptedToken,sealed.iv));
});

test('marking a person as written, undoing it, the saved messages and the one-time backfill',async()=>{
  const {pg,driver}=await createTestDatabase();setDatabase(driver);
  await pg.query("INSERT INTO accounts (user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES ('s','a@b.com','Ana','Tienda','2026-11-01','2026-11-01','2026-11-01'),('otra','c@d.com','Eva','Otra','2026-11-01','2026-11-01','2026-11-01')");
  await pg.query("INSERT INTO integrations (user_id,provider,external_store_id,encrypted_access_token,token_iv,scopes,status,connected_at,updated_at) VALUES ('s','tiendanube','9','x','y','','connected','2026-11-01','2026-11-01')");
  await pg.query("INSERT INTO abandoned_checkouts (user_id,provider,external_id,created_at,total,items_json,synced_at) VALUES ('s','tiendanube','1','2026-12-01T10:00:00Z',1,'[]','2026-12-20'),('s','tiendanube','2','2026-12-05T10:00:00Z',1,'[]','2026-12-20'),('otra','tiendanube','3','2026-12-05T10:00:00Z',1,'[]','2026-12-20')");
  const read=async()=>(await pg.query("SELECT external_id,contact_count,contacted_via,first_contacted_at IS NOT NULL AS first,contacted_at IS NOT NULL AS last FROM abandoned_checkouts WHERE user_id='s' ORDER BY external_id")).rows.map(row=>[row.contact_count,row.contacted_via,row.first,row.last]);
  assert.equal(await markCartContacted('s',['1','2'],'Ana','whatsapp'),true);
  assert.deepEqual(await read(),[[1,'whatsapp',true,true],[1,'whatsapp',true,true]]);
  await markCartContacted('s',['1','2'],'Ana','email');
  assert.deepEqual((await read())[0],[2,'email',true,true]);
  await markCartContacted('s',['1','2'],'Ana',null);assert.equal((await read())[0][0],1);
  await markCartContacted('s',['1','2'],'Ana',null);assert.deepEqual((await read())[0],[0,null,false,false]);
  await markCartContacted('s',['1'],'Ana',null);assert.equal((await read())[0][0],0,'never below zero');
  assert.equal(await markCartContacted('s',['3'],'Ana','whatsapp'),false,'a cart of another store');
  const first=await getCartSettings('s');assert.deepEqual([first.saved,first.mail],[false,true]);
  assert.deepEqual(await cartMailUsers(),['s']);
  const off=await saveCartSettings('s',{mail:false});assert.deepEqual([off.saved,off.mail],[false,false]);assert.deepEqual(await cartMailUsers(),[]);
  const saved=await saveCartSettings('s',{messages:{first:'Hola {nombre}',second:'',coupon:{on:true,code:'A',percent:15}}});
  assert.deepEqual([saved.saved,saved.mail,saved.messages.first,saved.messages.coupon.percent],[true,false,'Hola {nombre}',15],'the mail choice is kept');
  // Órdenes viejas sin código del comprador: se completan una vez, sin pisar las que ya lo tienen.
  const now=Date.parse('2026-12-20T00:00:00Z');
  assert.equal(await contactBackfillSince('s',now),'2026-12-01T10:00:00Z');
  const order=(id,contactKeys)=>({externalId:id,number:id,currency:'ARS',status:'open',paymentStatus:'paid',paymentMethod:null,paymentType:null,paymentInstallments:null,shippingStatus:null,shippingCost:null,total:1,subtotal:1,discount:0,createdAt:'2026-12-06T09:00:00Z',updatedAt:'2026-12-06T09:00:00Z',contactKeys,items:[]});
  await upsertOrders('s','tiendanube',[order('10',null),order('11','propio')]);
  await fillContactKeys('s',[{externalId:'10',contactKeys:'nuevo'},{externalId:'11',contactKeys:'otro'}]);
  assert.deepEqual((await getRecoveryOrders('s','2026-12-01','2026-12-30')).map(row=>row.contactKeys[0]),['nuevo','propio']);
  await contactBackfillDone('s','9');assert.equal(await contactBackfillSince('s',now),null);
  await pg.close();
});

test('the morning mail has each new cart once, without the buyer name, and the bell reads the same ones',async()=>{
  const {pg,driver}=await createTestDatabase();setDatabase(driver);
  const {encryptToken}=await import('../lib/token-crypto.ts'),{cartNotices}=await import('../server/cart-notices.ts'),{cartsView,newCartsFor}=await import('../server/carts-view.ts');
  await pg.query("INSERT INTO accounts (user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES ('s','a@b.com','Ana','Tienda','2026-11-01','2026-11-01','2026-11-01')");
  const now=new Date('2026-12-20T09:00:00Z');
  const add=async(id,at,contact)=>{const sealed=contact?await encryptToken(JSON.stringify(contact),process.env.TOKEN_ENCRYPTION_KEY):{encryptedToken:null,iv:null};await pg.query("INSERT INTO abandoned_checkouts (user_id,provider,external_id,created_at,total,items_json,synced_at,contact_encrypted,contact_iv) VALUES ('s','tiendanube',$1,$2,54999,$3,'2026-12-20',$4,$5)",[id,at,JSON.stringify([{name:'Desodorante',quantity:2,price:1,productId:'1',variantId:'1'}]),sealed.encryptedToken,sealed.iv]);};
  const maira={name:'Maira Rodríguez',email:'maira@example.com',phone:null,recoveryUrl:null};
  await add('1','2026-12-19T10:00:00Z',maira);await add('2','2026-12-19T12:00:00Z',maira);
  await add('3','2026-12-19T11:00:00Z',{name:'Eva',email:'eva@example.com',phone:null,recoveryUrl:null});
  await add('4','2026-12-19T11:30:00Z',null);await add('5','2026-12-10T11:00:00Z',{name:'Vieja',email:'v@example.com',phone:null,recoveryUrl:null});
  await upsertOrders('s','tiendanube',[{externalId:'600',number:'600',currency:'ARS',status:'open',paymentStatus:'paid',paymentMethod:null,paymentType:null,paymentInstallments:null,shippingStatus:null,shippingCost:null,total:9,subtotal:9,discount:0,createdAt:'2026-12-19T20:00:00Z',updatedAt:'2026-12-19T20:00:00Z',contactKeys:contactKeys('eva@example.com',[]),items:[]}]);
  assert.deepEqual((await newCartsFor('s',now.getTime())).map(cart=>cart.id),['2'],'one per person; without contact, bought or old ones are left out');
  const mails=[],send=async(...mail)=>{mails.push(mail);return {ok:true};};
  await cartNotices('s',now,send);await cartNotices('s',now,send);
  assert.equal(mails.length,1);const body=JSON.stringify(mails[0]);
  assert.match(body,/1 carrito nuevo/);assert.match(body,/Desodorante ×2/);assert.ok(!/Maira|maira@/.test(body));
  const view=await cartsView('s','2026-12-01T00:00:00Z','2026-12-21T00:00:00Z',true);
  assert.deepEqual([view.pendingContact,view.unreachable,view.recovered,view.recent[0].contact.name],[2,1,1,'Maira Rodríguez']);
  assert.ok(view.rateFrom.startsWith('2026-12-10'));
  const hidden=await cartsView('s','2026-12-01T00:00:00Z','2026-12-21T00:00:00Z',false);
  assert.ok(!JSON.stringify(hidden).includes('maira@')&&!JSON.stringify(hidden).includes('contactKeys'));
  await pg.close();
});
