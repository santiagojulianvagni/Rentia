import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {registerHooks} from 'node:module';

// Textos nuevos o corregidos en la revisión: se traducen enteros (no por mitades con una plantilla).
registerHooks({resolve(specifier,context,next){
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
}});
const {buildDictionary,translateText}=await import('../lib/ui-translate.ts');
const {NO_BREAK_EVEN_TEXT}=await import('../lib/cashflow.ts');

test('review texts are translated whole into English and Portuguese',async()=>{
  const en=buildDictionary('en',JSON.parse(await readFile(new URL('../lib/i18n/ui-en.json',import.meta.url),'utf8')));
  const pt=buildDictionary('pt',JSON.parse(await readFile(new URL('../lib/i18n/ui-pt.json',import.meta.url),'utf8')));
  assert.equal(translateText(en,'Promedio por día'),'Daily average');
  assert.equal(translateText(pt,'Promedio por día'),'Média por dia');
  for(const source of [NO_BREAK_EVEN_TEXT['sin-ritmo'],'Sin ventas en los últimos 14 días','No pudimos traer tus publicaciones de Mercado Libre.','Ya tenés impuestos cargados por venta, así que no hace falta confirmarlo. Actualizamos los números con ese %.','Qué ventas cuentan','Tus impuestos están sin cargar, así que no se restan.','Confirmaste que no pagás impuestos por venta.','Cargar mis impuestos','Reintentar','Antes de publicidad','Ganancia final','Restar impuestos (3,5 %)']){
    const english=translateText(en,source),portuguese=translateText(pt,source);
    assert.ok(english&&english!==source,`${source} en inglés`);
    assert.ok(portuguese&&portuguese!==source,`${source} en portugués`);
  }
});
