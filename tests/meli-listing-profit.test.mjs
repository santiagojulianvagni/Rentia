import test from 'node:test';
import assert from 'node:assert/strict';
import {meliListings,breakEvenPrice,netWithQuote,nextTry,lowerTry,meliItemOf,roundUp} from '../lib/meli-listing-profit.ts';

// Publicaciones de Mercado Libre que pierden plata, con lo que Mercado Libre cobró de verdad.
const row=(variant,values)=>({provider:'mercadolibre',external_variant_id:variant,product_name:'Pack X10 Mascarilla',units_sold:2,revenue:69998,commission_cost:19880,shipping_cost:33160,product_cost:20000,tax_cost:2100,additional_cost:0,effective_cost:10000,commission_pending:false,...values});

test('one row per listing, with the real fee, shipping and cost per sale',()=>{
  const result=meliListings([
    row('MLA111:1',{}),
    row('MLA111:2',{units_sold:1,revenue:34999,commission_cost:9940,shipping_cost:16580,product_cost:10000,tax_cost:1050}),
    row('MLA222',{product_name:'Inhalador',units_sold:7,revenue:69993,commission_cost:19878,shipping_cost:0,product_cost:17500,tax_cost:2100}),
    {...row('MLA333',{}),provider:'tiendanube'},
    row('MLA444',{units_sold:0,revenue:0}),
    row('V-1',{}),
  ],{adSpend:0,withAds:true,withTax:true});
  assert.deepEqual(result.listings.map(item=>item.id),['MLA111','MLA222'],'store products, listings without sales and non-ML ids are left out');
  const pack=result.listings[0];
  assert.equal(pack.units,3);assert.equal(pack.revenue,104997);
  assert.equal(pack.net,104997-29820-49740-30000-3150);
  assert.equal(pack.state,'pierde');
  assert.ok(Math.abs(pack.perSale.price-34999)<1e-6);
  assert.ok(Math.abs(pack.perSale.ship-16580)<1e-6);
  assert.equal(result.listings[1].state,'gana');
  assert.equal(result.losing,1);assert.equal(result.lost,pack.net);
  assert.equal(result.fees,29820+19878);
  // Sin restar impuestos, cambia lo que queda.
  assert.equal(meliListings([row('MLA111',{})],{adSpend:0,withAds:true,withTax:false}).listings[0].net,69998-19880-33160-20000);
});

test('Mercado Ads spend is split by what each listing sold, and can be left out',()=>{
  const rows=[row('MLA1',{revenue:75000,commission_cost:0,shipping_cost:0,product_cost:0,tax_cost:0,effective_cost:1}),row('MLA2',{revenue:25000,commission_cost:0,shipping_cost:0,product_cost:0,tax_cost:0,effective_cost:1})];
  const withAds=meliListings(rows,{adSpend:10000,withAds:true,withTax:true});
  const byId=Object.fromEntries(withAds.listings.map(item=>[item.id,item]));
  assert.equal(byId.MLA1.ads,7500);assert.equal(byId.MLA2.ads,2500);
  assert.equal(byId.MLA1.net,67500);assert.equal(byId.MLA1.perSale.ads,3750);
  assert.equal(meliListings(rows,{adSpend:10000,withAds:false,withTax:true}).listings.find(item=>item.id==='MLA1').net,75000);
});

test('listings without cost or with a pending Mercado Libre fee are not judged',()=>{
  const result=meliListings([row('MLA1',{product_cost:0,effective_cost:0}),row('MLA2',{commission_pending:true}),row('MLA3',{revenue:100000,commission_cost:10000,shipping_cost:0,product_cost:85000,tax_cost:0})],{adSpend:0,withAds:true,withTax:true});
  assert.deepEqual(result.listings.map(item=>[item.id,item.state]),[['MLA3','limite'],['MLA2','incompleto'],['MLA1','incompleto']],'incomplete ones go last');
  assert.equal(result.losing,0);
});

test('break-even price with the same fee % and shipping, and the next prices to try with a real quote',()=>{
  const sale={price:34999,fee:9940,ship:16580,cost:10000,tax:1050,other:0,ads:0};
  // (16.580 + 10.000) / (1 − 0,284 − 0,03) = 38.746,4 → 38.750
  const even=breakEvenPrice(sale);
  assert.equal(even,roundUp(26580/(1-(9940+1050)/34999)));
  assert.equal(even,38750);
  assert.equal(breakEvenPrice({...sale,price:0}),null);
  assert.equal(breakEvenPrice({...sale,fee:34000}),null,'fees take the whole price');
  // Con la cotización de Mercado Libre a ese precio (cargo y envío reales).
  const net=netWithQuote(38750,{saleFee:11005,shipping:16580},sale);
  assert.ok(Math.abs(net-(38750-11005-16580-10000-38750*1050/34999))<1e-6,'taxes at the same rate the sales paid');
  assert.equal(nextTry(38750,10,{saleFee:11005},sale),38750,'already not losing');
  assert.ok(nextTry(38750,-500,{saleFee:11005},sale)>38750);
  assert.ok(lowerTry(38750,2000,{saleFee:11005},sale)<38750);
  assert.equal(lowerTry(38750,0,{saleFee:11005},sale),38750);
});

test('the listing id comes from the variant id',()=>{
  assert.equal(meliItemOf('MLA1234:5678'),'MLA1234');
  assert.equal(meliItemOf('MLA1234'),'MLA1234');
  assert.equal(meliItemOf('12345'),null);
});

test('taxes come from the store setting when it is known, not from the past sales',()=>{
  // Impuestos cargados "solo desde hoy": las ventas viejas no tienen impuestos, pero la tienda paga 3 %.
  const rows=[row('MLA555',{units_sold:2,revenue:100000,commission_cost:15000,shipping_cost:0,product_cost:40000,tax_cost:0})];
  const store=meliListings(rows,{adSpend:0,withAds:true,withTax:true,taxRate:0.03}).listings[0];
  assert.equal(store.net,100000-15000-40000-3000);assert.equal(store.perSale.tax,1500);
  // Confirmó que no paga impuestos por venta: 0 aunque las ventas tuvieran.
  assert.equal(meliListings([row('MLA555',{tax_cost:2100})],{adSpend:0,withAds:true,withTax:true,taxRate:0}).listings[0].perSale.tax,0);
  // Apagado, o sin el dato de la tienda (se usan los de las ventas).
  assert.equal(meliListings(rows,{adSpend:0,withAds:true,withTax:false,taxRate:0.03}).listings[0].net,45000);
  assert.equal(meliListings([row('MLA555',{})],{adSpend:0,withAds:true,withTax:true,taxRate:null}).listings[0].perSale.tax,1050);
});
