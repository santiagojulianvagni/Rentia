import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const {parseCurve,averageRetention,readRetention,secondLabel,hasCurve,CURVE_SECONDS,MIN_PLAYS}=await import('../lib/video-retention.ts');
const {buildDictionary,translateText}=await import('../lib/ui-translate.ts');
const USUAL=[100,80,58,46,41,37,34,31,28.5,26.5,24.5,22.5,21,19.5,18.2,17,13.5,11,9,6,4,3];
const video=(curve,extra)=>({curve,plays:5000,averageSeconds:7,...extra});

test('the Meta curve is read as sent and stops where the video ends',()=>{
  const sent=[100,71,44,31,28,26,24,23,20,16,13,12,12,0,0,0,0,0,0,0,0,0];
  assert.deepEqual(parseCurve([{action_type:'video_view',value:sent}]),sent.slice(0,13));
  assert.deepEqual(parseCurve([{action_type:'video_view',value:sent.map(String)}]),sent.slice(0,13),'también si llega como texto');
  assert.equal(CURVE_SECONDS.length,22);
  for(const bad of [undefined,null,[],{},[{action_type:'video_view',value:'100'}],[{value:[]}],[{value:[0,0,0,0,0]}],[{value:[100,'x',3,4,5]}],[{value:[100,40]}]])assert.equal(parseCurve(bad),null);
});

test('a video with few plays has no curve to show and does not count for the average',()=>{
  assert.equal(hasCurve(video(USUAL,{plays:MIN_PLAYS-1})),false);
  assert.equal(hasCurve(video(USUAL,{plays:MIN_PLAYS})),true);
  assert.equal(averageRetention([video(USUAL,{plays:10}),null,undefined]),null);
  const average=averageRetention([video([100,60,40,20]),video([100,80,60,40],{averageSeconds:null}),video([100,0,0,0],{plays:10})]);
  assert.deepEqual(average,{curve:[100,70,50,30],averageSeconds:7});
});

test('the average stops when most videos have ended',()=>{
  const short=USUAL.slice(0,10);
  assert.equal(averageRetention([video(short),video(short),video(USUAL)]).curve.length,10);
  const mixed=averageRetention([video(short.map(point=>point*.6)),video(USUAL)]).curve;
  assert.equal(mixed.length,22);
  assert.ok(mixed.every((point,index)=>!index||point<=mixed[index-1]),'no sube cuando termina el más corto');
});

test('it points out a weak start and a sharp drop against the other videos',()=>{
  const reading=readRetention([100,71,44,31,28,26,24.5,23,20,16,13,12.5,12,11.6,11.3,11,9,7.5,6],USUAL);
  assert.deepEqual(reading.drops.map(({kind,from,to})=>[kind,from,to]),[['arranque',0,3],['caida',8,10]]);
  assert.match(reading.drops[0].detail,/31 %, contra el 46 %/);
  assert.match(reading.drops[1].detail,/Se va el 35 %/);
  assert.match(reading.summary,/primeros 3 segundos/);
});

test('it does not invent problems',()=>{
  assert.deepEqual(readRetention(USUAL,USUAL).drops,[]);
  assert.equal(readRetention(USUAL,USUAL).summary,'A los 3 segundos sigue mirando el 46 %.');
  // Sin otros videos con qué comparar no se dice que el arranque es malo.
  assert.deepEqual(readRetention([100,50,30,20,19,18,17,16,15.5,15,14.5,14,13.5,13,12.5,12],null).drops,[]);
  // Un video de 10 segundos siempre cae en los últimos: no es un aviso.
  assert.deepEqual(readRetention([100,80,58,46,43,40,38,36,20,6],USUAL).drops,[]);
  assert.match(readRetention([100,88,70,58,53,49,46,43,41,39,37,35,33.5,32,31,30],USUAL).summary,/Engancha más/);
});

test('an ad that sells well is not told to change, only to try on a copy',()=>{
  const weak=[100,71,44,31,28,26,24.5,23,20,16,13,12.5,12,11.6,11.3,11];
  const reading=readRetention(weak,USUAL,{sellsWell:true});
  assert.match(reading.summary,/^Vende bien/);
  assert.match(reading.drops[0].detail,/no lo toques/);
  for(const drop of reading.drops)assert.match(drop.detail,/en una copia\.$/);
  assert.match(readRetention(weak,USUAL).drops[0].detail,/Probá otro comienzo\.$/);
});

test('with several videos in one ad it does not blame a second of the video',()=>{
  const curve=[100,82,60,47,44,42,40,39,38,37,21,19,18,17,16.5,16];
  assert.equal(readRetention(curve,USUAL).drops.length,1);
  assert.deepEqual(readRetention(curve,USUAL,{severalVideos:true}).drops,[]);
  assert.doesNotMatch(readRetention(curve,USUAL,{severalVideos:true}).summary,/Caída/);
});

test('ranges after second 14 are named as ranges',()=>{
  assert.equal(secondLabel(7),'Segundo 7');
  assert.equal(secondLabel(15),'Segundos 15 a 20');
  assert.equal(secondLabel(18),'Segundos 30 a 40');
  assert.equal(secondLabel(21),'Más de 60 segundos');
});

test('every sentence is translated',async()=>{
  for(const lang of ['en','pt']) {
    const dictionary=buildDictionary(lang,JSON.parse(await readFile(new URL(`../lib/i18n/ui-${lang}.json`,import.meta.url),'utf8')));
    const readings=[readRetention([100,71,44,31,28,26,24.5,23,20,16,13,12.5,12,11.6,11.3,11],USUAL),readRetention([100,82,60,47,44,42,40,39,38,37,21,19,18,17,16.5,16],USUAL),readRetention([100,88,70,58,53,49,46,43,41,39,37,35,33.5,32,31,30],USUAL),readRetention(USUAL,USUAL)];
    readings.push(...readings.length?[readRetention([100,71,44,31,28,26,24.5,23,20,16,13,12.5,12,11.6,11.3,11],USUAL,{sellsWell:true})]:[]);
    const texts=readings.flatMap(reading=>[reading.summary,...reading.drops.flatMap(drop=>[drop.title,drop.detail])]).concat([secondLabel(7),secondLabel(16),secondLabel(21),'Este video: 31 %','Tus otros videos: 7,1 s']);
    for(const text of texts){const out=translateText(dictionary,text);assert.ok(out&&!/segundos y|sigue |Tus otros|Fijate|toques/.test(out),`${lang}: ${text} → ${out}`);if(lang==='en')assert.notEqual(out,text);}
  }
});
