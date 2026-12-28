import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';

const read=path=>readFileSync(new URL(`../${path}`,import.meta.url),'utf8');
const css=read('app/panel/area-celular.css');

test('las tablas anchas del panel se ven como tarjetas en el celular',()=>{
  const files=['app/panel/sections/advertising.tsx','app/panel/sections/dashboard.tsx','app/panel/sections/products.tsx','app/panel/sections/quality.tsx','components/product-costs.tsx','app/panel/sections/reports.tsx',...['campaign-profit','cashflow','category-summary','customer-origin','event-live','launch-simulator','product-ad-profit','sales-events','utm-tools'].map(name=>`components/panel/${name}.tsx`)];
  for(const file of files){
    const source=read(file);
    assert.match(source,/<CardTable/,file);
    assert.equal(source.split('<CardTable').length,source.split('</CardTable>').length,`${file}: etiquetas parejas`);
  }
  assert.match(css,/\.p-cards td::before\{content:attr\(data-label\)/);
});

test('un encabezado con ayuda adentro lleva el nombre a mano, para que no se mezcle con el texto de la ayuda',()=>{
  const files=[...readdirSync(new URL('../components/panel',import.meta.url)).filter(name=>name.endsWith('.tsx')).map(name=>`components/panel/${name}`),'app/panel/sections/advertising.tsx','app/panel/sections/products.tsx'];
  for(const file of files){
    const source=read(file);
    if(!source.includes('<CardTable'))continue;
    for(const [head] of source.matchAll(/<th\b(?:(?!<\/th>)[\s\S])*?<(?:TermHelp|PgTip)/g))assert.match(head,/data-label=/,`${file}: ${head.slice(0,80)}`);
  }
});

test('los nombres de las tarjetas se traducen y los campos no agrandan la pantalla en el iPhone',()=>{
  assert.match(read('lib/ui-translate.ts'),/ATTRIBUTES=\[[^\]]*'data-label'/);
  assert.match(css,/font-size:16px!important/);
  assert.match(read('app/celular-publico.css'),/font-size:16px!important/);
});

test('la lista de carritos nunca es más ancha que la pantalla',()=>{
  assert.match(read('app/panel/area-operacion.css'),/\.p-op-detailIn\{grid-template-columns:minmax\(0,1fr\)\}/);
});

test('los textos de ingreso y registro están en portugués y en inglés',()=>{
  const own=[...read('lib/clerk-es-ar.ts').matchAll(/(?:title|subtitle|actionText|actionLink):'((?:[^'\\]|\\.)+)'/g)].map(match=>match[1]);
  assert.ok(own.length>10);
  for(const lang of ['pt','en']){const entries=JSON.parse(read(`lib/i18n/ui-${lang}.json`));for(const text of own)assert.ok(entries[text],`${lang}: ${text}`);}
});
