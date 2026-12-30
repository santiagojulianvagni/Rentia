import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
registerHooks({resolve(specifier,context,next){try{return next(specifier,context);}catch(error){if(specifier.startsWith('.'))return next(`${specifier}.ts`,context);throw error;}}});
const {dollarEdits,planProductCosts}=await import('../lib/product-cost-plan.ts');
const {costGroups,costHistory,costsAfter,leftOf,raisedDraft,readDraft}=await import('../lib/cost-list.ts');

const row=(id,cost,extra={})=>({variant_id:id,product_id:id,product_name:`P${id}`,rentia_archived:0,provider:'tiendanube',sku:null,price:10000,store_cost:0,manual_cost:cost,effective_cost:cost||0,...extra});
const link=(from,to,units=1)=>({meliVariantId:from,storeVariantId:to,same:true,units});
const costs=plan=>Object.fromEntries(plan.set.map(item=>[item.variantId,item.cost]));

test('desde un día: el costo de antes queda guardado hasta ahí y los packs lo siguen',()=>{
  const rows=[row(1,1000),row(2,4000),row(3,1000),row(4,2500)],links=[link(2,1,4),link(3,1),link(4,1,2)];
  const plan=planProductCosts({rows,links,edits:[{variantId:1,cost:1200}],periods:[],from:'2026-12-20'});
  // El 4 tenía un costo propio (2 × 1.000 no es 2.500): no se toca.
  assert.deepEqual(costs(plan),{1:1200,2:4800,3:1200});
  assert.deepEqual(plan.add.map(item=>[item.variantId,item.until,item.cost]),[[1,'2026-12-20',1000],[2,'2026-12-20',4000],[3,'2026-12-20',1000]]);
});

test('una fecha anterior al último cambio usa el costo que valía ese día y borra lo posterior',()=>{
  const periods=[{variantId:1,until:'2026-10-01',cost:700,importId:null},{variantId:1,until:'2026-12-01',cost:900,importId:null}];
  const plan=planProductCosts({rows:[row(1,1000)],links:[],edits:[{variantId:1,cost:1200}],periods,from:'2026-11-10'});
  assert.deepEqual(plan.remove.map(item=>item.until),['2026-12-01']);
  assert.deepEqual(plan.add.map(item=>[item.until,item.cost]),[['2026-11-10',900]]);
  const same=planProductCosts({rows:[row(1,1000)],links:[],edits:[{variantId:1,cost:1200}],periods,from:'2026-12-01'});
  assert.deepEqual([same.remove.length,same.add.length],[0,0],'dos cambios el mismo día: queda el costo de antes del primero');
});

test('«siempre fue este» borra la historia; revisar sin cambiar la conserva',()=>{
  const periods=[{variantId:1,until:'2026-12-01',cost:900,importId:null}],base={rows:[row(1,1000)],links:[],periods,from:null};
  assert.equal(planProductCosts({...base,edits:[{variantId:1,cost:1200}]}).remove.length,1);
  assert.equal(planProductCosts({...base,edits:[{variantId:1,cost:1000}]}).remove.length,0);
  assert.equal(planProductCosts({...base,edits:[{variantId:1,cost:1000}],forget:true}).remove.length,1);
});

test('un producto sin costo no deja un cero en el pasado, y su pack se completa',()=>{
  const plan=planProductCosts({rows:[row(1,null),row(2,null)],links:[link(2,1,3)],edits:[{variantId:1,cost:500}],periods:[],from:'2026-12-20'});
  assert.deepEqual(costs(plan),{1:500,2:1500});assert.equal(plan.add.length,0);
});

test('un combo suma lo que lleva y sacarle el costo lo vuelve a calcular',()=>{
  const rows=[row(1,1000),row(2,300),row(3,9000)],links=[link(3,1,2),link(3,2,1)];
  assert.deepEqual(costs(planProductCosts({rows,links,edits:[{variantId:3,cost:null}],periods:[],from:null})),{3:2300});
  assert.deepEqual(costs(planProductCosts({rows:[row(1,1000),row(2,null),row(3,9000)],links,edits:[{variantId:3,cost:null}],periods:[],from:null})),{3:null},'si falta un costo, no inventa');
});

