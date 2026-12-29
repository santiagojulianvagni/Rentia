import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {createTestDatabase} from './helpers/postgres.mjs';

// Inventario ↔ Cashflow: el pago del pedido sugerido (unidades × costo) anotado en el Cashflow, el
// tiempo de llegada sacado de Importaciones y el stock de Mercado Libre y de la tienda contado dos veces.
registerHooks({resolve(specifier,context,next){
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
}});
const {importLeadDays,nameSimilarity,stockDuplicates,inventoryPlan,inventoryTotals,DEFAULT_PLAN}=await import('../lib/inventory-plan.ts');
const {mergeLinkedStock}=await import('../lib/stock-packs.ts');
const {stockOrderPayment,plannedOutflows}=await import('../lib/planned-payments.ts');
const {weeklySchedule}=await import('../lib/cashflow.ts');
const {setDatabase}=await import('../db/client.ts');
const store=await import('../db/inventory-cash.ts');

const pay=(date,paid=true)=>({concept:'sena',amount:100,currency:'USD',date,paid});
const row=(variant_id,provider,product_name,sku,stock,units_sold,effective_cost=1000)=>({variant_id,provider,product_name,sku,stock,units_sold,effective_cost});

test('lead time from Importaciones: first dated payment to arrival, the latest received import wins',()=>{
  const imports=[
    {name:'Vieja',lines:[{variantId:7}],arrivalDate:'2026-06-20',received:true,payments:[pay('2026-05-01'),pay('2026-06-01')]},
    {name:'Última',lines:[{variantId:7}],arrivalDate:'2026-11-20',received:true,payments:[pay(null),pay('2026-10-10'),pay('2026-10-05')]},
    {name:'En camino',lines:[{variantId:7}],arrivalDate:'2027-01-30',received:false,payments:[pay('2026-12-01',false)]},
    {name:'Otro producto',lines:[{variantId:8}],arrivalDate:'2026-11-01',received:true,payments:[pay('2026-10-01')]},
  ];
  assert.deepEqual(importLeadDays(imports,7),{days:46,name:'Última',from:'2026-10-05',to:'2026-11-20',received:true});
  // Sin ninguna que haya llegado, la estimada.
  assert.equal(importLeadDays(imports.filter(item=>item.received===false),7).days,60);
  // Sin fecha de llegada, sin pagos con fecha o con pagos después de la llegada: no hay dato.
  assert.equal(importLeadDays([{name:'x',lines:[{variantId:7}],arrivalDate:null,received:false,payments:[pay('2026-10-01')]}],7),null);
  assert.equal(importLeadDays([{name:'x',lines:[{variantId:7}],arrivalDate:'2026-10-01',received:true,payments:[pay(null),pay('2026-10-05')]}],7),null);
  assert.equal(importLeadDays(imports,99),null);
  // El plan usa ese tiempo: con 46 días de llegada + 7 de colchón y 2 por día, el punto de pedido es 106.
  const plan=inventoryPlan({stock:100,unitsSold:60,unitCost:500},{...DEFAULT_PLAN,leadDays:46});
  assert.equal(plan.reorderPoint,106);assert.equal(plan.status,'pedir');
});

test('stock counted twice: same SKU or a very similar name, only when both have stock and nobody answered',()=>{
  assert.equal(nameSimilarity('Desodorante corporal Deos™','Desodorante Corporal Deos Pastillas Pack X 2'),1);
  assert.equal(nameSimilarity('Cepillo 360','Crema facial de noche'),0);
  assert.ok(nameSimilarity('Mascara Hidrogel Bio-Colageno','Máscara hidrogel bio colágeno x4')>=0.8,'sin acentos ni guiones');
  const rows=[
    row(1,'tiendanube','Desodorante corporal Deos™','DEOS-120',377,72),
    row(2,'tiendanube','Cepillo 360','CEP-360',68,0),
    row(3,'mercadolibre','Desodorante Corporal Deos Pastillas Pack X 2',null,40,10),
    row(4,'mercadolibre','Cepillo Bambú','cep-360 ',12,3),
    row(5,'mercadolibre','Crema facial de noche',null,9,1),
    row(6,'mercadolibre','Desodorante corporal Deos',null,0,4),
  ];
  const found=stockDuplicates(rows,[]);
  assert.deepEqual(found.map(item=>[item.meli.variant_id,item.store.variant_id,item.reason]),[[3,1,'nombre'],[4,2,'sku']]);
  // Respondido (sí o no): no se vuelve a preguntar por ese par.
  assert.deepEqual(stockDuplicates(rows,[{meliVariantId:3,storeVariantId:1,same:false},{meliVariantId:4,storeVariantId:2,same:true}]),[]);
});

