import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {createTestDatabase} from './helpers/postgres.mjs';

registerHooks({resolve(specifier,context,next){
  if(specifier==='next/server')return next('next/server.js',context);
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
}});
const {setDatabase}=await import('../db/client.ts');
const database=await import('../db/database.ts');
const {ITEM_COST_JOINS,ITEM_UNIT_COST_SQL,ITEM_COST_SOURCE_SQL}=await import('../lib/commerce-queries.ts');

const product=(id,sku,cost)=>({externalId:id,name:'Remera',imageUrl:null,published:true,createdAt:null,updatedAt:null,variants:[{externalId:`${id}-v`,sku,price:20000,cost,stock:3,stockManagement:true}]});
const order=(id,variant,sku)=>({externalId:id,number:id,currency:'ARS',status:'open',paymentStatus:'paid',paymentMethod:null,paymentType:null,paymentInstallments:null,shippingStatus:null,shippingCost:null,total:20000,subtotal:20000,discount:0,createdAt:'2026-12-10T12:00:00Z',updatedAt:null,items:[{externalLineId:`${id}-1`,productId:null,variantId:variant,name:'Remera',sku,quantity:1,unitPrice:20000,unitCost:0}]});

test('the same SKU in two stores shares its cost: it is loaded once',async()=>{
  const {pg,driver}=await createTestDatabase();setDatabase(driver);
  await pg.query("INSERT INTO accounts (user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES ('two-stores','t@example.invalid','Owner','Store','2026-10-01','2026-10-01','2026-10-01')");
  await database.upsertProducts('two-stores','tiendanube',[product('tn1','REM-M',0),product('tn2','OTRO',0)]);
  await database.upsertProducts('two-stores','shopify',[product('sh1','REM-M',0),product('sh2','SOLO',0)]);
  const tn=(await database.getProductCostRows('two-stores')).results.find(row=>row.provider==='tiendanube'&&row.sku==='REM-M');
  await pg.query('UPDATE product_variants SET manual_cost=8000 WHERE id=$1',[tn.variant_id]);

  const rows=(await database.getProductCostRows('two-stores')).results;
  const shopify=rows.find(row=>row.provider==='shopify'&&row.sku==='REM-M');
  assert.deepEqual([Number(shopify.effective_cost),shopify.cost_source,shopify.manual_cost],[8000,'mismo_sku',null],'toma el costo cargado en Tiendanube');
  assert.equal(rows.find(row=>row.sku==='SOLO').cost_source,'sin_costo','otro SKU no se toca');

  // La venta de Shopify usa ese costo; un costo propio de Shopify tiene prioridad.
  await database.upsertOrders('two-stores','shopify',[order('9001','sh1-v','REM-M')]);
  const sale=async()=>(await pg.query(`SELECT ${ITEM_UNIT_COST_SQL} AS cost,${ITEM_COST_SOURCE_SQL} AS source FROM order_items oi JOIN orders o ON o.user_id=oi.user_id AND o.provider=oi.provider AND o.external_order_id=oi.external_order_id ${ITEM_COST_JOINS} WHERE oi.user_id='two-stores' AND oi.external_order_id='9001'`)).rows[0];
  assert.deepEqual(Object.values(await sale()).map(String),['8000','mismo_sku']);
  await pg.query("UPDATE product_variants SET manual_cost=7500 WHERE user_id='two-stores' AND provider='shopify' AND sku='REM-M'");
  assert.deepEqual(Object.values(await sale()).map(String),['7500','manual']);
});