test('un costo que cambió en la tienda ajusta lo que sale de él',()=>{
  const plan=planProductCosts({rows:[row(1,null,{store_cost:1500,effective_cost:1500}),row(2,2000)],links:[link(2,1,2)],edits:[],periods:[],from:'2026-12-20',moved:new Map([[1,1000]])});
  assert.deepEqual(costs(plan),{2:3000});
});

test('los costos en dólares siguen al dólar solo si se movió 1 % o más',()=>{
  const rows=[row(1,14000,{cost_usd:10}),row(2,5000)];
  assert.deepEqual(dollarEdits(rows,1410),[]);
  assert.deepEqual(dollarEdits(rows,1500),[{variantId:1,cost:15000,usd:10}]);
  assert.deepEqual(dollarEdits(rows,null),[]);
});

test('la lista: un renglón por producto, primero sin costo y después los más vendidos',()=>{
  const rows=[row(1,1000),row(2,1000,{provider:'mercadolibre'}),row(3,4000,{provider:'mercadolibre'}),row(4,2000),row(5,null),row(6,null,{product_id:7}),row(7,800,{product_id:7}),row(8,100,{rentia_archived:1})];
  const groups=costGroups(rows,[link(2,1),link(3,1,4)],new Map([[1,2],[3,3],[4,9]]));
  assert.deepEqual(groups.map(group=>[group.id,group.sold]),[[5,0],[7,0],[1,14],[4,9]]);
  assert.deepEqual(groups[2].follows.map(item=>[item.row.variant_id,item.units]),[[2,1],[3,4]]);
  assert.equal(groups[1].options.length,2);
});

test('el mismo SKU en otra tienda va con su producto y cambia con él',()=>{
  const rows=[row(1,1000,{sku:'A'}),row(2,null,{sku:'A',provider:'mercadolibre',effective_cost:1000})];
  assert.equal(costGroups(rows,[],new Map()).length,1);
  assert.equal(costsAfter(rows,[],[{variantId:1,cost:1300}]).get(2),1300);
});

test('lo escrito: solo lo que cambia, en pesos o en dólares, y lo que no se entiende',()=>{
  const rows=[row(1,1000),row(2,14000,{cost_usd:10}),row(3,500),row(4,null)];
  const read=readDraft(rows,{1:{text:'1.000',usd:false},2:{text:'11',usd:true},3:{text:'1.23.4',usd:false},4:{text:'7.000,50',usd:false}},1400);
  assert.deepEqual(read,{edits:[{variantId:2,cost:15400,usd:11},{variantId:4,cost:7000.5}],invalid:[3]});
  assert.deepEqual(readDraft(rows,{4:{text:'5',usd:true}},null).invalid,[4],'sin cotización no se guarda en dólares');
  assert.deepEqual([raisedDraft(rows[0],8),raisedDraft(rows[1],8)],[{text:'1080',usd:false},{text:'10,8',usd:true}]);
});

test('lo que queda del precio y los costos que tuvo',()=>{
  assert.deepEqual([leftOf(10000,4000).state,leftOf(10000,8000).state,leftOf(10000,11000).state,leftOf(10000,0)],['bien','poco','pierde',null]);
  assert.deepEqual(costHistory({effective_cost:1200,cost_history:[{until:'2026-12-20T03:00:00.000Z',cost:1000},{until:'2026-10-01T03:00:00.000Z',cost:900}]}),
    [{from:'2026-12-20',until:null,cost:1200},{from:'2026-10-01',until:'2026-12-20',cost:1000},{from:null,until:'2026-10-01',cost:900}]);
  assert.deepEqual(costHistory({effective_cost:1200,cost_history:null}),[]);
});