test('a confirmed link counts the stock once and adds Mercado Libre sales to the store pace',()=>{
  const rows=[row(1,'tiendanube','Desodorante corporal Deos™','DEOS-120',100,30,7000),row(3,'mercadolibre','Deos Pastillas',null,100,30,7000),row(9,'tiendanube','Otro','X',10,0,1000)];
  const merged=mergeLinkedStock(rows,[{meliVariantId:3,storeVariantId:1,same:true}]);
  assert.deepEqual(merged.map(item=>[item.variant_id,item.units_sold]),[[1,60],[9,0]]);
  assert.deepEqual(merged[0].linkedStock,[{variantId:3,name:'Deos Pastillas',provider:'mercadolibre',units:1,auto:false}]);
  const planned=merged.map(item=>({...item,plan:inventoryPlan({stock:item.stock,unitsSold:item.units_sold,unitCost:item.effective_cost})}));
  // 100 u. × 7.000 una sola vez (no 1.400.000) y el ritmo es 2 por día (60 en 30 días): te alcanza para 50 días.
  assert.equal(inventoryTotals(planned).value,100*7000+10*1000);
  assert.equal(planned[0].plan.rate,2);assert.equal(planned[0].plan.days,50);
  // "No son el mismo" no cambia nada.
  assert.equal(mergeLinkedStock(rows,[{meliVariantId:3,storeVariantId:1,same:false}]).length,3);
});

test('the suggested order becomes a Cashflow payment of units × cost on the order date',()=>{
  const plan=inventoryPlan({stock:5,unitsSold:60,unitCost:7000});
  assert.equal(plan.status,'pedir');
  // Tarde: 2 por día × (30 + 7 + 60) − 5 = 189 u. × 7.000.
  assert.equal(plan.orderQty,189);
  const payment=stockOrderPayment({productName:'Desodorante corporal Deos™',variantId:1,units:plan.orderQty,unitCost:plan.cost,date:'2026-12-20',dailyUnits:plan.rate});
  // Lleva lo que vende por día (2), para que el Cashflow no descuente dos veces esa reposición.
  assert.deepEqual(payment,{name:'Pedido · Desodorante corporal Deos™ (189 u.)',amount:1323000,date:'2026-12-20',variantId:1,units:189,dailyUnits:2});
  assert.equal(stockOrderPayment({productName:'x',variantId:1,units:3,unitCost:10,date:'2026-12-20'}).dailyUnits,null);
  // El calendario recibe las unidades y el ritmo solo de los pedidos de stock.
  assert.deepEqual(plannedOutflows([{...payment,id:1}],'2026-12-20'),[{name:payment.name,date:'2026-12-20',amount:1323000,units:189,dailyUnits:2}]);
  assert.equal(stockOrderPayment({productName:'x',variantId:1,units:10,unitCost:0,date:'2026-12-20'}),null);
  assert.equal(stockOrderPayment({productName:'x',variantId:1,units:0,unitCost:10,date:'2026-12-20'}),null);
  assert.equal(stockOrderPayment({productName:'x',variantId:1,units:3,unitCost:1234.567,date:'2026-12-20'}).amount,3703.7);
  // Vencidos caen hoy.
  assert.deepEqual(plannedOutflows([{name:'B',amount:5,date:'2026-12-28'},{name:'A',amount:7,date:'2026-12-01'},{name:'0',amount:0,date:'2026-12-22'}],'2026-12-20'),[{name:'A',date:'2026-12-20',amount:7},{name:'B',date:'2026-12-28',amount:5}]);
});

