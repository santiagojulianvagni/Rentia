import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {registerHooks} from 'node:module';

// Arreglos del recorrido de un cliente nuevo (26/12/2026): registro, costos desde Excel, pago y gráfico.
registerHooks({resolve(specifier,context,next){
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
}});
const {MONTHLY_ORDERS,missingStoreFields}=await import('../lib/business-profile.ts');
const {buildCostImport,costTemplate,guessCostMapping}=await import('../lib/cost-import.ts');
const {parseCsv}=await import('../lib/sales-import.ts');
const {checkoutProblem,checkoutReason}=await import('../lib/checkout-problem.ts');
const {paymentMethodLabel}=await import('../lib/payment-methods.ts');
const read=path=>readFile(new URL(`../${path}`,import.meta.url),'utf8');

const complete={name:'Ana',store:'Casa',category:'moda',monthlyOrders:MONTHLY_ORDERS[0][0],taxCondition:'no_se',acceptTerms:true};
test('sign-up names exactly what is missing',()=>{
  assert.deepEqual(missingStoreFields(complete),[]);
  assert.deepEqual(missingStoreFields({...complete,acceptTerms:false}),['Aceptar los Términos y la Política de privacidad']);
  assert.deepEqual(missingStoreFields({...complete,name:' ',taxCondition:''}),['Escribir tu nombre','Elegir tu condición fiscal']);
});

test('sign-up buttons are only disabled while saving, and "up to 100" counts from the start',async()=>{
  const page=await read('app/onboarding/page.tsx');
  assert.match(page,/useState<string>\(MONTHLY_ORDERS\[0\]\[0\]\)/);
  assert.doesNotMatch(page,/disabled=\{saving\|\|!acceptTerms\}|disabled=\{saving\|\|!channels\.length\}/);
});

const catalog=[
  {variant_id:11,sku:'CAMA-01',product_name:'Cama nórdica',manual_cost:null,effective_cost:0},
  {variant_id:12,sku:'COL-R',product_name:'Collar',manual_cost:4500,effective_cost:4500},
  {variant_id:13,sku:'COL-A',product_name:'Collar',manual_cost:null,effective_cost:0},
  {variant_id:14,sku:null,product_name:'Shampoo',manual_cost:null,effective_cost:0},
];
const run=text=>{const rows=parseCsv(text);return buildCostImport(rows,guessCostMapping(rows),catalog);};

test('costs file: columns are recognized and products matched by SKU, then by name',()=>{
  const result=run('Artículo;Código;Precio de venta;Costo\ncama nordica;cama-01;45.000;$ 22.000\nSHAMPOO;;8.000;3.800,50\nCollar rojo;COL-R;9000;4700\nOtra cosa;ZZZ;1;10\n');
  assert.deepEqual(result.updates,[{variantId:11,cost:22000},{variantId:14,cost:3800.5},{variantId:12,cost:4700}]);
  assert.deepEqual(result.unmatched,[{row:5,label:'Otra cosa'}]);
  // Por nombre, el costo vale para todas las variantes con ese nombre.
  assert.deepEqual(run('Producto;Costo\nCollar;5000\n').updates.map(item=>item.variantId),[12,13]);
});

test('costs file: a SKU wins over the name; contradictions, blanks and unreadable costs are not used',()=>{
  assert.deepEqual(run('Producto;SKU;Costo\nCollar;;5000\nCollar;COL-A;6000\n').updates,[{variantId:12,cost:5000},{variantId:13,cost:6000}]);
  const clash=run('SKU;Costo\nCAMA-01;100\nCAMA-01;200\n');
  assert.deepEqual(clash.updates,[]);assert.deepEqual(clash.conflicts,['Cama nórdica']);
  const bad=run('SKU;Costo\nCAMA-01;consultar\nCOL-R;\nCOL-A;-5\n');
  assert.deepEqual(bad.updates,[]);assert.equal(bad.empty,1);assert.equal(bad.invalid.length,2);
});

test('the downloadable costs sheet can be uploaded back as is',()=>{
  const rows=parseCsv(costTemplate([...catalog,{variant_id:15,sku:'=1+1',product_name:'Con "comillas"; y punto y coma',manual_cost:null,effective_cost:1234.5}]));
  assert.deepEqual(rows[0],['Código Rentia','Producto','SKU','Costo']);
  const result=buildCostImport(rows,guessCostMapping(rows),[...catalog,{variant_id:15,sku:'=1+1',product_name:'x',manual_cost:null,effective_cost:0}]);
  assert.deepEqual(result.updates,[{variantId:12,cost:4500},{variantId:15,cost:1234.5}]);
  assert.equal(rows[5][2],"'=1+1",'un texto que empieza con = no se ejecuta como fórmula');
});

test('a rejected payment explains why, inside the payment window',async()=>{
  assert.equal(checkoutReason('mercadopago_400_Payer and collector cannot be the same user'),'same_account');
  assert.equal(checkoutReason('mercadopago_400_Both payer and collector must be real or test users'),'test_account');
  assert.equal(checkoutReason('mercadopago_400_User bad request'),'payer_email');
  assert.equal(checkoutReason('mercadopago_500_'),'unknown');
  assert.match(checkoutProblem('same_account','Mercado Pago'),/otra cuenta/);
  assert.match(checkoutProblem(undefined,'Shopify'),/^Shopify no nos dejó abrir el pago\. No se te cobró nada\./);
  const section=await read('app/panel/sections/subscription.tsx');
  assert.match(section,/error=\{checkoutError\}/);
  const plans=await read('components/plan-configurator.tsx');
  assert.match(plans,/plan\.id==='enterprise'\|\|!checkoutEnabled\?'Solo guardamos tu preferencia/);
});

test('payment method: Tiendanube "not-provided" is shown in Spanish',()=>{
  assert.equal(paymentMethodLabel('not-provided'),'No informado');
  assert.equal(paymentMethodLabel('Not provided'),'No informado');
});
