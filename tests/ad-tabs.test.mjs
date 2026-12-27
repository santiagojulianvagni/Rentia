import test from 'node:test';
import assert from 'node:assert/strict';
const {adTabs,openAdTab}=await import('../lib/ad-tabs.ts');

test('everything about Meta lives inside Meta, and TikTok and Google appear only when connected',()=>{
  const plain=adTabs({tiktok:false,google:false,launcher:false});
  assert.deepEqual(plain.map(tab=>tab.key),['ganancia','meta','mercadolibre']);
  assert.deepEqual(plain[1].tabs.map(tab=>tab.key),['meta','creativos','utm']);
  const full=adTabs({tiktok:true,google:true,launcher:true});
  assert.deepEqual(full.map(tab=>tab.key),['ganancia','meta','mercadolibre','tiktok','google']);
  assert.deepEqual(full[1].tabs.map(tab=>tab.key),['meta','creativos','crear','utm']);
});

test('alerts that ask for an inner tab open its group, and a missing one falls back to the first',()=>{
  const tabs=adTabs({tiktok:false,google:false,launcher:false});
  assert.deepEqual([openAdTab(tabs,'creativos').group.key,openAdTab(tabs,'creativos').key],['meta','creativos']);
  assert.equal(openAdTab(tabs,'tiktok').key,'ganancia');
  assert.equal(openAdTab(tabs,'crear').key,'ganancia');
});
