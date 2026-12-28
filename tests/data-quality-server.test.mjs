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
const {dataQualityExtras}=await import('../server/data-quality.ts');
const {summarizeOrders}=await import('../lib/order-summary.ts');

const ago=days=>new Date(Date.now()-days*86400000).toISOString();

test('los pendientes de los últimos 12 meses y cada conexión, solo de la tienda que pregunta',async()=>{
  const {pg,driver}=await createTestDatabase();setDatabase(driver);
  try{
    for(const id of ['a','b'])await pg.query("INSERT INTO accounts (user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES ($1,$1||'@example.invalid','Owner','Store',$2,$2,$2)",[id,ago(1)]);
    const sale=(user,provider,id,days,payment,commission)=>pg.query('INSERT INTO orders (user_id,provider,external_order_id,order_number,currency,status,payment_status,total,subtotal,source_shipping_cost,source_commission_cost,source_created_at,synced_at) VALUES ($1,$2,$3,$3,$8,$4,$5,10000,10000,900,$6,$7,$7)',[user,provider,id,'open',payment,commission,ago(days),'ARS']);
    await sale('a','mercadolibre','ml-ok',5,'paid',1200);
    await sale('a','mercadolibre','ml-sin-comision',8,'paid',null);
    await sale('a','mercadolibre','ml-devuelta',20,'refunded',1200);
    await sale('a','mercadolibre','ml-muy-vieja',500,'refunded',1200);
    await sale('b','mercadolibre','ajena',3,'paid',null);
    await pg.query("INSERT INTO integrations (user_id,provider,external_store_id,encrypted_access_token,token_iv,status,connected_at,updated_at) VALUES ('a','mercadolibre','1','x','x','connected',$1,$1),('a','meta','2','x','x','reauthorization_required',$1,$1),('b','tiendanube','3','x','x','connected',$1,$1)",[ago(1)]);
    await pg.query("INSERT INTO sync_status (user_id,provider,status,last_completed_at) VALUES ('a','mercadolibre','complete',$1)",[ago(.1)]);
    const result=await dataQualityExtras('a'),ids=result.orders.map(order=>order.externalOrderId);
    assert.ok(ids.includes('ml-sin-comision'));
    assert.ok(!ids.includes('ajena'),'no se ven ventas de otra tienda');
    assert.ok(!ids.includes('ml-muy-vieja'));
    assert.deepEqual(result.sources.map(source=>[source.provider,source.state]),[['mercadolibre','ok'],['meta','reconnect']]);
    assert.ok(!JSON.stringify(result).includes('encrypted'));
  }finally{setDatabase(null);await pg.close();}
});

test('el resumen separa lo real de lo estimado y dice cuánto pesa lo que falta',async()=>{
  async function* source(orders){for(const order of orders)yield order;}
  const base={provider:'tiendanube',source_created_at:'2026-12-10T12:00:00Z',payment_status:'paid',status:'open',total:1000,item_count:1,missing_product_costs:0,payment_method:'transferencia',currency:'ARS'};
  const orders=[{...base,external_order_id:'1',product_cost:400,source_shipping_cost:100,source_commission_cost:50,source_commission_source:'Mercado Pago'},{...base,external_order_id:'2',product_cost:400,source_shipping_cost:null},{...base,external_order_id:'3',product_cost:0,missing_product_costs:1,source_shipping_cost:100}];
  const {costSettings}=await import('../lib/order-calculations.ts');
  const {quality}=await summarizeOrders(source(orders),costSettings({commission_percent:3,tax_percent:3,average_shipping_cost:120}),[],30,{orders:3,revenue:3000},true,new Date('2026-12-15T03:00:00Z'));
  const {products,shipping,commissions}=quality.dimensions;
  assert.deepEqual([products.missing,products.impact],[1,400]);
  assert.deepEqual([shipping.missing,shipping.estimated],[0,1]);
  assert.deepEqual([commissions.missing,commissions.estimated],[0,2]);
});
