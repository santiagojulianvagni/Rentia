import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';

registerHooks({resolve(specifier,context,next){
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
}});
const {classifyOrigin,normalizeSourceMap,UTM_CAPTURE_SINCE}=await import('../lib/customer-origin.ts');

const web=(landingUtm,syncedAt='2026-12-01T00:00:00Z')=>({provider:'tiendanube',storefront:'store',landingUtm,syncedAt});

test('classifies the origin of a sale by channel, UTM source and medium',()=>{
  const key=(input,options)=>classifyOrigin(input,options).key;
  assert.equal(key({provider:'mercadolibre',storefront:null,landingUtm:'utm_source=ig&utm_medium=paid',syncedAt:null}),'mercadolibre');
  assert.equal(key({provider:'tiendanube',storefront:'meli',landingUtm:null,syncedAt:null}),'mercadolibre');
  assert.equal(key({provider:'tiendanube',storefront:'pos',landingUtm:null,syncedAt:null}),'manual');
  assert.equal(key({provider:'shopify',storefront:'shopify_draft_order',landingUtm:null,syncedAt:null}),'manual');
  assert.equal(key({provider:'directa_local',storefront:null,landingUtm:null,syncedAt:null}),'manual');
  // Meta: medio pago, clic marcado por Meta sin medio, o solo fbclid; con medio orgánico son redes sin pagar.
  assert.equal(key(web('utm_source=ig&utm_medium=paid_social&utm_campaign=DEOS')),'meta_ads');
  assert.equal(key(web('utm_source=Facebook&utm_medium=CPC')),'meta_ads');
  assert.equal(key(web('utm_source=facebook&fbclid=1')),'meta_ads');
  assert.equal(key(web('fbclid=1')),'meta_ads');
  assert.equal(key(web('utm_source=instagram&utm_medium=bio')),'social');
  assert.equal(key(web('utm_source=facebook&utm_medium=leads')),'social');
  assert.equal(key(web('utm_source=google&utm_medium=cpc')),'google_ads');
  assert.equal(key(web('utm_source=google&utm_medium=organic')),'social');
  assert.equal(key(web('gclid=1')),'google_ads');
  assert.equal(key(web('utm_source=tiktok&utm_medium=paid')),'tiktok_ads');
  assert.equal(key(web('utm_source=tiktok&utm_medium=social')),'social');
  assert.equal(key(web('utm_source=klaviyo&utm_medium=email')),'email');
  assert.equal(key(web('utm_source=whatsapp')),'email');
  assert.equal(key(web('utm_source=pinterest&utm_medium=social')),'social');
  assert.equal(key(web('utm_source=influencer_juli&utm_medium=story')),'other_utm');
  // La tienda puede decir de dónde es una utm_source que Rentia no reconoce (sin importar mayúsculas).
  assert.deepEqual(classifyOrigin(web('utm_source=Influencer_Juli&utm_medium=story'),{sourceMap:{influencer_juli:'meta_ads'}}),{key:'meta_ads',source:'influencer_juli'});
  // Sin UTM: si la venta se leyó cuando Rentia ya guardaba UTM, llegó sin UTM; si no, falta el dato.
  assert.equal(key(web(null,'2026-12-01T00:00:00Z')),'untagged');
  assert.equal(key(web(null,'2026-11-01T00:00:00Z')),'unknown');
  assert.equal(key(web(null,null)),'unknown');
  assert.equal(key(web('', UTM_CAPTURE_SINCE)),'untagged');
  // Se volvió a consultar y no tenía UTM: ya no falta el dato, aunque la venta sea vieja.
  assert.equal(key(web('','2026-11-01T00:00:00Z')),'untagged');
});

test('Google and TikTok ad clicks and unpaid Google Shopping are recognized without storing the click code',async()=>{
  const {landingUtm}=await import('../lib/order-customer.ts');
  const kept=query=>landingUtm('https://t.test/p?'+query);
  assert.equal(kept('gclid=SECRETO123'),'gclid=1');assert.equal(kept('gbraid=SECRETO'),'gclid=1');assert.equal(kept('wbraid=SECRETO'),'gclid=1');
  assert.equal(kept('ttclid=SECRETO'),'ttclid=1');assert.equal(kept('srsltid=SECRETO'),'srsltid=1');
  const key=utm=>classifyOrigin({provider:'tiendanube',storefront:'store',landingUtm:utm,syncedAt:null}).key;
  assert.deepEqual(['gclid=1','ttclid=1','srsltid=1','srsltid=1&gclid=1','utm_source=ig&utm_medium=bio&srsltid=1'].map(key),['google_ads','tiktok_ads','social','google_ads','social']);
});

test('the saved links are cleaned',()=>{
  assert.deepEqual(normalizeSourceMap({' Perfit ':'email',x:'cualquiera','':'email'}),{perfit:'email'});
  assert.deepEqual(normalizeSourceMap(['a']),{});assert.deepEqual(normalizeSourceMap(null),{});
  // Una fuente conocida se puede forzar a «otro link».
  assert.equal(classifyOrigin(web('utm_source=ig&utm_medium=paid'),{sourceMap:{ig:'other_utm'}}).key,'other_utm');
});
