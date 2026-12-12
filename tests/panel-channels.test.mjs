import test from 'node:test';
import assert from 'node:assert/strict';

const {connectedChannels,sectionVisible,dashboardSections}=await import('../lib/panel-channels.ts');

test('only the sections of connected channels are listed',()=>{
  const shopifyOnly=connectedChannels([{provider:'shopify',status:'connected'},{provider:'tiendanube',status:'disconnected'}]);
  assert.deepEqual([...shopifyOnly],['shopify']);
  assert.equal(sectionVisible(['mercadolibre'],shopifyOnly),false,'sin Mercado Libre no hay Despachos');
  assert.equal(sectionVisible(['meta','mercadolibre'],shopifyOnly),false,'sin Meta ni Mercado Libre no hay Publicidad');
  assert.equal(sectionVisible(undefined,shopifyOnly),true,'lo general se ve siempre');
  assert.equal(sectionVisible(['mercadolibre'],null),true,'mientras carga se muestra todo');
  // Mercado Libre que pide volver a autorizar sigue visible, para que se vea el aviso.
  assert.equal(sectionVisible(['mercadolibre'],connectedChannels([{provider:'mercadolibre',status:'reauthorization_required'}])),true);
});

test('the dashboard shows one block per connected channel',()=>{
  const saved=[{id:'main',title:'Rentia 360',channel:'combined',metrics:['orders']},{id:'tiendanube',title:'Tiendanube',channel:'tiendanube',metrics:['tnOrders']},{id:'meta',title:'Meta Ads',channel:'meta',metrics:['metaSpend']}];
  const shopifyOnly=connectedChannels([{provider:'shopify',status:'connected'}]);
  assert.deepEqual(dashboardSections(saved,shopifyOnly).map(section=>section.id),['main','shopify'],'oculta Tiendanube y Meta, suma Shopify');
  // Una tienda desconectada con ventas en el período se sigue viendo.
  assert.deepEqual(dashboardSections(saved,shopifyOnly,channel=>channel==='tiendanube').map(section=>section.id),['main','tiendanube','shopify']);
  assert.deepEqual(dashboardSections(saved,null),saved,'mientras carga no cambia nada');
});
