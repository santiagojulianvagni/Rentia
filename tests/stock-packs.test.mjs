import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';

registerHooks({resolve(specifier,context,next){
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
}});
const {packUnits,stockParts,mergeLinkedStock,sharedStockRows,packSuggestions,comboList,makesLoop}=await import('../lib/stock-packs.ts');

const row=(variant_id,provider,product_name,stock,units_sold,effective_cost,extra={})=>({variant_id,product_id:variant_id,provider,product_name,sku:null,stock,units_sold,effective_cost,...extra});
const link=(from,to,units=1,same=true)=>({meliVariantId:from,storeVariantId:to,same,units});
const value=rows=>rows.reduce((sum,item)=>sum+(item.stock||0)*item.effective_cost,0);

// Una tienda con el mismo producto suelto, en packs y publicado varias veces en Mercado Libre.
const STORE=[
  row(1,'tiendanube','Desodorante corporal Deos™',373,64,7000),
  row(2,'tiendanube','Cepillo 360',68,0,40000),
  row(3,'tiendanube','Mascara Hidrogel Bio-Colageno',209,4,1000),
  row(1655,'tiendanube','Mascara Hidrogel Bio-Colageno x4',212,1,4000),
  row(4,'tiendanube','Nasal Stick - Alivio de Congestión',null,0,2500),
  row(5,'tiendanube','Derma Roller 5 en 1',30,0,9000),
  row(6,'tiendanube','Rutina Glow',28,0,15000),
  row(7,'tiendanube','Rutina Glow Completa',29,0,17500),
  row(9,'mercadolibre','Inhalador Nasal Para Gripe Aceite Esencial Menta Energizante',99,0,2500),
  row(10,'mercadolibre','Deos Pastillas Clorofila Para El Mal Olor Corporal Natural Sin Sabor',80,0,7000),
  row(11,'mercadolibre','Deos Skin Health, Detox Digestionsupport Natural Odor Sabor Sin Sabor',80,0,7000),
  row(12,'mercadolibre','Kit 4 Mascarilla Facial 100% Bicolágeno Reafirma Regenera Mixta',100,0,4000),
  row(13,'mercadolibre','Kit 2 Mascarillas Faciales Biocolágeno 100% Reafirma Regenera Tipo De Piel Mixta',100,0,2000),
  row(14,'mercadolibre','Pack X10 Mascarilla Facial Absorbible Bio Colágeno Tiktok Todo Tipo De Piel',99,0,10000),
  row(15,'mercadolibre','Desodorante Cápsulas Deos Desodorizante Interno Natural Sin Sabor 30ml',94,0,7000),
  row(16,'mercadolibre','Desodorante Cápsulas Deos Desodorizante Interno Natural Sin',94,0,7000),
];

test('units in the name: packs and kits, never sizes, measures or "5 en 1"',()=>{
  for(const [name,units] of [['Mascara x4',4],['Pack X10 Mascarilla',10],['Kit 2 Mascarillas',2],['Pack de 3 jabones',3],['Jabón 6 unidades',6],['Vasos 12 u.',12],['Set x 6 copas',6],
    ['Cepillo 360',1],['Derma Roller 5 en 1',1],['Kit 5 en 1',1],['Crema x 500 ml',1],['Crema x 50ml',1],['Bolsa 10x15 cm',1],['Lona 10 x 15',1],['Yerba x 1 kg',1],['Pack 500 gr',1],['Remera',1],['Jabón x1',1],['Cable x 2,5 mm',1]])
    assert.equal(packUnits(name),units,name);
});

test('suggestions on a real catalog: packs and repeated listings go to the loose product, nothing else',()=>{
  const groups=packSuggestions(STORE,[]);
  assert.deepEqual(groups.map(group=>[group.base.variant_id,group.items.map(item=>[item.row.variant_id,item.units]),group.value]),[
    [3,[[1655,4],[13,2],[12,4],[14,10]],2438000],
    [1,[[10,1],[11,1],[16,1],[15,1]],2436000],
  ]);
  // Confirmar todo: esas unidades dejan de contarse aparte.
  const links=groups.flatMap(group=>group.items.map(item=>link(item.row.variant_id,group.base.variant_id,item.units)));
  assert.equal(value(STORE),11859000);
  const merged=mergeLinkedStock(STORE,links);
  assert.equal(value(merged),6985000);
  assert.equal(merged.find(item=>item.variant_id===3).units_sold,8,'4 sueltas + 1 pack x4');
  assert.deepEqual(packSuggestions(STORE,links),[],'contestado: no se vuelve a preguntar');
  assert.deepEqual(packSuggestions(STORE,links.map(item=>({...item,same:false,units:1}))),[],'"son distintos" tampoco');
});

