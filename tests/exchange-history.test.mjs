import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';

// Dólar histórico para la publicidad en dólares: si la fuente está caída no se espera en cada pedido,
// y con cotizaciones guardadas se actualiza en segundo plano.
const fake=globalThis.rentiaFakeRates={coverage:{},points:{},fetch:null,fetches:0};
const module=source=>`data:text/javascript,${encodeURIComponent(source)}`;
registerHooks({resolve(specifier,context,next){
  if(specifier==='../db/ad-spend')return {url:module('const f=globalThis.rentiaFakeRates;export const getExchangeRateCoverage=async house=>f.coverage[house]||{last:null,fetchedAt:null};export const getExchangeRatePoints=async house=>f.points[house]||[];export const saveExchangeRatePoints=async(house,points)=>{f.points[house]=points;f.coverage[house]={last:points.at(-1).date,fetchedAt:new Date().toISOString()};};'),shortCircuit:true};
  if(specifier==='../lib/exchange-rate-provider')return {url:module('export const fetchRateJson=async url=>{globalThis.rentiaFakeRates.fetches++;return globalThis.rentiaFakeRates.fetch(url);};'),shortCircuit:true};
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
}});
const {usdRatePoints}=await import('../server/exchange-history.ts');

test('when the quote source is down, it is not awaited again on every request',async t=>{
  t.mock.timers.enable({apis:['Date'],now:Date.parse('2026-12-20T15:00:00Z')});
  fake.fetches=0;fake.fetch=async()=>{throw new Error('down');};
  const warn=t.mock.method(console,'warn',()=>undefined);
  assert.deepEqual(await usdRatePoints('oficial'),[]);
  assert.equal(fake.fetches,1);
  // Pasó la caché de 10 minutos, pero falló hace menos de 3 horas: no se vuelve a intentar.
  t.mock.timers.tick(11*60*1000);
  await usdRatePoints('oficial');
  assert.equal(fake.fetches,1);
  t.mock.timers.tick(3*60*60*1000);
  await usdRatePoints('oficial');
  assert.equal(fake.fetches,2);
  assert.equal(warn.mock.callCount(),2);
});

test('with saved quotes, an old history is refreshed in the background, not awaited',async t=>{
  t.mock.timers.enable({apis:['Date'],now:Date.parse('2026-12-20T15:00:00Z')});
  const saved=[{date:'2026-12-10',sell:1050}];
  fake.points.bolsa=saved;fake.coverage.bolsa={last:'2026-12-10',fetchedAt:'2026-12-10T12:00:00Z'};
  let release;fake.fetches=0;fake.fetch=()=>new Promise(resolve=>{release=resolve;});
  assert.deepEqual(await usdRatePoints('mep'),saved,'answers with what is saved');
  assert.equal(fake.fetches,1);
  release([{casa:'bolsa',fecha:'2026-12-19',compra:1100,venta:1150}]);
  for(let index=0;index<5;index++)await new Promise(resolve=>setImmediate(resolve));
  // Cuando termina se guarda y la próxima consulta ya trae lo nuevo (se borra la caché).
  assert.equal(fake.coverage.bolsa.last,'2026-12-19');
  assert.deepEqual((await usdRatePoints('mep')).map(point=>point.date),['2026-12-19']);
});