test('planned payments leave the cash calendar on their date but not the month profit',()=>{
  const input={today:'2026-12-20',receivables:{pagoNube:[],mercadolibre:{amount:0}},rules:[],dailySales:10000,marginBeforeAds:0.5,dailyAds:1000,openingBalance:100000,closeMonth:{month:'2026-12',profitSoFar:20000,fixed:0}};
  const without=weeklySchedule(input);
  const weeks=weeklySchedule({...input,plannedPayments:plannedOutflows([{name:'Pedido',amount:50000,date:'2026-12-23'},{name:'Vencido',amount:3000,date:'2026-12-10'}],'2026-12-20')});
  assert.equal(weeks[0].planned,53000);assert.deepEqual(weeks[0].plannedItems.map(item=>item.name),['Vencido','Pedido']);
  assert.equal(weeks[0].net,without[0].net-53000);
  assert.equal(weeks[1].planned,0);assert.equal(weeks[1].balance,without[1].balance-53000);
  // Comprar stock no es un gasto del mes: la ganancia del mes no cambia.
  assert.deepEqual(weeks.map(week=>week.monthProfit),without.map(week=>week.monthProfit));
});

test('planned payments and stock links are saved per store',async()=>{
  const {pg,driver}=await createTestDatabase();setDatabase(driver);
  for(const id of ['u','v'])await pg.query("INSERT INTO accounts (user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES ($1,$1||'@example.invalid','Owner','Store','2026-09-01','2026-09-01','2026-09-01')",[id]);
  const variant=async(user,provider,id)=>Number((await pg.query("INSERT INTO product_variants (user_id,provider,external_product_id,external_variant_id,synced_at) VALUES ($1,$2,$3,$3,'2026-09-01') RETURNING id",[user,provider,id])).rows[0].id);
  const tn=await variant('u','tiendanube','1'),ml=await variant('u','mercadolibre','MLA1'),otherStore=await variant('v','mercadolibre','MLA2');
  const saved=await store.createPlannedPayment('u',{name:'Pedido · Deos (10 u.)',amount:70000,date:'2026-12-22',variantId:tn,units:10,dailyUnits:0.5});
  assert.deepEqual(saved,{id:saved.id,name:'Pedido · Deos (10 u.)',amount:70000,date:'2026-12-22',variantId:tn,units:10,dailyUnits:0.5});
  const other=await store.createPlannedPayment('u',{name:'Contador',amount:5000,date:'2026-12-22',variantId:null,units:null});
  assert.equal(other.dailyUnits,null);
  assert.equal(await store.deletePlannedPayment('u',other.id),true);
  assert.equal(await store.countPlannedPayments('u'),1);
  assert.deepEqual(await store.listPlannedPayments('v'),[]);
  assert.equal(await store.deletePlannedPayment('v',saved.id),false,'otra tienda no lo puede borrar');
  assert.equal(await store.deletePlannedPayment('u',saved.id),true);
  assert.deepEqual(await store.listPlannedPayments('u'),[]);
  // Vínculos: los productos tienen que ser de la misma cuenta.
  const pack=await variant('u','tiendanube','2');
  assert.equal(await store.variantsBelongToUser('u',[ml,tn,tn]),true);
  assert.equal(await store.variantsBelongToUser('u',[otherStore,tn]),false);
  assert.equal(await store.variantsBelongToUser('u',[]),false);
  await store.saveStockLinks('u',[{meliVariantId:ml,storeVariantId:tn,same:false}]);
  await store.saveStockLinks('u',[{meliVariantId:ml,storeVariantId:tn,same:true,units:4}]);
  assert.deepEqual(await store.listStockLinks('u'),[{meliVariantId:ml,storeVariantId:tn,same:true,units:4}]);
  assert.deepEqual(await store.listStockLinks('v'),[]);
  // Un combo se reemplaza entero; las respuestas "son distintos" quedan.
  await store.saveStockLinks('u',[{meliVariantId:pack,storeVariantId:ml,same:false}]);
  await store.saveComboParts('u',pack,[{variantId:tn,units:2}]);
  await store.saveComboParts('u',pack,[{variantId:tn,units:3}]);
  assert.deepEqual((await store.listStockLinks('u')).filter(link=>link.meliVariantId===pack).map(link=>[link.storeVariantId,link.same,link.units]).sort((x,y)=>x[0]-y[0]),[[tn,true,3],[ml,false,1]].sort((x,y)=>x[0]-y[0]));
  await store.saveComboParts('u',pack,[]);
  assert.deepEqual((await store.listStockLinks('u')).filter(link=>link.meliVariantId===pack&&link.same),[]);
  // Fuera de rango no entra nada (todas juntas o ninguna).
  await assert.rejects(store.saveStockLinks('u',[{meliVariantId:pack,storeVariantId:tn,same:true,units:2},{meliVariantId:pack,storeVariantId:ml,same:true,units:0}]));
  assert.deepEqual((await store.listStockLinks('u')).filter(link=>link.meliVariantId===pack&&link.same),[]);
  assert.equal(await store.deleteStockLink('u',ml,tn),true);
  assert.deepEqual((await store.listStockLinks('u')).filter(link=>link.meliVariantId===ml),[]);
});

