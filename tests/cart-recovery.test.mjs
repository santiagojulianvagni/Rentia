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
const {getRecoveryOrders,firstCartAt}=await import('../db/cart-recovery.ts');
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
  assert.deepEqual(orders.map(row=>row.id),['578'],'unpaid orders and orders outside the window are left out');
  assert.deepEqual(orders[0].contactKeys,extras.contactKeys.split(' '));
  assert.deepEqual(orders[0].items,[{productId:'10',variantId:'101',name:'Desodorante Deos'}]);
  assert.equal(orders[0].total,93498);
  const cart={externalId:'77',createdAt:'2026-12-18T10:00:00Z',completedAt:null,total:1,currency:'ARS',units:1,items:[],contactKeys:contactKeys('maira@example.com',[null]).split(' ')};
  assert.equal(matchRecoveredCarts([cart],orders).get('77').orderNumber,'578');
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
