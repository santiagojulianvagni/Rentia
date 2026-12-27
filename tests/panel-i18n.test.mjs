import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {registerHooks} from 'node:module';
import test from 'node:test';

registerHooks({resolve(specifier,context,next){
  try { return next(specifier,context); } catch(error) { if(specifier.startsWith('.'))return next(`${specifier}.ts`,context); throw error; }
}});
const {buildDictionary,translateText}=await import('../lib/ui-translate.ts');
const {AREA_LABELS,PROFILES}=await import('../lib/team-permissions.ts');
const {PAYMENT_LABELS,ACCOUNT_LABELS}=await import('../lib/imports.ts');
const read=lang=>JSON.parse(readFileSync(new URL(`../lib/i18n/ui-${lang}.json`,import.meta.url),'utf8'));
const source=file=>readFileSync(new URL(`../${file}`,import.meta.url),'utf8');
const raw={en:read('en'),pt:read('pt')};
const dictionary={en:buildDictionary('en',raw.en),pt:buildDictionary('pt',raw.pt)};

test('las dos traducciones tienen las mismas frases y las mismas partes variables',()=>{
  assert.deepEqual(Object.keys(raw.en).filter(key=>!(key in raw.pt)),[]);
  assert.deepEqual(Object.keys(raw.pt).filter(key=>!(key in raw.en)),[]);
});

