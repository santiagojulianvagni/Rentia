import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {updateStep} from '../lib/app-update.ts';

const base={mine:'a',latest:'b',returning:true,busy:false,tried:null};
test('an old tab reloads itself when someone comes back to it',()=>{
  assert.equal(updateStep(base),'recargar');
  assert.equal(updateStep({...base,latest:'a'}),'nada');
  assert.equal(updateStep({...base,latest:null}),'nada');
  assert.equal(updateStep({...base,mine:''}),'nada','en la computadora no hay versión');
});
test('it only tells, without reloading, while the panel is in use',()=>{
  assert.equal(updateStep({...base,returning:false}),'avisar');
  assert.equal(updateStep({...base,busy:true}),'avisar');
});
test('it never reloads twice for the same version',()=>{
  assert.equal(updateStep({...base,tried:'b'}),'avisar');
  assert.equal(updateStep({...base,tried:'c'}),'recargar');
  assert.equal(updateStep({...base,tried:undefined}),'avisar','sin almacenamiento no se puede saber');
});
test('the published version travels with the light query the panel already makes',()=>{
  const read=path=>readFileSync(new URL(`../${path}`,import.meta.url),'utf8');
  assert.match(read('app/api/dashboard/version/route.ts'),/build:process\.env\.RENTIA_BUILD/);
  assert.match(read('next.config.ts'),/RENTIA_BUILD:build/);
});
