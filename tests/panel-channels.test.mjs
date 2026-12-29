import test from 'node:test';
import assert from 'node:assert/strict';

const {connectedChannels,sectionVisible,sortIntegrations,dashboardSections,reportedAdMetrics}=await import('../lib/panel-channels.ts');

test('only the sections of connected channels are listed',()=>{
  const shopifyOnly=connectedChannels([{provider:'shopify',status:'connected'},{provider:'tiendanube',status:'disconnected'}]);
  assert.deepEqual([...shopifyOnly],['shopify']);
  assert.equal(sectionVisible(['mercadolibre'],shopifyOnly),false,'sin Mercado Libre no están sus cargos');
  assert.equal(sectionVisible(['tiendanube','shopify','mercadolibre'],shopifyOnly),true,'Despachos se ve con cualquier canal de venta');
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

test('Google Ads and TikTok Ads get their own block only when connected',()=>{
  const saved=[{id:'main',title:'Rentia 360',channel:'combined',metrics:['orders']},{id:'meta',title:'Meta Ads',channel:'meta',metrics:['metaSpend']}];
  const ids=(connected,sections=saved)=>dashboardSections(sections,connectedChannels(connected)).map(section=>section.id);
  assert.deepEqual(ids([]),['main'],'sin publicidad conectada no hay bloques de anuncios');
  assert.deepEqual(ids([{provider:'google_ads',status:'connected'}]),['main','google_ads']);
  assert.deepEqual(ids([{provider:'tiktok',status:'connected'}]),['main','tiktok']);
  assert.deepEqual(ids([{provider:'google_ads',status:'disconnected'},{provider:'tiktok',status:'disconnected'}]),['main'],'desconectados no se ven');
  // Una vista guardada sin estos bloques los suma al final, en orden Meta, Google Ads, TikTok Ads.
  assert.deepEqual(ids([{provider:'tiktok',status:'connected'},{provider:'meta',status:'connected'},{provider:'google_ads',status:'connected'}]),['main','meta','google_ads','tiktok']);
  const google=dashboardSections(saved,connectedChannels([{provider:'google_ads',status:'connected'}])).find(section=>section.id==='google_ads');
  assert.deepEqual(google,{id:'google_ads',title:'Google Ads',channel:'google_ads',metrics:['googleAdsSpend','googleAdsRevenue','googleAdsRoas','googleAdsCpa']});
  const tiktok=dashboardSections(saved,connectedChannels([{provider:'tiktok',status:'connected'}])).find(section=>section.id==='tiktok');
  assert.deepEqual(tiktok,{id:'tiktok',title:'TikTok Ads',channel:'tiktok',metrics:['tiktokSpend','tiktokRevenue','tiktokRoas','tiktokCpa']});
  // Si ya están en la vista guardada (o sus métricas se movieron a otra sección), no se duplican; sin conexión se ocultan.
  const withAds=[...saved,{id:'google_ads',title:'Google',channel:'google_ads',metrics:['googleAdsSpend']},{id:'mine',title:'Mía',channel:'custom',metrics:['tiktokRoas']}];
  assert.deepEqual(ids([{provider:'google_ads',status:'connected'},{provider:'tiktok',status:'connected'}],withAds),['main','google_ads','mine']);
  assert.deepEqual(ids([],withAds),['main','mine']);
});

test('reported ROAS and CPA never turn into NaN or Infinity',()=>{
  assert.deepEqual(reportedAdMetrics(375,900,30),{roas:2.4,cpa:12.5});
  assert.deepEqual(reportedAdMetrics(0,0,0),{roas:0,cpa:0},'cuenta de prueba sin gasto');
  assert.deepEqual(reportedAdMetrics(0,500,2),{roas:0,cpa:0},'ventas sin inversión: ROAS 0, no Infinity');
  assert.deepEqual(reportedAdMetrics(100,0,0),{roas:0,cpa:0},'inversión sin compras: CPA 0, no Infinity');
  assert.deepEqual(reportedAdMetrics(Number.NaN,undefined,null),{roas:0,cpa:0});
});

test('the new dashboard labels have English and Portuguese translations',async()=>{
  const {readFile}=await import('node:fs/promises');
  const {buildDictionary,translateText}=await import('../lib/ui-translate.ts');
  const en=buildDictionary('en',JSON.parse(await readFile(new URL('../lib/i18n/ui-en.json',import.meta.url),'utf8')));
  const pt=buildDictionary('pt',JSON.parse(await readFile(new URL('../lib/i18n/ui-pt.json',import.meta.url),'utf8')));
  const expected={
    'Inversión Google Ads':'Google Ads spend','Ventas atribuidas por Google':'Sales attributed by Google','ROAS reportado por Google':'ROAS reported by Google','CPA Google':'CPA Google',
    'Inversión TikTok Ads':'TikTok Ads spend','Ventas atribuidas por TikTok':'Sales attributed by TikTok','ROAS reportado por TikTok':'ROAS reported by TikTok','CPA TikTok':'CPA TikTok',
    'Disponible al conectar Google Ads':'Available when you connect Google Ads','Disponible al conectar TikTok Ads':'Available when you connect TikTok Ads',
    'Dato publicitario de Google Ads':'Google Ads advertising data','Dato publicitario de TikTok Ads':'TikTok Ads advertising data',
    'Datos publicitarios reales':'Real advertising data','Moneda diferente · USD':'Different currency · USD',
  };
  for(const [source,english] of Object.entries(expected)){
    assert.equal(translateText(en,source),english,source);
    assert.ok(translateText(pt,source),`${source} en portugués`);
  }
  assert.equal(translateText(pt,'Ventas atribuidas por Google'),'Vendas atribuídas pelo Google');
});

test('integrations list what is connected first, with Mercado Pago right after Mercado Libre',()=>{
  const connected=new Set(['tiendanube','mercadolibre','mercadopago','meta']);
  const cards=['tiendanube','mercadolibre','meta','shopify','tiktok','google','mercadopago'].map(key=>({key,state:connected.has(key)?'connected':key==='google'?'soon':'available'}));
  assert.deepEqual(sortIntegrations(cards).map(card=>card.key),['tiendanube','mercadolibre','mercadopago','meta','shopify','tiktok','google']);
});
