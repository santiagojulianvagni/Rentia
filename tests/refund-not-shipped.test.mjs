import test from 'node:test';
import assert from 'node:assert/strict';

const {readRefundAdjustment,refundLoss}=await import('../lib/refund-adjustment.ts');

const base={version:1,shipping:0,fees:500,taxes:0,extra:0,confirmedAt:'2026-12-15T10:00:00.000Z'};

test('a full refund before shipping counts only the retained charges, never the product cost',()=>{
  const adjustment=readRefundAdjustment({...base,kind:'full_not_shipped'});
  assert.ok(adjustment);
  assert.equal(refundLoss({payment_status:'refunded',product_cost:10000,positive_product_cost:10000,item_count:1,missing_product_costs:0},adjustment),500);
  // Aunque falte el costo del producto, la pérdida se puede calcular: el producto no salió.
  assert.equal(refundLoss({payment_status:'refunded',product_cost:0,item_count:1,missing_product_costs:1},adjustment),500);
});

test('a full refund where the customer kept the product still counts the product cost',()=>{
  const adjustment=readRefundAdjustment({...base,kind:'full_keep_product'});
  assert.equal(refundLoss({payment_status:'refunded',product_cost:10000,positive_product_cost:10000,item_count:1,missing_product_costs:0},adjustment),10500);
});

test('unknown refund kinds are rejected',()=>{
  assert.equal(readRefundAdjustment({...base,kind:'something_else'}),null);
});
