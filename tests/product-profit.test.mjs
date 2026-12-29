import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';

registerHooks({resolve(specifier,context,next){
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
}});
const {buildProducts,withAds,productAds,productState,per100,channelPrice,productChange,mainReason,sortProducts,hasAds}=await import('../lib/product-profit.ts');
const {productBook}=await import('../lib/product-book.ts');
const {nameTokens}=await import('../lib/ad-allocation.ts');
const {xlsxBook}=await import('../lib/xlsx-file.ts');

const close=(a,b,message)=>assert.ok(Math.abs(a-b)<1e-6,`${message||''} ${a} ≠ ${b}`);
const sum=(items,pick)=>items.reduce((total,item)=>total+pick(item),0);
// costs: [producto, envío, comisión, impuestos, adicionales] del total vendido.
const row=(variant_id,provider,product_name,units,revenue,costs=[0,0,0,0,0],extra={})=>({variant_id,provider,external_product_id:String(variant_id),external_variant_id:`v${variant_id}`,sku:null,product_name,image_url:null,price:1000,effective_cost:units?costs[0]/units:100,stock:10,cost_source:'manual',units_sold:units,orders:units?1:0,revenue,product_cost:costs[0],shipping_cost:costs[1],commission_cost:costs[2],tax_cost:costs[3],additional_cost:costs[4],commission_pending:false,commission_estimated:false,profit:revenue-costs.reduce((a,b)=>a+b,0),sales_per_day:units/30,days_stock:null,categories:null,...extra});
const link=(from,to,units=1,same=true)=>({meliVariantId:from,storeVariantId:to,same,units});
const NONE={total:0,campaigns:[]};
const named=(products,name)=>products.find(item=>item.name===name);

const STORE=[
  row(1,'tiendanube','Desodorante corporal Deos™',10,100000,[20000,5000,8000,3000,1000],{categories:'["Desodorantes"]',stock:300,effective_cost:2000,image_url:'https://x/deos.png'}),
  row(2,'tiendanube','Mascara Hidrogel Bio-Colageno',4,16000,[4000,1000,1200,500,0],{categories:'["Mascaras"]',stock:200,effective_cost:1000}),
  row(3,'tiendanube','Mascara Hidrogel Bio-Colageno x4',1,10000,[4000,1000,900,300,0],{categories:'["Mascaras"]',stock:50,effective_cost:4000}),
  row(4,'tiendanube','Derma Roller',0,0,undefined,{stock:30,effective_cost:9000}),
  row(10,'mercadolibre','Deos Pastillas Clorofila',2,30000,[4000,2000,5000,900,0],{stock:80,effective_cost:2000}),
  row(11,'mercadolibre','Deos Skin Health',1,14000,[2000,1000,2500,400,0],{stock:80,effective_cost:2000}),
  row(12,'mercadolibre','Kit 4 Mascarilla Facial',0,0,undefined,{stock:100,effective_cost:4000}),
];
const LINKS=[link(10,1),link(11,1),link(3,2,4),link(12,2,4)];

test('un producto es una sola fila aunque se venda en varios canales; los packs van aparte',()=>{
  const products=buildProducts(STORE,LINKS);
  assert.equal(products.length,4);
  const deos=named(products,'Desodorante corporal Deos™');
  assert.equal(deos.units,13);assert.equal(deos.revenue,144000);
  assert.deepEqual(deos.channels.map(item=>[item.provider,item.units,item.listings]),[['tiendanube',10,1],['mercadolibre',3,2]]);
  assert.equal(deos.image,'https://x/deos.png');
  // El stock vinculado se cuenta una vez: las publicaciones salen del mismo.
  assert.equal(deos.stock,300);assert.equal(deos.tied,600000);
  // El mismo pack x4 en la tienda y en Mercado Libre es uno solo, y dice de qué es.
  const pack=named(products,'Mascara Hidrogel Bio-Colageno x4');
  assert.deepEqual(pack.channels.map(item=>item.provider),['tiendanube','mercadolibre']);
  assert.equal(pack.packOf,'Mascara Hidrogel Bio-Colageno');assert.equal(pack.stock,null);assert.equal(pack.tied,0);
  assert.equal(named(products,'Mascara Hidrogel Bio-Colageno').units,4);
  // Nada se pierde ni se cuenta dos veces.
  close(sum(products,item=>item.revenue),sum(STORE,item=>item.revenue));close(sum(products,item=>item.before),sum(STORE,item=>item.profit));
});

test('las publicaciones toman la categoría del producto con el que están juntas',()=>{
  const products=buildProducts(STORE,LINKS);
  assert.deepEqual(named(products,'Desodorante corporal Deos™').categories,['Desodorantes']);
  // Un pack que está solo en Mercado Libre usa la de su producto suelto.
  const only=buildProducts(STORE.filter(item=>item.variant_id!==3),[link(12,2,4)]);
  assert.deepEqual(named(only,'Kit 4 Mascarilla Facial').categories,['Mascaras']);
});

