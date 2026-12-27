import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {registerHooks} from 'node:module';
import test from 'node:test';

registerHooks({resolve(specifier,context,next){
  try { return next(specifier,context); } catch(error) { if(specifier.startsWith('.'))return next(`${specifier}.ts`,context); throw error; }
}});
const {statementHtml,percent,monthName,printLanguage}=await import('../lib/statement-print.ts');
const {incomeStatement}=await import('../lib/income-statement.ts');
const {buildDictionary,translateText}=await import('../lib/ui-translate.ts');
const dictionary=Object.fromEntries(['en','pt'].map(lang=>[lang,buildDictionary(lang,JSON.parse(readFileSync(new URL(`../lib/i18n/ui-${lang}.json`,import.meta.url),'utf8')))]));
const metrics={revenue:1_000_000,refundLoss:20_000,productCost:300_000,shipping:50_000,commissions:80_000,taxes:35_000,additional:15_000,profitBeforeAds:500_000,adSpend:200_000,totalAdSpend:200_000,fixedCosts:100_000,profit:200_000};
const lines=incomeStatement(metrics);
const locale={es:'es-AR',en:'en-US',pt:'pt-BR'};
const print=(language,extra={})=>statementHtml({language,storeName:'Casa <Norte>',month:'2026-12',previous:'2026-11',until:'2026-12-27',lines,previousLines:new Map(lines.map(line=>[line.key,line.amount])),revenue:metrics.revenue,taxPending:false,
  money:value=>new Intl.NumberFormat(locale[language],{style:'currency',currency:'ARS',maximumFractionDigits:0}).format(value),translate:text=>language==='es'?text:translateText(dictionary[language],text)||text,...extra});

test('la hoja impresa del Estado de resultados sale entera en el idioma del panel',()=>{
  const en=print('en'),pt=print('pt'),es=print('es');
  assert.match(en,/<h1>Income statement · December 2026<\/h1><p>Casa &lt;Norte&gt; · through December 27<\/p>/);
  assert.match(pt,/<h1>Demonstrativo de resultados · Dezembro de 2026<\/h1>.*até 27 de dezembro/);
  assert.match(es,/<h1>Estado de resultados · Diciembre de 2026<\/h1>.*hasta el 27 de diciembre/);
  // Ningún renglón queda con el texto en español.
  for(const line of lines)for(const lang of ['en','pt'])assert.ok(translateText(dictionary[lang],line.label),`${line.label} en ${lang}`);
  for(const word of ['Facturación','Resultado neto','Costos','Generado','NOVIEMBRE'])assert.ok(es.includes(word)&&!en.includes(word)&&!pt.includes(word),word);
  assert.match(en,/50\.0%/);assert.match(pt,/50,0 %/);
});

test('los impuestos sin confirmar lo dicen en cada idioma',()=>{
  assert.match(print('es',{taxPending:true}),/<td>Sin cargar<\/td>/);
  assert.match(print('en',{taxPending:true}),/<td>Not entered<\/td>/);
  assert.match(print('pt',{taxPending:true}),/<td>Não cadastrado<\/td>/);
  assert.equal(percent(-0.125),'−12,5 %');assert.equal(percent(null),'—');assert.equal(monthName('2026-12'),'Diciembre de 2026');assert.equal(printLanguage('fr'),'es');
});