test('stock duplicates: same result as comparing every pair, and fast with big catalogs',()=>{
  // La cuenta de antes (cada publicación contra cada producto), para comparar.
  const brute=(rows,links)=>{
    const answered=new Set(links.map(link=>`${link.meliVariantId}:${link.storeVariantId}`)),linked=new Set(links.filter(link=>link.same).map(link=>link.meliVariantId));
    const stores=rows.filter(item=>item.provider!=='mercadolibre'&&item.stock>0),out=[];
    for(const meli of rows){
      if(meli.provider!=='mercadolibre'||!(meli.stock>0)||linked.has(meli.variant_id))continue;
      let best=null;
      for(const item of stores){
        if(answered.has(`${meli.variant_id}:${item.variant_id}`))continue;
        const sku=meli.sku&&item.sku&&meli.sku.trim()&&meli.sku.trim().toLowerCase()===item.sku.trim().toLowerCase();
        const score=sku?2:nameSimilarity(meli.product_name,item.product_name);
        if(score>=0.8&&(!best||score>best.score))best={item,score};
      }
      if(best)out.push([meli.variant_id,best.item.variant_id]);
    }
    return out;
  };
  const words=['crema','facial','noche','día','pack','x2','x3','sérum','vitamina','c','ácido','hialurónico','protector','solar','gel','de','con','bambú','cepillo','deos'];
  let seed=7;const random=()=>(seed=(seed*16807)%2147483647)/2147483647;
  const name=()=>Array.from({length:2+Math.floor(random()*4)},()=>words[Math.floor(random()*words.length)]).join(' ');
  const rows=[];
  for(let index=1;index<=400;index++)rows.push(row(index,index%2?'mercadolibre':'tiendanube',name(),random()<0.1?`S${Math.floor(random()*20)}`:null,random()<0.9?Math.floor(random()*50):0,3));
  const links=[{meliVariantId:1,storeVariantId:2,same:false},{meliVariantId:3,storeVariantId:4,same:true}];
  assert.deepEqual(stockDuplicates(rows,links).map(item=>[item.meli.variant_id,item.store.variant_id]),brute(rows,links));
  assert.deepEqual(stockDuplicates(rows,[]).map(item=>[item.meli.variant_id,item.store.variant_id]),brute(rows,[]));
  // 1.000 publicaciones × 1.000 productos con nombres distintos: no traba la pantalla.
  const big=[];
  for(let index=0;index<2000;index++)big.push(row(index+1,index<1000?'mercadolibre':'tiendanube',`Producto modelo ${index%1000} color ${index%7} talle ${index%5}`,null,5,1));
  const start=performance.now();
  assert.equal(stockDuplicates(big,[]).length,1000);
  assert.ok(performance.now()-start<1500,'tarda demasiado');
});