test('sin vínculos confirmados, o con un combo de varias cosas, no junta nada',()=>{
  assert.equal(buildProducts(STORE,[]).length,STORE.length);
  assert.equal(buildProducts(STORE,[link(10,1,1,false)]).length,STORE.length);
  const combo=buildProducts(STORE,[link(12,1),link(12,2)]);
  assert.equal(combo.length,STORE.length);
  // Dos variantes del mismo producto que salen de productos distintos: tampoco se sabe con cuál va.
  const mixed=[row(1,'tiendanube','A',1,100),row(2,'tiendanube','B',1,100),row(20,'mercadolibre','Publicación',1,100,undefined,{external_product_id:'P'}),row(21,'mercadolibre','Publicación',1,100,undefined,{external_product_id:'P'})];
  assert.equal(buildProducts(mixed,[link(20,1),link(21,2)]).length,3);
});

test('la publicidad de Meta va a la tienda y la de Mercado Libre, a Mercado Libre',()=>{
  const dashboard={metrics:{totalAdSpend:66000,meliAdSpend:6000,meliAdsComparable:true},countedCampaigns:{meta:[{name:'DEOS | Conversiones',spend:50000}],tiktok:[],google:[]},meliAds:{campaigns:[{name:'Campaña general',spend:6000}]}};
  const ads=productAds(dashboard);
  assert.deepEqual([ads.store.total,ads.meli.total],[60000,6000]);
  const {products,store,meli}=withAds(buildProducts(STORE,LINKS),ads);
  const deos=named(products,'Desodorante corporal Deos™'),[own,market]=deos.channels;
  // 50.000 de la campaña con su nombre + su parte de los 10.000 sin nombre, según lo vendido en la tienda.
  close(own.ads,50000+10000*100000/126000);
  close(market.ads,6000);
  assert.equal(store.matched,1);assert.equal(store.general,10000);assert.equal(meli.general,6000);
  close(sum(products,item=>item.ads),66000,'el total se reparte entero');
  close(sum(deos.channels,item=>item.ads),deos.ads);close(deos.final,deos.before-deos.ads);
  // Sin Product Ads en la moneda de la tienda, no se resta ni se reparte.
  assert.equal(productAds({metrics:{totalAdSpend:100,meliAdSpend:50,meliAdsComparable:false}}).store.total,100);
  assert.equal(productAds(null),null);
});

test('sin publicidad de Mercado Libre, lo que se vende ahí no carga nada de Meta',()=>{
  for(const mode of ['campanas','ventas']) {
    const {products}=withAds(buildProducts(STORE,LINKS),{store:{total:30000,campaigns:[{name:'Deos',spend:20000}]},meli:NONE},mode);
    for(const item of products)for(const channel of item.channels)if(channel.provider==='mercadolibre')assert.equal(channel.ads,0,`${mode} ${item.name}`);
    close(sum(products,item=>item.ads),30000);
  }
  // Una tienda que vende solo por Mercado Libre: la publicidad va a lo que hay.
  const only=withAds(buildProducts(STORE.filter(item=>item.provider==='mercadolibre'),[]),{store:{total:1000,campaigns:[]},meli:NONE});
  close(sum(only.products,item=>item.ads),1000);
});

test('los centavos que sobran de sumar campañas no se cargan: el ROAS nunca da un número absurdo',()=>{
  const spends=[1424552.13,.1,.2],total=spends.reduce((a,b)=>a+b,0)+4.6e-10;
  const {products,store}=withAds(buildProducts(STORE,LINKS),{store:{total,campaigns:spends.map(spend=>({name:'Deos',spend}))},meli:NONE});
  const mask=named(products,'Mascara Hidrogel Bio-Colageno');
  assert.equal(mask.ads,0);assert.equal(store.general,0);assert.equal(productState(mask),'sin-publicidad');
  // Con unos pesos (menos del 1 % de lo que vende) tampoco se habla de ROAS.
  assert.equal(hasAds({ads:20,revenue:16000}),false);assert.equal(hasAds({ads:200,revenue:16000}),true);
});

test('sin ventas la publicidad general queda sin repartir; con nombre va a su producto',()=>{
  const none=STORE.map(item=>({...item,units_sold:0,orders:0,revenue:0,profit:0}));
  assert.equal(withAds(buildProducts(none,LINKS),{store:{total:50,campaigns:[]},meli:NONE}).store.unassigned,50);
  const {products}=withAds(buildProducts(none,LINKS),{store:{total:100,campaigns:[{name:'Derma Roller',spend:100}]},meli:NONE});
  const derma=named(products,'Derma Roller');
  assert.equal(derma.ads,100);assert.equal(derma.final,-100);assert.equal(productState(derma),'pierde');
  assert.ok(nameTokens('Desodorante corporal Deos™').includes('deos'));assert.deepEqual(nameTokens('DEOS | Conversiones | Black Friday 2026'),['deos']);
});

