import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {registerHooks} from 'node:module';
registerHooks({resolve(specifier,context,next){try{return next(specifier,context);}catch(error){if(specifier.startsWith('.'))return next(`${specifier}.ts`,context);throw error;}}});
const {buildDictionary,translateText}=await import('../lib/ui-translate.ts');
const {fileNameIn}=await import('../lib/download-language.ts');
const {buildCostImport,costTemplate,guessCostMapping}=await import('../lib/cost-import.ts');
const {PAYMENT_LABELS,RETURNED_LABEL,adStatusLabel,orderPaymentLabel,paymentLabel}=await import('../lib/order-status.ts');
const {parseCsv}=await import('../lib/sales-import.ts');
const read=path=>readFileSync(new URL(`../${path}`,import.meta.url),'utf8');
const sayers=Object.fromEntries(['en','pt'].map(lang=>{const dictionary=buildDictionary(lang,JSON.parse(read(`lib/i18n/ui-${lang}.json`)));return [lang,text=>translateText(dictionary,text)];}));

test('every title of the Excel downloads has its English and Portuguese version',()=>{
  const files=['components/panel/inventory.tsx','components/panel/stock-depots.tsx','components/panel/stock-order.tsx','app/panel/sections/advertising.tsx','app/panel/sections/products.tsx','app/panel/sections/reports.tsx','components/product-ads.tsx','components/panel/income-statement.tsx'];
  let checked=0;
  for(const file of files) {
    const source=read(file);
    // Listas de títulos y textos fijos: ['Producto','SKU',…] y say('…').
    const titles=[...source.matchAll(/\[((?:'[^'\n]+',?){3,})(?:\]|\.\.\.)/g)].flatMap(match=>[...match[1].matchAll(/'([^']+)'/g)].map(item=>item[1])).concat([...source.matchAll(/\bsay\('([^']+)'\)/g)].map(match=>match[1]));
    assert.ok(titles.length,file);
    for(const title of titles.filter(value=>/[a-z]{3}/.test(value)&&/^[A-ZÁÉÍÓÚ%]/.test(value)&&!['Meta Ads','Product Ads'].includes(value)))for(const lang of ['en','pt']){assert.ok(sayers[lang](title),`${file}: "${title}" en ${lang}`);checked++;}
  }
  assert.equal(sayers.en('Detalle por canal'),'Breakdown by channel');assert.equal(sayers.pt('Detalle por canal'),'Detalhe por canal');
  assert.ok(checked>120,String(checked));
});

test('the report rows are translated whole, with their amounts untouched',()=>{
  assert.equal(sayers.en('Facturación 1200.50 · Ganancia 300.00 (provisoria si faltan costos) · Publicidad 90.00 · Órdenes 4'),'Revenue 1200.50 · Profit 300.00 (provisional if costs are missing) · Advertising 90.00 · Orders 4');
  assert.equal(sayers.pt('Facturación 1200.50 · Ganancia Pendiente (órdenes completas, ajustes y publicidad conocida) · Publicidad 90.00 · Órdenes 4'),'Faturamento 1200.50 · Lucro Pendente (pedidos completos, ajustes e publicidade conhecida) · Publicidade 90.00 · Pedidos 4');
});

test('the costs sheet downloaded in any language can be uploaded back',()=>{
  const catalog=[{variant_id:11,sku:'CAMA-01',product_name:'Cama',manual_cost:null,effective_cost:0},{variant_id:12,sku:'COL-R',product_name:'Collar',manual_cost:null,effective_cost:4500.5}];
  for(const [lang,headers] of [['en',['Rentia code','Product','SKU','Cost']],['pt',['Código Rentia','Produto','SKU','Custo']]]) {
    const rows=parseCsv(costTemplate(catalog,text=>sayers[lang](text)||text));
    assert.deepEqual(rows[0],headers);assert.equal(rows[1][1],'Cama');
    assert.deepEqual(guessCostMapping(rows),{headerRow:0,code:0,sku:2,name:1,cost:3});
    assert.deepEqual(buildCostImport(rows,guessCostMapping(rows),catalog).updates,[{variantId:12,cost:4500.5}]);
  }
});

test('file names follow the language and stay the same in Spanish',()=>{
  assert.equal(fileNameIn('rentia-productos-últimos-30 días.csv','es'),'rentia-productos-últimos-30 días.csv');
  assert.equal(fileNameIn('rentia-informe-combined-30-dias.csv','en'),'rentia-report-combined-30-days.csv');
  assert.equal(fileNameIn('rentia-estado-de-resultados-2026-12.csv','pt'),'rentia-demonstrativo-de-resultados-2026-12.csv');
});

test('the status column uses the same words as the screen, never internal codes',()=>{
  for(const label of [...Object.values(PAYMENT_LABELS),RETURNED_LABEL])for(const lang of ['en','pt'])assert.equal(label[lang],sayers[lang](label.es),label.es);
  assert.equal(paymentLabel('paid'),'Pagada');assert.equal(paymentLabel('PAID','en'),'Paid');
  assert.equal(paymentLabel(''),'—');assert.equal(paymentLabel('constructor'),'constructor');
  assert.equal(orderPaymentLabel({payment_status:'refunded'},'pt'),'Devolvida');
  assert.deepEqual(['active','paused','hold'].map(adStatusLabel),['Activa','Pausada','hold']);
});
