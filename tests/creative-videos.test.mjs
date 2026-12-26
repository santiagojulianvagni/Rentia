import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const {splitVideos,videoName}=await import('../lib/creative-videos.ts');
const {buildDictionary,translateText}=await import('../lib/ui-translate.ts');
const video=(id,spend,purchases=0,extra={})=>({id,name:`Video ${id}`,thumbnail:null,spend,purchases,purchaseValue:purchases*60000,purchasesClick:purchases,purchaseValueClick:purchases*60000,...extra});
const ad=(videos,extra)=>({spend:videos.reduce((sum,item)=>sum+item.spend,0),purchases:videos.reduce((sum,item)=>sum+item.purchases,0),purchaseValue:videos.reduce((sum,item)=>sum+item.purchaseValue,0),videos,...extra});
const summary=(videos,extra)=>splitVideos(ad(videos,extra),{margin:.5}).summary;

test('the sentence says which video took the money and which one sold',()=>{
  assert.equal(summary([video('B',2000),video('A',95000,3),video('C',3000)]),'"Video A" se llevó el 95 % del gasto y todas las ventas de este anuncio (3).');
  assert.equal(summary([video('A',80000,3),video('B',20000,1)]),'"Video A" se llevó el 80 % del gasto y 3 de las 4 ventas.');
  assert.equal(summary([video('A',80000),video('B',20000,2)]),'"Video A" se llevó el 80 % del gasto, pero todas las ventas son de "Video B" (2).');
  assert.equal(summary([video('A',80000,1),video('B',20000,3)]),'"Video A" se llevó el 80 % del gasto, pero el que más vendió es "Video B": 3 de las 4 ventas.');
  assert.equal(summary([video('A',80000),video('B',20000)]),'"Video A" se llevó el 80 % del gasto. Este anuncio todavía no vendió.');
  assert.equal(summary([video('A',80000),video('B',20000)],{purchases:2}),'"Video A" se llevó el 80 % del gasto. Meta no dice qué video trajo las ventas.');
  assert.match(summary([video('A',80000,2),video('B',20000,2)]),/y 2 de las 4 ventas/,'con empate queda el que más gastó');
});

test('each video has its share and its profit, and the rows add up to the ad',()=>{
  const {videos,rest,seller}=splitVideos(ad([video('A',60000,2),video('B',30000)],{spend:100000,purchases:3,purchaseValue:180000}),{margin:.5});
  assert.deepEqual(videos.map(item=>[item.id,item.share,item.profit]),[['A',.6,0],['B',.3,-30000]]);
  assert.deepEqual([rest.name,rest.spend,rest.purchases,rest.profit],['Sin video asignado',10000,1,20000]);
  assert.equal(seller.id,'A');
  assert.equal(splitVideos(ad([video('A',60000),video('B',30000)]),{margin:null}).videos[0].profit,null,'sin margen no se inventa la ganancia');
  assert.equal(splitVideos(ad([video('A',60000),video('B',30000)]),{margin:.5}).rest,null);
});

test('only the purchases after a click count when the panel asks for them',()=>{
  const videos=[video('A',60000,3,{purchasesClick:1,purchaseValueClick:60000}),video('B',30000,0)];
  const {videos:[first]}=splitVideos(ad(videos,{purchases:1,purchaseValue:60000}),{margin:.5,clickOnly:true});
  assert.deepEqual([first.purchases,first.profit],[1,-30000]);
});

test('videos without a name are numbered; nothing is shown without spend by video',()=>{
  assert.deepEqual(splitVideos(ad([video('A',10,0,{name:null}),video('B',90,0,{name:null})]),{margin:null}).videos.map(item=>[item.id,item.name]),[['B','Video 1'],['A','Video 2']]);
  assert.equal(splitVideos({spend:100,purchases:0,purchaseValue:0},{margin:.5}),null);
  assert.equal(splitVideos(ad([video('A',0),video('B',0)]),{margin:.5}),null);
  assert.equal(splitVideos(ad([video('A',100)]),{margin:.5}),null);
  assert.deepEqual(['UGC_Pies_v2.mp4','Clip.MOV ','v1.5'].map(videoName),['UGC_Pies_v2','Clip','v1.5']);
});

test('the sentences are translated and keep the names',async()=>{
  for(const lang of ['en','pt']){
    const dictionary=buildDictionary(lang,JSON.parse(await readFile(new URL(`../lib/i18n/ui-${lang}.json`,import.meta.url),'utf8')));
    for(const videos of [[video('A',95,3),video('B',5)],[video('A',80,3),video('B',20,1)],[video('A',80),video('B',20,2)],[video('A',80,1),video('B',20,3)],[video('A',80),video('B',20)]]){
      const text=summary(videos),translated=translateText(dictionary,text);
      assert.ok(translated&&translated!==text,`${lang}: ${text}`);
      assert.match(translated,/"Video A"/);assert.doesNotMatch(translated,/se llevó|ventas/);
    }
  }
});