test('estado de cada producto',()=>{
  const state=(item,ads)=>productState(withAds(buildProducts([item],[]),{store:{total:ads,campaigns:[]},meli:NONE}).products[0]);
  const good=row(1,'tiendanube','A',1,1000,[400,0,0,0,0]);
  assert.equal(state(good,300),'rentable');assert.equal(state(good,590),'limite');assert.equal(state(good,700),'pierde');assert.equal(state(good,0),'sin-publicidad');
  assert.equal(state({...good,cost_source:'sin_costo'},300),'falta-costo');
  assert.equal(state(row(1,'tiendanube','A',1,1000,[1200,0,0,0,0]),100),'sin-margen');
  assert.equal(state(row(1,'tiendanube','A',0,0),0),'sin-ventas');
});

test('de cada $ 100: los renglones suman 100, también cuando pierde',()=>{
  const item=named(withAds(buildProducts(STORE,LINKS),{store:{total:33333,campaigns:[]},meli:NONE}).products,'Desodorante corporal Deos™');
  const total=shares=>Object.values(shares).reduce((a,b)=>a+b,0),shares=per100(item);
  assert.equal(total(shares),100);assert.equal(shares.product,18);
  const losing=per100({...item,ads:item.ads+200000,final:item.final-200000});
  assert.equal(total(losing),100);assert.ok(losing.left<0);
  assert.equal(per100({...item,revenue:0}),null);
});

test('precio real y precio mínimo: a ese precio no gana ni pierde',()=>{
  const [channel]=withAds(buildProducts([STORE[0]],[]),{store:{total:20000,campaigns:[]},meli:NONE}).products[0].channels,price=channelPrice(channel);
  assert.equal(price.average,10000);close(price.left,(100000-37000-20000)/10);
  // Comisión, impuestos y adicionales van con el precio (12 %); costo, envío y publicidad, por unidad.
  close(price.floor,(2000+500)/.88);close(price.floorWithAds,(2000+500+2000)/.88);
  const at=price.floorWithAds;close(at-at*.12-2000-500-2000,0);
  assert.equal(channelPrice({...channel,units:0,revenue:0}),null);
  const without=channelPrice({...channel,unitCost:null});assert.equal(without.floor,null);assert.equal(without.floorWithAds,null);
});

test('qué cambió: los motivos suman la diferencia exacta',()=>{
  const at=(units,revenue,costs,ads)=>withAds(buildProducts([row(1,'tiendanube','A',units,revenue,costs)],[]),{store:{total:ads,campaigns:[]},meli:NONE}).products[0];
  const before=at(10,100000,[20000,5000,8000,3000,1000],10000),now=at(14,126000,[29400,7000,10500,3900,1400],52000);
  const change=productChange(now,before);
  assert.equal(change.status,'cambio');close(change.final,now.final-before.final);close(sum(change.parts,part=>part.amount),change.final);
  assert.equal(change.units,4);assert.equal(mainReason(change).key,'ads');
  assert.ok(change.parts.find(part=>part.key==='units').amount>0);assert.ok(change.parts.find(part=>part.key==='price').amount<0);
  assert.equal(productChange(now,undefined),null);
  assert.equal(productChange(now,at(0,0,undefined,0)).status,'nuevo');assert.equal(productChange(at(0,0,undefined,0),at(0,0,undefined,0)),null);
  assert.equal(productChange(before,before).status,'igual');assert.equal(mainReason(productChange(before,before)),null);
  // Dejó de venderse: todo lo que dejaba lo explican las unidades.
  const gone=productChange(at(0,0,undefined,0),before);close(sum(gone.parts,part=>part.amount),-before.final);
});

test('ordenar: de mayor a menor, y lo que no tiene dato al final siempre',()=>{
  const products=buildProducts(STORE,LINKS),names=(by,ascending=false,change=()=>null)=>sortProducts(products,by,ascending,change).map(item=>item.name);
  assert.equal(names('final')[0],'Desodorante corporal Deos™');
  assert.equal(names('margin').at(-1),'Derma Roller');assert.equal(names('margin',true).at(-1),'Derma Roller');
  assert.equal(names('change',false,item=>item.name==='Derma Roller'?5:null)[0],'Derma Roller');
});

test('el Excel trae la publicidad y lo que quedó, y sus totales cierran',()=>{
  const {products}=withAds(buildProducts(STORE,LINKS),{store:{total:33000,campaigns:[]},meli:NONE}),book=productBook(products,()=>null,text=>text);
  assert.deepEqual(book.map(sheet=>sheet.name),['Productos','Por canal','Por variante']);
  for(const sheet of book)for(const line of sheet.rows)assert.equal(line.length,sheet.headers.length,sheet.name);
  const [main,channels,variants]=book,at=(sheet,name)=>sheet.headers.indexOf(name),total=main.rows.at(-1);
  const cents=(a,b)=>assert.ok(Math.abs(a-b)<.05,`${a} ≠ ${b}`);
  cents(total[at(main,'Publicidad')].value,33000);cents(total[at(main,'Ganancia final')].value,sum(products,item=>item.final));
  cents(sum(channels.rows,line=>line[at(channels,'Ganancia final')].value),total[at(main,'Ganancia final')].value);
  assert.equal(variants.rows.length,STORE.length);
  assert.ok(xlsxBook(book).length>1000);
});
