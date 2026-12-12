import test from 'node:test';
import assert from 'node:assert/strict';

// Simulador de precio de Mercado Libre: lectura de las tarifas y cálculo de cuánto queda por venta.
const {parseSaleFee,parseShippingCost,simulateMeliPrice}=await import('../lib/meli-price-calc.ts');

test('price simulator parses Mercado Libre tariffs and keeps the fixed fee inside the sale fee',()=>{
  assert.deepEqual(parseSaleFee([[{listing_type_id:'gold_pro',sale_fee_amount:9},{listing_type_id:'gold_special',sale_fee_amount:850,sale_fee_details:{percentage_fee:13,fixed_fee:200}}]],'gold_special'),{saleFee:850,percentage:13,fixedFee:200});
  assert.equal(parseSaleFee([],'gold_special'),null);
  assert.deepEqual(parseShippingCost({coverage:{all_country:{list_cost:8106.49,billable_weight:5828},discount:{rate:0.4}}}),{cost:8106.49,billableWeight:5828,discountRate:0.4});
  const result=simulateMeliPrice({price:10000,saleFee:1600,percentage:14,fixedFee:200,freeShipping:false,mandatoryFree:false,shipping:0,shippingKnown:true,billableWeight:null},{unitCost:4000,taxRate:0.03,otherRate:0});
  assert.equal(result.beforeCost,10000-1600-300);
  assert.equal(result.profit,10000-1600-300-4000);
  assert.deepEqual(result.lines.map(line=>[line.key,line.amount]),[['commission',-1400],['fixed',-200],['taxes',-300],['product',-4000]]);
});
