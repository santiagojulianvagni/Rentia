import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

// El traductor del navegador rompe las pantallas de React: las de la aplicación le piden que no las toque.
test('the browser translator is kept away from the app screens, not from the public pages',()=>{
  const locked=name=>readFileSync(`app/${name}/layout.tsx`,'utf8').includes('<NoBrowserTranslate/>');
  for(const name of ['panel','onboarding','ingresar','registro','invitacion','admin','baja'])assert.ok(locked(name),name);
  for(const name of ['blog','comparar','producto','terminos','privacidad'])assert.ok(!locked(name),name);
});
