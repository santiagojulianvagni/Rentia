import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {rollingDisplayRange} from '../lib/display-dates.ts';
import {argentinaDay} from '../lib/local-date.ts';

// La página del panel se arma una sola vez, al publicar. Si el armado escribe la fecha de ese día, al siguiente no
// coincide con la del navegador y React da error al cargar (error 418).
test('the panel never writes the build date in the page',()=>{
  const page=readFileSync(new URL('../app/panel/page.tsx',import.meta.url),'utf8'),shared=readFileSync(new URL('../app/panel/shared.tsx',import.meta.url),'utf8');
  assert.match(shared,/useToday=\(\)=>useSyncExternalStore<string\|null>\([^\n]*\(\)=>null\);/,'en el servidor no hay fecha');
  for(const line of page.split('\n').filter(line=>line.includes('rollingDisplayRange(')))assert.match(line,/today(\?|&&)/,'las fechas del período esperan al navegador');
  assert.doesNotMatch(page,/new Date\(\)\.toISOString\(\)\.slice\(0,10\)/);
});

test('after 21:00 in Argentina the period still ends today',()=>{
  const night=new Date('2026-12-26T00:30:00Z');
  assert.equal(argentinaDay(night.toISOString()),'2026-12-25');
  assert.deepEqual(rollingDisplayRange(30,night),{start:'2026-11-26',end:'2026-12-25'});
});
