import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {createTestDatabase} from './helpers/postgres.mjs';

// La ruta de verdad (validación, permisos, dueño de los productos y vueltas), con una sesión de prueba.
registerHooks({resolve(specifier,context,next){
  if(specifier.endsWith('server/http/route'))return {url:'data:text/javascript,'+encodeURIComponent(`import {createRoute,HttpError} from ${JSON.stringify(new URL('../server/http/handler.ts',import.meta.url).href)};export {HttpError};export const route=createRoute({getUser:async()=>globalThis.testUser,canManage:user=>user.manager,configuredOrigin:()=>'https://app.test',log:()=>{}});`),shortCircuit:true};
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
}});
const {setDatabase}=await import('../db/client.ts');
const api=await import('../app/api/products/stock-links/route.ts');

test('stock links route: saves answers and combos, and refuses other stores, loops and bad units',async()=>{
  const {pg,driver}=await createTestDatabase();setDatabase(driver);
  for(const id of ['u','v'])await pg.query("INSERT INTO accounts (user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES ($1,$1||'@example.invalid','Owner','Store','2026-09-01','2026-09-01','2026-09-01')",[id]);
  const variant=async(user,provider,id)=>Number((await pg.query("INSERT INTO product_variants (user_id,provider,external_product_id,external_variant_id,synced_at) VALUES ($1,$2,$3,$3,'2026-09-01') RETURNING id",[user,provider,id])).rows[0].id);
  const base=await variant('u','tiendanube','1'),pack=await variant('u','tiendanube','2'),ml=await variant('u','mercadolibre','MLA1'),serum=await variant('u','tiendanube','3'),foreign=await variant('v','tiendanube','9');
  globalThis.testUser={id:'u',manager:true};
  const call=async(method,body,origin='https://app.test')=>{const response=await api[method](new Request('https://app.test/api/products/stock-links',{method,headers:{origin,'content-type':'application/json'},...(body?{body:JSON.stringify(body)}:{})}));return {status:response.status,...await response.json()};};
  const pairs=links=>links.map(link=>[link.meliVariantId,link.storeVariantId,link.same,link.units]).sort((a,b)=>a[0]-b[0]||a[1]-b[1]);

  const saved=await call('POST',{links:[{meliVariantId:pack,storeVariantId:base,same:true,units:4},{meliVariantId:ml,storeVariantId:base,same:false}]});
  assert.equal(saved.status,200);
  assert.deepEqual(pairs(saved.links),[[pack,base,true,4],[ml,base,false,1]]);
  // La forma de antes (una sola respuesta, sin unidades) sigue andando.
  assert.deepEqual(pairs((await call('POST',{meliVariantId:ml,storeVariantId:base,same:true})).links),[[pack,base,true,4],[ml,base,true,1]]);
  // Un combo se reemplaza entero y se puede separar.
  assert.deepEqual(pairs((await call('PUT',{variantId:pack,parts:[{variantId:base,units:2},{variantId:serum,units:1}]})).links),[[pack,base,true,2],[pack,serum,true,1],[ml,base,true,1]]);

  const refused=async(method,body,status,error)=>{const result=await call(method,body);assert.equal(result.status,status);assert.equal(result.error,error);};
  await refused('POST',{links:[{meliVariantId:base,storeVariantId:pack,same:true}]},409,'stock_loop');
  await refused('PUT',{variantId:base,parts:[{variantId:pack,units:1}]},409,'stock_loop');
  await refused('PUT',{variantId:pack,parts:[{variantId:pack,units:1}]},400,'invalid_link');
  await refused('PUT',{variantId:pack,parts:[{variantId:base,units:1},{variantId:base,units:2}]},400,'invalid_link');
  await refused('PUT',{variantId:pack,parts:[{variantId:foreign,units:1}]},400,'unknown_product');
  await refused('POST',{links:[{meliVariantId:pack,storeVariantId:base,same:true,units:0}]},400,'invalid_link');
  await refused('PUT',{variantId:pack,parts:[{variantId:base,units:1001}]},400,'invalid_combo');
  assert.equal((await call('PUT',{variantId:pack,parts:[]},'https://otro.test')).status,403);
  globalThis.testUser={id:'u',manager:false};
  assert.equal((await call('PUT',{variantId:pack,parts:[]})).status,403,'sin permiso para cambiar');
  globalThis.testUser={id:'v',manager:true};
  assert.deepEqual((await call('PUT',{variantId:pack,parts:[]})).links,[],'otra cuenta no toca estos vínculos');
  globalThis.testUser={id:'u',manager:true};
  assert.equal((await call('GET')).links.length,3);
  assert.deepEqual(pairs((await call('PUT',{variantId:pack,parts:[]})).links),[[ml,base,true,1]]);
});
