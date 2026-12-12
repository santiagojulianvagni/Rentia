import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';

registerHooks({resolve(specifier,context,next){
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
}});

const core=await import('../lib/shopify-core.ts');

test('the store address is accepted the way people usually copy it',()=>{
  for (const input of ['casa-norte','Casa-Norte.myshopify.com','https://casa-norte.myshopify.com/admin/orders','https://admin.shopify.com/store/casa-norte/products',' casa-norte.myshopify.com/ '])
    assert.equal(core.normalizeShopDomain(input),'casa-norte.myshopify.com',input);
  // Un dominio propio no identifica la tienda en Shopify, ni se aceptan direcciones de otros sitios.
  for (const input of ['casanorte.com.ar','casa-norte.myshopify.com.evil.com','','../admin','mi tienda']) assert.equal(core.normalizeShopDomain(input),null,input);
});

test('payment states map to the ones Rentia counts',()=>{
  assert.deepEqual(['PAID','PARTIALLY_REFUNDED','REFUNDED','VOIDED','EXPIRED','AUTHORIZED','PENDING','PARTIALLY_PAID'].map(core.shopifyPaymentStatus),['paid','paid','refunded','voided','voided','authorized','pending','pending']);
});

test('tokens with expiration are renewed a minute before they expire',()=>{
  const now=Date.parse('2026-12-12T12:00:00Z');
  const token=core.tokenFromResponse({access_token:'a',refresh_token:'r',expires_in:3600},now);
  assert.equal(core.tokenNeedsRefresh(token,now),false);
  assert.equal(core.tokenNeedsRefresh(token,now+3550*1000),true);
  assert.deepEqual(core.parseToken(core.serializeToken(token)),token);
  // Un token sin vencimiento (el formato de siempre) nunca pide renovación.
  assert.equal(core.tokenNeedsRefresh(core.parseToken('shpat_plain'),now+1e12),false);
});

test('later imports only ask for what changed since the last one',()=>{
  const first=core.newShopifyImport(null,new Date('2026-12-01T00:00:00Z'));
  assert.equal(first.since,null);
  assert.match(core.shopifySearch(first.since,'2025-12-01T00:00:00.000Z',first.until),/^created_at:>=/);
  const next=core.newShopifyImport({...first,done:true},new Date('2026-12-02T00:00:00Z'));
  assert.equal(next.since,'2026-11-30T23:55:00.000Z','cinco minutos de margen');
  assert.match(core.shopifySearch(next.since,'x',next.until),/^updated_at:>='2026-11-30T23:55:00.000Z'/);
});

test('an order without lines left (all removed) keeps no items',()=>{
  const order=core.normalizeShopifyOrder({legacyResourceId:'5',name:'#5',displayFinancialStatus:'PAID',lineItems:{nodes:[{id:'gid://shopify/LineItem/1',quantity:1,currentQuantity:0,name:'Quitado'}]}},new Map());
  assert.deepEqual(order.items,[]);
  assert.equal(order.shippingCost,null,'el envío usa el costo configurado');
});