test('todos los nombres del menú están en inglés y portugués',()=>{
  const menu=source('app/panel/shared.tsx').match(/\{id:'[^']+',label:'[^']+'/g).map(item=>item.split("label:'")[1].slice(0,-1));
  // Nombres que se escriben igual en los tres idiomas.
  const same=['Dashboard','Cashflow','Mercado Pago'];
  assert.ok(menu.length>=25&&menu.includes('Facturación ARCA')&&menu.includes('Importaciones'));
  for(const name of menu.filter(name=>!same.includes(name)))for(const lang of ['en','pt'])assert.ok(raw[lang][name],`${lang}: ${name}`);
});

test('Equipo, Importaciones y Plata disponible: las etiquetas se traducen',()=>{
  // Se escriben igual en el otro idioma.
  const same=new Set(['Mercado Pago','Marketing']);
  const labels=[...Object.values(AREA_LABELS).flatMap(area=>typeof area==='string'?[area]:Object.values(area)),...PROFILES.flatMap(profile=>[profile.label,profile.hint]),...Object.values(PAYMENT_LABELS),...Object.values(ACCOUNT_LABELS)].filter(text=>typeof text==='string'&&!same.has(text));
  assert.ok(labels.length>25);
  for(const lang of ['en','pt'])for(const label of labels)assert.ok(raw[lang][label],`${lang}: ${label}`);
});

test('las frases armadas con datos se traducen enteras',()=>{
  const cases=[
    ['1.800 unidades · llega el 10 de febrero de 2027','1,800 units · arrives February 10, 2027','1.800 unidades · chega em 10 de fevereiro de 2027'],
    ['Mañana vence saldo de Fundas: US$ 900','Due tomorrow: balance for Fundas: US$ 900','Amanhã vence saldo de Fundas: US$ 900'],
    ['Aprobar 3 y emitir','Approve 3 and issue','Aprovar 3 e emitir'],
    ['Factura B 00004-00000012','Invoice B 00004-00000012','Fatura B 00004-00000012'],
    ['2 productos + envío','2 products + shipping','2 produtos + frete'],
    ['Tus importaciones','Your imports','Suas importações'],
    ['Simulador de precio','Price simulator','Simulador de preço'],
  ];
  for(const [es,en,pt] of cases){assert.equal(translateText(dictionary.en,es),en);assert.equal(translateText(dictionary.pt,es),pt);}
});

test('los nombres que puso cada tienda no se traducen',()=>{
  for(const name of ['Video A','Campaña Verano 2027','Cuenta principal'])for(const lang of ['en','pt'])assert.equal(translateText(dictionary[lang],name),null,`${lang}: ${name}`);
});

test('los textos sueltos del panel se traducen y los importes no cambian de formato',()=>{
  const cases=[
    ['Día 27 de 31','Day 27 of 31','Dia 27 de 31'],
    ['33 de 33 órdenes','33 of 33 orders','33 de 33 pedidos'],
    ['14 ventas · las 2 reembolsadas','14 sales · all 2 refunded','14 vendas · as 2 reembolsadas'],
    [' · las 2 reembolsadas',' · all 2 refunded',' · as 2 reembolsadas'],
    ['Venta del 25 may · reembolsada · $ 49.202 · «no le llegó el producto»','Sale on May 25 · refunded · ARS\u00a049,202 · «the product did not arrive»','Venda de 25 mai · reembolsada · $ 49.202 · «o produto não chegou»'],
    ['Más de ARS 100,000','More than ARS 100,000','Mais de ARS 100,000'],
    ['ARS 79,000 por mes','ARS 79,000 per month','ARS 79,000 por mês'],
    ['Punto de retiro','Pickup point','Ponto de retirada'],
    ['Mercado Libre y Facturación externa','Mercado Libre and External revenue',`Mercado Libre e ${raw.pt['Facturación externa']}`],
  ];
  for(const [es,en,pt] of cases){assert.equal(translateText(dictionary.en,es),en);assert.equal(translateText(dictionary.pt,es),pt);}
  // "ARS 79,000" ya está en formato inglés: leído como decimal en español quedaría 79.000.
  assert.equal(translateText(dictionary.en,' de ARS 79,000'),' of ARS 79,000');
  assert.equal(translateText(dictionary.en,'1,60x'),'1.60x');
  for(const name of ['Tienda Sol por mes','Más de mi marca'])assert.equal(translateText(dictionary.en,name),null,name);
});

test('en inglés los importes en formato argentino pasan a "ARS 110,000"',()=>{
  const cases=[
    ['$ 110.000','ARS\u00a0110,000'],['− $ 8.500','− ARS\u00a08,500'],['$90.000','ARS\u00a090,000'],['$ 1,2 M','ARS\u00a01.2 M'],['$ 500','ARS\u00a0500'],
    ['US$ 1.200','US$ 1,200'],['ARS 1.234.567','ARS 1,234,567'],['1 USD = $ 1.655,00','1 USD = ARS 1,655.00'],
    ['USD 15 × $1.480 = ARS 22.200','USD 15 × ARS\u00a01,480 = ARS 22,200'],
    ['2 ventas con reclamo · 2 reembolsadas · $ 110.000.','2 sales with a claim · 2 refunded · ARS 110,000.'],
    ['1.234 órdenes','1,234 orders'],['1,88x / 1,77x','1.88x / 1.77x'],
    // Las cuentas por cada peso de publicidad conservan el signo, como el resto de la frase.
    ['$ 1,60','$ 1.60'],
  ];
  for(const [es,en] of cases)assert.equal(translateText(dictionary.en,es),en);
  // Lo que ya está en inglés, los nombres de los productos y los números sueltos (un código) no se tocan.
  for(const text of ['1,600','-12,345','1,234,567','ARS 79,000','USD 1,234.50','$1,200','Gift Card $ 10.000','79.000'])assert.equal(translateText(dictionary.en,text),null,text);
  // En portugués el formato es el mismo que en español.
  assert.equal(translateText(dictionary.pt,'$ 110.000'),null);
});

test('la reputación de Mercado Libre en portugués concuerda en género',()=>{
  const text='Para subir a naranja, tus reclamos tienen que bajar a 6 % o menos de tus ventas, y tus cancelaciones a 1 %.';
  assert.equal(translateText(dictionary.pt,text),'Para subir para laranja, suas reclamações precisam baixar para 6 % ou menos das suas vendas, e seus cancelamentos para 1 %.');
  for(const value of Object.values(raw.pt))assert.doesNotMatch(value,/seus reclamações/);
});
