import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const {glossary}=await import('../lib/glossary.ts');
const {landingCopy}=await import('../lib/landing-i18n.ts');
const read=path=>readFile(new URL(`../${path}`,import.meta.url),'utf8');
const dictionaries={en:JSON.parse(await read('lib/i18n/ui-en.json')),pt:JSON.parse(await read('lib/i18n/ui-pt.json'))};

test('every explanation behind a (?) is translated',()=>{
  for(const [term,{meaning,example}] of Object.entries(glossary))for(const lang of ['en','pt'])for(const text of [meaning,example])assert.ok(dictionaries[lang][text],`${lang}: ${term}: ${text}`);
});

test('every Dashboard number has its (?)',async()=>{
  const source=await read('app/panel/shared.tsx');
  const keys=name=>[...source.match(new RegExp(`${name}:[^=]*=\\{([^}]*)\\}`))[1].matchAll(/(\w+):'([^']*)'/g)].map(match=>[match[1],match[2]]);
  const labels=keys('dashboardMetricLabels').map(([key])=>key),help=new Map(keys('dashboardMetricHelp'));
  assert.ok(labels.length>30);
  for(const key of labels)assert.ok(glossary[help.get(key)],`${key} sin explicación`);
});

test('the landing shows the same explanations the panel opens',()=>{
  const spanish=landingCopy.es.glossary.cards;
  assert.equal(spanish.length,4);
  spanish.forEach((card,index)=>{
    assert.deepEqual([card.meaning,card.example],[glossary[card.term].meaning,glossary[card.term].example]);
    for(const lang of ['en','pt'])assert.deepEqual([landingCopy[lang].glossary.cards[index].meaning,landingCopy[lang].glossary.cards[index].example],[dictionaries[lang][card.meaning],dictionaries[lang][card.example]],`${lang}: ${card.term}`);
  });
});
