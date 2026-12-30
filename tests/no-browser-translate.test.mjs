import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';

// El traductor del navegador rompe las pantallas de React: las de la aplicación le piden que no las toque.
test('the browser translator is kept away from the app screens, not from the public pages',()=>{
  const layout=name=>existsSync(`app/${name}/layout.tsx`)?readFileSync(`app/${name}/layout.tsx`,'utf8'):'';
  const locked=name=>layout(name).includes('<NoBrowserTranslate/>');
  for(const name of ['panel','onboarding','ingresar','registro','invitacion','admin','baja'])assert.ok(locked(name),name);
  for(const name of ['blog','comparar','producto','terminos','privacidad'])assert.ok(!locked(name),name);
  // Están escritas solo en español: el diccionario del panel las dejaría a medio traducir.
  for(const name of ['producto','terminos','privacidad'])assert.ok(!layout(name).includes('UiTranslator'),name);
  // El blog y las comparaciones sí están traducidos enteros.
  for(const name of ['blog','comparar'])assert.ok(layout(name).includes('UiTranslator'),name);
});

// La marca va en <html>, que contiene toda la página: nuestro traductor no puede tomarla como «saltear todo».
test('the browser translator mark on <html> does not turn off the translation of Rentia itself',async()=>{
  const {registerHooks}=await import('node:module');
  registerHooks({resolve(specifier,context,next){try{return next(specifier,context);}catch(error){if(specifier.startsWith('.'))return next(specifier+'.ts',context);throw error;}}});
  const {translateDocument,buildDictionary}=await import('../lib/ui-translate.ts');
  // DOM mínimo: <html translate="no"> con un texto común y un texto que no se traduce.
  const html={nodeType:1,name:'html',marked:true,parent:null};
  const make=(text,marked,parent)=>{const element={nodeType:1,marked,parent,isConnected:true,getAttribute:()=>null,setAttribute(){},childNodes:[]};element.closest=selector=>{if(selector.startsWith('[data-i18n'))return null;let node=element;while(node&&!node.marked)node=node.parent;return node;};if(text)element.childNodes=[{nodeType:3,nodeValue:text,parentElement:element}];return element;};
  const body=make('',false,html),plain=make('Resumen semanal',false,body),name=make('Resumen semanal',true,body);
  const saved={document:globalThis.document,NodeFilter:globalThis.NodeFilter,MutationObserver:globalThis.MutationObserver};
  globalThis.document={documentElement:html,body,title:'',createTreeWalker:()=>{const list=[plain,name];return {nextNode:()=>list.shift()||null};}};
  globalThis.NodeFilter={SHOW_ELEMENT:1,SHOW_TEXT:4};globalThis.MutationObserver=class{observe(){}disconnect(){}takeRecords(){return [];}};
  try {
    translateDocument(buildDictionary('en',{'Resumen semanal':'Weekly summary'}),body);
    assert.equal(plain.childNodes[0].nodeValue,'Weekly summary');
    assert.equal(name.childNodes[0].nodeValue,'Resumen semanal');
  } finally { Object.assign(globalThis,saved); }
});