test('no question when it is not clear: many similar products, other cost, several variants or no stock',()=>{
  const shirts=[row(1,'tiendanube','Remera negra',10,1,5000),row(2,'tiendanube','Remera blanca',10,1,5000),row(3,'mercadolibre','Remera oversize algodón premium',10,1,5000)];
  assert.deepEqual(packSuggestions(shirts,[]),[],'"remera" la comparten varios productos');
  assert.deepEqual(packSuggestions([row(1,'tiendanube','Deos corporal',10,1,5000),row(2,'mercadolibre','Cápsulas Deos interno',10,1,6000)],[]),[],'otro costo');
  assert.deepEqual(packSuggestions([row(1,'tiendanube','Deos corporal',10,1,5000,{product_id:9}),row(3,'tiendanube','Deos corporal',10,1,5000,{product_id:9}),row(2,'mercadolibre','Cápsulas Deos interno',10,1,5000)],[]),[],'no se sabe cuál variante es');
  assert.deepEqual(packSuggestions([row(1,'tiendanube','Jabón de coco',10,1,1000),row(2,'tiendanube','Jabón de coco x3',10,1,9000)],[]),[],'el pack cuesta otra cosa');
  // Al revés (la publicación suelta contra el pack de la tienda) no se sugiere: usaría un cuarto.
  assert.deepEqual(packSuggestions([row(1,'tiendanube','Máscara hidrogel x4',10,1,4000),row(2,'mercadolibre','Máscara hidrogel',10,1,1000)],[]),[]);
  // La publicación del pack va al suelto, pasando por el pack de la tienda.
  const chain=[row(1,'tiendanube','Máscara hidrogel',10,1,1000),row(2,'tiendanube','Máscara hidrogel x4',10,1,4000),row(3,'mercadolibre','Máscara hidrogel x4',10,1,4000)];
  assert.deepEqual(packSuggestions(chain,[]).map(group=>[group.base.variant_id,group.items.map(item=>[item.row.variant_id,item.units])]),[[1,[[2,4],[3,4]]]]);
  assert.deepEqual(packSuggestions(chain,[link(2,1,4)]).map(group=>[group.base.variant_id,group.items.map(item=>[item.row.variant_id,item.units])]),[[1,[[3,4]]]]);
});

test('combos with several products, chains and loops',()=>{
  const rows=[row(1,'tiendanube','Crema',40,10,1000),row(2,'tiendanube','Sérum',9,3,2000),row(3,'tiendanube','Rutina',28,5,15000),row(4,'mercadolibre','Rutina ML',28,2,15000),row(5,'tiendanube','Sin control',null,0,500)];
  const links=[link(3,1,2),link(3,2,1),link(4,3,1)];
  assert.deepEqual(stockParts(rows,links).get(4),[{variantId:1,units:2},{variantId:2,units:1}]);
  const merged=mergeLinkedStock(rows,links);
  assert.deepEqual(merged.map(item=>[item.variant_id,item.units_sold]),[[1,10+2*5+2*2],[2,3+5+2],[5,0]]);
  const combos=comboList(rows,links);
  assert.deepEqual(combos.map(combo=>[combo.row.variant_id,combo.parts.length,combo.canMake,combo.cost]),[[3,2,9,4000],[4,1,9,4000]]);
  // Sin control de stock o sin costo en un producto: no se inventa.
  const partial=comboList([...rows.slice(0,3),{...rows[4],effective_cost:0}],[link(3,1),link(3,5)])[0];
  assert.equal(partial.canMake,null);assert.equal(partial.cost,null);
  // Producto que ya no está: el pack se vuelve a contar aparte. Vuelta: no se toca nada.
  assert.equal(mergeLinkedStock(rows.slice(1),[link(3,1,2)]).length,4);
  assert.equal(mergeLinkedStock(rows,[link(1,2),link(2,1)]).length,5);
  assert.equal(makesLoop(links,1,[4]),true);assert.equal(makesLoop(links,3,[1,2]),false);assert.equal(makesLoop([],3,[3]),true);
});

test('alerts and Renti: a pack has no stock of its own and the loose product carries every sale',()=>{
  const rows=[{...row(1,'tiendanube','Suelto',20,30,1000),sales_per_day:1,days_stock:20},{...row(2,'tiendanube','Pack x4',2,30,4000),sales_per_day:1,days_stock:2}];
  const shared=sharedStockRows(rows,[link(2,1,4)]);
  assert.deepEqual(shared.map(item=>[item.stock,item.sales_per_day,item.days_stock]),[[20,5,4],[null,1,null]]);
  assert.equal(sharedStockRows(rows,[link(2,1,4,false)]),rows);
});

test('big catalogs do not freeze the screen',()=>{
  const big=[];
  for(let index=0;index<4000;index++)big.push(row(index+1,index%2?'mercadolibre':'tiendanube',`Producto modelo ${Math.floor(index/4)} color ${index%7}${index%4===2?' x3':''}`,5,1,1000));
  const start=performance.now();packSuggestions(big,[]);
  assert.ok(performance.now()-start<2500,`tarda demasiado: ${Math.round(performance.now()-start)} ms`);
});
