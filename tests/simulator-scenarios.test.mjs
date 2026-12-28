import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {createTestDatabase} from './helpers/postgres.mjs';

// Escenarios guardados del simulador: por tienda, con permisos, tope y lo que venía del navegador.
registerHooks({resolve(specifier,context,next){
  if(specifier==='next/server')return next('next/server.js',context);
  if(/\/lib\/session$/.test(specifier))return {url:'data:text/javascript,export async function getRentiaUser(){return globalThis.__simUser;}export function canManageRentia(user){return user.role!=="member";}',shortCircuit:true};
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
}});
const {setDatabase}=await import('../db/client.ts');
const {oldScenarios,MAX_SCENARIOS}=await import('../lib/simulator-scenarios.ts');
const api=await import('../app/api/simulations/route.ts');
const STAMP='2026-12-01T00:00:00.000Z';
const input={price:51802.4,unitCost:7000,discount:12.5,freeShipping:true,installmentSurcharge:0};

test('old browser scenarios keep their decimals and broken ones are dropped',()=>{
  const old=[{id:'1',name:'Combo',channel:'tiendanube',input},{id:'2',name:'Con recargo',channel:'tiendanube',input:{...input,installmentSurcharge:8}},{name:'roto'},null];
  const rows=oldScenarios(JSON.stringify(old));
  assert.equal(rows.length,2);assert.deepEqual(rows[0].input,input);assert.equal(rows[0].pay,'average');assert.equal(rows[1].pay,'custom');
  assert.deepEqual(oldScenarios('no es json'),[]);assert.deepEqual(oldScenarios(null),[]);assert.deepEqual(oldScenarios('{}'),[]);
});

test('scenarios are saved per store, only by who can edit, with a limit',async()=>{
  const {pg,driver}=await createTestDatabase();setDatabase(driver);
  const call=(method,body)=>api[method](new Request('http://localhost/api/simulations',{method,headers:{'content-type':'application/json',origin:'http://localhost'},...(body?{body:JSON.stringify(body)}:{})}));
  try {
    for(const id of ['s','other'])await pg.query("INSERT INTO accounts (user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES ($1,$2,'Owner','Store',$3,$3,$3)",[id,`${id}@example.invalid`,STAMP]);
    globalThis.__simUser={id:'s',email:'s@example.invalid',role:'owner'};
    const saved=await call('POST',{scenarios:[{name:'Combo',channel:'tiendanube',input,items:[{id:'a',name:'Deos',quantity:2,cost:7000,price:54999}],pay:'6',ads:{on:true,cost:9000.5},plan:{units:50,extra:10000}},{name:'Dos',channel:'mercadolibre',input,meli:{item:'MLA123',type:'gold_pro'}}]});
    assert.equal(saved.status,200);
    const {scenarios}=await saved.json();
    assert.deepEqual(scenarios.map(row=>row.name),['Dos','Combo']);assert.deepEqual(scenarios[1].input,input);assert.equal(scenarios[1].ads.cost,9000.5);assert.equal(scenarios[0].meli.item,'MLA123');
    assert.equal((await call('POST',{scenarios:[{name:'',channel:'tiendanube',input}]})).status,400);
    assert.equal((await call('POST',{scenarios:[{name:'x',channel:'tiendanube',input:{...input,price:-1}}]})).status,400);
    globalThis.__simUser={id:'other',email:'o@example.invalid',role:'owner'};
    assert.deepEqual((await (await call('GET')).json()).scenarios,[]);assert.equal((await call('DELETE',{id:scenarios[0].id})).status,404,'no se borra lo de otra tienda');
    globalThis.__simUser={id:'s',email:'s@example.invalid',role:'member'};
    assert.equal((await call('GET')).status,200);assert.equal((await call('POST',{scenarios:[{name:'x',channel:'tiendanube',input}]})).status,403);
    globalThis.__simUser={id:'s',email:'s@example.invalid',role:'owner'};
    assert.equal((await (await call('DELETE',{id:scenarios[0].id})).json()).scenarios.length,1);
    const many=Array.from({length:12},(_,index)=>({name:`n${index}`,channel:'tiendanube',input}));
    assert.equal((await call('POST',{scenarios:many})).status,200);assert.equal((await call('POST',{scenarios:many})).status,200);
    assert.equal((await call('POST',{scenarios:many})).status,409);assert.equal((await (await call('GET')).json()).scenarios.length,25);assert.ok(MAX_SCENARIOS===30);
  } finally {setDatabase(null);await pg.close();}
});
