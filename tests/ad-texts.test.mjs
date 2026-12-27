import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';

registerHooks({resolve(specifier,context,next){
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
}});
const {versionNames,inventedClaims,cleanCopy}=await import('../lib/ad-texts.ts');
const {relaunchName}=await import('../lib/ad-launch.ts');
const {plainDescription}=await import('../lib/tiendanube.ts');

test('each text gives its ad its own name, never over the limit',()=>{
  assert.deepEqual(versionNames('Deo',['Beneficio']),['Deo']);
  assert.deepEqual(versionNames('Deo',['Beneficio','Precio']),['Deo · Beneficio','Deo · Precio']);
  const long=versionNames('x'.repeat(100),['Beneficio','Beneficio']);
  assert.ok(long.every(name=>name.length<=100)&&long[0]!==long[1]&&long[0].endsWith('· Beneficio'));
  assert.equal(relaunchName('UGC','2026-12-27'),'UGC · Relanzado 27/12');
  assert.equal(relaunchName('x'.repeat(100),'2026-12-27').length,100);
});

test('finds promises and prices that nobody gave, with or without accents',()=>{
  for(const text of ['20% off','ENVÍO GRATIS','6 cuotas','Garantía total','Últimas unidades','2x1','Solo por hoy','a $ 15.000'])assert.ok(inventedClaims(text,'Desodorante natural',[18500]).length,text);
  assert.deepEqual(inventedClaims('Envío gratis y 3 cuotas, a $ 18.500','Tenemos envio GRATIS y 3 Cuotas',[18500]),[]);
  assert.deepEqual(inventedClaims('Envío gratis desde $ 60.000','envío gratis desde $60.000',[]),[]);
  assert.deepEqual(inventedClaims('Te acompaña todo el día, sin aluminio.','',[]),[]);
  assert.deepEqual(cleanCopy(null,'',[]),{versions:[],title:''});
  assert.equal(cleanCopy({versions:[],title:'Deo 50% off'},'',[]).title,'');
});

test('the store description becomes plain text',()=>{
  assert.equal(plainDescription({es:'<style>a{}</style><p>Natural&nbsp;y <b>suave</b></p>',pt:'x'}),'Natural y suave');
  assert.equal(plainDescription(null),'');
  assert.equal(plainDescription('<p>'+'a '.repeat(2000)).length,1500);
});
