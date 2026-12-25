import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';

// Los módulos de lib importan sin extensión ('./rounding'): se resuelven a .ts.
registerHooks({resolve(specifier,context,next){
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
}});

const {orderSummary,orderDataFlag}=await import('../lib/order-row-view.ts');

test('Órdenes: la cuenta de arriba da los tres totales y lo que deja cada venta cobrada', () => {
  const summary=orderSummary({profitBeforeAds:2_023_191,adSpend:1_775_088,orders:37});
  assert.equal(summary.sales,37);
  assert.equal(summary.before,2_023_191);
  assert.equal(summary.ads,1_775_088);
  assert.equal(summary.kept,248_103);
  assert.equal(Math.round(summary.beforeEach),54_681);
  assert.equal(Math.round(summary.adsEach),47_975);
  assert.equal(Math.round(summary.keptEach),6_705);
});

test('Órdenes: sin ventas cobradas no hay cuenta por venta; sin publicidad te queda todo', () => {
  assert.equal(orderSummary({profitBeforeAds:0,adSpend:5000,orders:0}),null);
  assert.equal(orderSummary({profitBeforeAds:0,adSpend:0,orders:Number.NaN}),null);
  const noAds=orderSummary({profitBeforeAds:10_000,adSpend:0,orders:2});
  assert.equal(noAds.ads,0);
  assert.equal(noAds.kept,10_000);
  assert.equal(noAds.keptEach,5_000);
  const loss=orderSummary({profitBeforeAds:1_000,adSpend:4_000,orders:2});
  assert.equal(loss.kept,-3_000);
  assert.equal(loss.keptEach,-1_500);
});

test('Órdenes: el aviso aparece solo cuando falta un dato (Completa no se muestra)', () => {
  const ok={items:[{cost_source:'manual'}],commission_source:'Tiendanube · cargo informado',post_sale:null};
  assert.equal(orderDataFlag(ok),null);
  assert.equal(orderDataFlag({...ok,commission_source:'Pago Nube · calculada con tarifa pública'}),null);
  assert.deepEqual(orderDataFlag({...ok,items:[{cost_source:'manual'},{cost_source:'sin_costo'}]}),{label:'Falta costo',tone:'p-a'});
  assert.deepEqual(orderDataFlag({...ok,commission_source:'Sin costo de pago informado'}),{label:'Falta comisión',tone:'p-a'});
  assert.deepEqual(orderDataFlag({...ok,commission_source:'Mercado Libre · cargo pendiente'}),{label:'Falta comisión',tone:'p-a'});
  assert.deepEqual(orderDataFlag({...ok,post_sale:{claims:[{status:'closed'},{status:'opened'}]}}),{label:'Reclamo abierto',tone:'p-r'});
  assert.equal(orderDataFlag({...ok,post_sale:{claims:[{status:'closed'}]}}),null);
  // Falta de costo pesa más que la comisión o el reclamo.
  assert.equal(orderDataFlag({items:[{cost_source:'sin_costo'}],commission_source:'Sin costo de pago informado',post_sale:{claims:[{status:'opened'}]}}).label,'Falta costo');
});
