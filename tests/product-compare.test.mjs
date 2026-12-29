import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createTestDatabase} from './helpers/postgres.mjs';

// El período anterior de Productos y la última venta de cada variante, contra la base de prueba.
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
const {setDatabase}=await import('../db/client.ts');
const {upsertOrders}=await import('../db/database.ts');
const {lastSales}=await import('../db/product-compare.ts');
const {productAnalytics}=await import('../server/product-analytics.ts');

test('offset reads the previous period of the same length, and the last paid sale of each variant',async()=>{
  const {pg,driver}=await createTestDatabase();setDatabase(driver);
  await pg.query("INSERT INTO accounts (user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES ('s','a@b.com','Ana','Tienda','2026-01-01','2026-01-01','2026-01-01')");
  await pg.query("INSERT INTO products (user_id,provider,external_product_id,name,synced_at) VALUES ('s','tiendanube','10','Deos','2026-01-01')");
  await pg.query("INSERT INTO product_variants (user_id,provider,external_product_id,external_variant_id,price,cost,stock,synced_at) VALUES ('s','tiendanube','10','101',1000,300,5,'2026-01-01')");
  const ago=days=>new Date(Date.now()-days*86400000).toISOString();
  const order=(id,days,quantity,values={})=>({externalId:id,number:id,currency:'ARS',status:'open',paymentStatus:'paid',paymentMethod:null,paymentType:null,paymentInstallments:null,shippingStatus:null,shippingCost:null,total:1000*quantity,subtotal:1000*quantity,discount:0,createdAt:ago(days),updatedAt:ago(days),
    items:[{externalLineId:`${id}-1`,productId:'10',variantId:'101',name:'Deos',sku:null,quantity,unitPrice:1000,unitCost:0}],...values});
  await upsertOrders('s','tiendanube',[order('1',2,3),order('2',10,2),order('3',1,9,{paymentStatus:'pending'}),order('4',40,1)]);
  const units=async query=>(await productAnalytics('s',new URL(`https://x/?${query}`))).products[0].units_sold;
  assert.equal(await units('days=7'),3);assert.equal(await units('days=7&offset=7'),2);assert.equal(await units('days=7&offset=x'),3);
  const last=await lastSales('s');
  assert.deepEqual(Object.values(last).map(value=>value.slice(0,10)),[ago(2).slice(0,10)],'unpaid orders do not count');
  assert.deepEqual(await lastSales('otra'),{});
});
