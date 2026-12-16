import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';

// Consulta del CUIT en la configuración inicial: nunca muestra datos inventados.
registerHooks({resolve(specifier,context,next){
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
}});
const {onboardingCuitLookup}=await import('../server/arca-invoicing.ts');
const person=(over={})=>({cuit:'30719669081',name:'IMPORTADORA SOLDOUT S.R.L.',personType:'JURIDICA',active:true,condition:'responsable_inscripto',address:'Calle 1',monotributoCategory:null,problems:[],...over});

test('a valid CUIT returns only its name and tax condition',async()=>{
  const result=await onboardingCuitLookup('30-71966908-1',{configured:true,lookup:async()=>person()});
  assert.deepEqual(result,{status:'ok',name:'IMPORTADORA SOLDOUT S.R.L.',condition:'responsable_inscripto',active:true});
});

test('a wrong check digit is rejected before asking ARCA',async()=>{
  let asked=false;
  assert.deepEqual(await onboardingCuitLookup('30-71966908-2',{configured:true,lookup:async()=>{asked=true;return person();}}),{status:'invalid'});
  assert.equal(asked,false);
});

test('without the production certificate nothing is looked up',async()=>{
  let asked=false;
  assert.deepEqual(await onboardingCuitLookup('30719669081',{configured:false,lookup:async()=>{asked=true;return person();}}),{status:'off'});
  assert.equal(asked,false);
  // Sin variables de ARCA (como en las pruebas), tampoco.
  assert.deepEqual(await onboardingCuitLookup('30719669081'),{status:'off'});
});

test('unknown CUITs, failures and slow answers fall back to choosing by hand',async()=>{
  assert.deepEqual(await onboardingCuitLookup('30719669081',{configured:true,lookup:async()=>person({name:'',active:false,condition:null,problems:['Ese CUIT no existe en ARCA.']})}),{status:'not_found'});
  assert.deepEqual(await onboardingCuitLookup('30719669081',{configured:true,lookup:async()=>{throw new Error('down');}}),{status:'unavailable'});
  assert.deepEqual(await onboardingCuitLookup('30719669081',{configured:true,timeoutMs:20,lookup:()=>new Promise(()=>{})}),{status:'unavailable'});
});
