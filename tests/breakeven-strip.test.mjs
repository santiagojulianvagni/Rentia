import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';

// Los módulos de lib importan sin extensión ('./ad-allocation'): se resuelven a .ts.
registerHooks({resolve(specifier,context,next){
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
}});
const {breakEvenStrip,breakEvenMeter,roasSentence}=await import('../lib/breakeven-strip.ts');

const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,`${a} ≠ ${b}`);

test('the dashboard strip shows the same numbers as the Publicidad card',()=>{
  // Margen antes de publicidad 50 %: mínimo 2x. Publicidad 40.000 sobre 100.000 de ventas: ROAS 2,5x.
  const data=breakEvenStrip({revenue:100_000,orders:10,profitBeforeAds:50_000,adSpend:40_000});
  close(data.min,2);close(data.roas,2.5);
  assert.equal(data.verdict,'rentable');
  close(data.profit,1_000); // (50.000 − 40.000) ÷ 10 pedidos
});

test('the strip hides without ads, orders or margin before ads',()=>{
  assert.equal(breakEvenStrip({revenue:100_000,orders:10,profitBeforeAds:50_000,adSpend:0}),null);
  assert.equal(breakEvenStrip({revenue:100_000,orders:0,profitBeforeAds:50_000,adSpend:10_000}),null);
  assert.equal(breakEvenStrip({revenue:100_000,orders:10,profitBeforeAds:0,adSpend:10_000}),null);
  assert.equal(breakEvenStrip({revenue:100_000,orders:10,profitBeforeAds:-5_000,adSpend:10_000}),null);
});

test('a losing ROAS keeps a negative profit per order',()=>{
  const data=breakEvenStrip({revenue:100_000,orders:4,profitBeforeAds:30_000,adSpend:50_000});
  assert.equal(data.verdict,'pierde');
  close(data.profit,-5_000);
});

test('the meter places your ROAS and the minimum on the same scale',()=>{
  // Escala hasta el doble del mínimo: mínimo a la mitad.
  const near=breakEvenMeter(1.59,1.81);
  close(near.mark,50);close(near.fill,1.81/3.18*100);
  // Si tu ROAS pasa el doble del mínimo, la escala crece para que la barra no se salga.
  const far=breakEvenMeter(2,6);
  close(far.fill,100/1.15);close(far.mark,2/6.9*100);
  assert.ok(far.fill<=100&&far.mark>=0);
});

test('the ROAS sentence follows the same verdict as the chip',()=>{
  assert.equal(roasSentence(1.81,1.59),'Estás arriba del mínimo, pero cerca.');
  assert.equal(roasSentence(1.55,1.59),'Estás apenas abajo del mínimo.');
  assert.equal(roasSentence(3,1.59),'Estás bien arriba del mínimo.');
  assert.equal(roasSentence(1,1.59),'Estás abajo del mínimo: la publicidad se come la ganancia.');
});
