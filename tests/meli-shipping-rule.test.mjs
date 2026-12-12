import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';

registerHooks({resolve(specifier,context,next){
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
}});

// Regla de envío gratis obligatorio de Mercado Libre: se encuentra sola con las tarifas oficiales y
// solo se cambia si las publicaciones no lo contradicen.
const {findFreeShippingThreshold,listingBounds,decideShippingRule}=await import('../lib/meli-shipping-rule.ts');
const {buildAlerts,defaultAlertSettings}=await import('../lib/alerts.ts');

test('finds the exact price where the fixed fee stops',async()=>{
  let calls=0;
  const fee=threshold=>async price=>{calls++;return price<threshold?2740:0;};
  assert.equal(await findFreeShippingThreshold(fee(33000)),33000);
  assert.ok(calls<=25,`pocas consultas a Mercado Libre (${calls})`);
  assert.equal(await findFreeShippingThreshold(fee(45999.5)),46000,'un monto con centavos se redondea al peso siguiente');
  // Si no se ve el corte, o una consulta falla, no inventa un monto.
  assert.equal(await findFreeShippingThreshold(async()=>2740),null);
  assert.equal(await findFreeShippingThreshold(async()=>0),null);
  assert.equal(await findFreeShippingThreshold(async price=>price===500500?null:price<33000?2740:0),null);
});

test('keeps, changes or doubts the threshold depending on tariffs and listings',()=>{
  const now='2026-12-12T09:00:00.000Z';
  const stored={site_id:'MLA',free_shipping_threshold:33000,previous_threshold:null,status:'confirmado',checked_at:'2026-12-11T09:00:00.000Z',changed_at:null,note:null};
  const listings=threshold=>[{price:28000,me2:true,mandatoryFree:28000>=threshold},{price:31000,me2:true,mandatoryFree:31000>=threshold},{price:35000,me2:true,mandatoryFree:true},{price:31500,me2:false,mandatoryFree:false}];
  assert.deepEqual(listingBounds(listings(30000)),{below:28000,from:31000});

  // Mismo monto: confirmado, sin cambio.
  const same=decideShippingRule({stored,found:33000,evidence:listings(33000),now});
  assert.deepEqual([same.free_shipping_threshold,same.status,same.changed_at,same.checked_at],[33000,'confirmado',null,now]);
  // Mercado Libre lo bajó a 30.000 y las publicaciones lo confirman: se cambia y se guarda el anterior.
  const changed=decideShippingRule({stored,found:30000,evidence:listings(30000),now});
  assert.deepEqual([changed.free_shipping_threshold,changed.previous_threshold,changed.changed_at,changed.status],[30000,33000,now,'confirmado']);
  // Las tarifas dicen 30.000 pero una publicación de 31.000 sigue sin la marca: no se cambia, queda en duda.
  const doubtful=decideShippingRule({stored,found:30000,evidence:listings(33000),now});
  assert.deepEqual([doubtful.free_shipping_threshold,doubtful.status],[33000,'dudoso']);
  // Sin respuesta de las tarifas pero con publicaciones que contradicen el monto: en duda.
  assert.equal(decideShippingRule({stored,found:null,evidence:listings(30000),now}).status,'dudoso');
  // Sin nada guardado todavía: parte del monto conocido.
  assert.equal(decideShippingRule({stored:null,found:null,evidence:[],now}).free_shipping_threshold,33000);
});

test('a recent change shows up in Alerts with a link to the simulator',()=>{
  const alerts=buildAlerts({metrics:null,previous:null,adsConnected:false,products:[],missingCosts:0,campaigns:[],settings:defaultAlertSettings,money:value=>`$ ${value.toLocaleString('es-AR')}`,shippingRuleChange:{threshold:30000,previous:33000,changedAt:'2026-12-12T09:00:00.000Z'}});
  const alert=alerts.find(row=>row.id==='meli-shipping-rule-30000');
  assert.ok(alert);
  assert.equal(alert.section,'precio-meli');
  assert.match(alert.detail,/desde \$ 30\.000 \(antes, desde \$ 33\.000\)/);
});
