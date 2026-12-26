import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createTestDatabase} from './helpers/postgres.mjs';

const ts=(await import('typescript')).default;
registerHooks({resolve(specifier,context,next){
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
},load(url,context,next){
  if(!url.startsWith('file:')||!url.endsWith('.ts'))return next(url,context);
  const source=readFileSync(fileURLToPath(url),'utf8');
  return {format:'module',shortCircuit:true,source:ts.transpileModule(source,{fileName:fileURLToPath(url),compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText};
}});
const KEY=Buffer.alloc(32,7).toString('base64');
Object.assign(process.env,{MELI_APP_ID:'12345',MELI_APP_SECRET:'synthetic',TOKEN_ENCRYPTION_KEY:KEY,RENTIA_PUBLIC_ORIGIN:'https://rentia.example.invalid'});
const places=await import('../lib/stock-places.ts');
const {stockDepots,fullPlan}=await import('../lib/stock-depots.ts');
const {mergeLinkedStock,sharedStockRows}=await import('../lib/stock-packs.ts');
const {meliFullSlots}=await import('../lib/mercadolibre-data.ts');
const {newImportProgress}=await import('../lib/ingestion-progress.ts');
const {setDatabase}=await import('../db/client.ts');
const {encryptToken}=await import('../lib/token-crypto.ts');
const {reconcileMercadoLibre}=await import('../lib/mercadolibre-sync.ts');
const {syncTiendanube}=await import('../lib/tiendanube.ts');
const {listStockLocations}=await import('../db/stock-places.ts');

const store=(variant_id,stock,units_sold=0,stock_places=null,effective_cost=100)=>({variant_id,provider:'tiendanube',sku:null,product_name:`T${variant_id}`,stock,units_sold,effective_cost,stock_places});
const meli=(variant_id,stock,units_sold,full,ref=`INV${variant_id}`,extra={})=>({variant_id,provider:'mercadolibre',sku:null,product_name:`M${variant_id}`,stock,units_sold,effective_cost:100,stock_places:full===null?null:[{id:'full',units:full,ref},...(stock>full?[{id:'propio',units:stock-full,ref}]:[])],...extra});
const link=(meliVariantId,storeVariantId,units=1)=>({meliVariantId,storeVariantId,same:true,units});
const total=rows=>rows.reduce((sum,row)=>sum+Math.max(0,row.stock||0)*row.effective_cost,0);

test('places are read from Tiendanube and Mercado Libre, and bad data is ignored',()=>{
  assert.deepEqual(places.tiendanubePlaces([{location_id:'A',stock:5},{location_id:'B',stock:'2'},{location_id:'A',stock:1},{location_id:'C',stock:null},{stock:9}]),[{id:'A',units:6},{id:'B',units:2}]);
  assert.equal(places.tiendanubePlaces(undefined),null);assert.equal(places.tiendanubePlaces([]),null);
  assert.deepEqual(places.meliStockPlaces({locations:[{type:'meli_facility',quantity:5},{type:'selling_address',quantity:9}]},'X'),[{id:'full',units:5,ref:'X'},{id:'propio',units:9,ref:'X'}]);
  assert.deepEqual(places.meliStockPlaces({locations:[{type:'seller_warehouse',quantity:3},{type:'seller_warehouse',quantity:4}]},'X'),[{id:'full',units:0,ref:'X'},{id:'propio',units:7,ref:'X'}]);
  assert.equal(places.meliStockPlaces({locations:[]},'X'),null);assert.equal(places.meliStockPlaces(null,'X'),null);
  assert.deepEqual(places.readPlaces([{id:'full',units:-3},{id:'',units:2},{id:'A',units:'x'},null]),[{id:'full',units:0}]);assert.equal(places.readPlaces('[]'),null);
  assert.deepEqual(places.tiendanubeLocations([{id:'A',name:{es_AR:'Local de Palermo'},is_default:false},{id:'B',name:'Central',is_default:'true'},{name:'sin id'}]),[{provider:'tiendanube',id:'A',name:'Local de Palermo',isDefault:false},{provider:'tiendanube',id:'B',name:'Central',isDefault:true}]);
  assert.deepEqual(meliFullSlots({id:'MLA1',inventory_id:null}),[]);
  assert.deepEqual(meliFullSlots({shipping:{logistic_type:'fulfillment'},variations:[{id:1},{id:2,inventory_id:'LCQI05831',user_product_id:'MLAU123'}]}),[{index:1,inventoryId:'LCQI05831',userProductId:'MLAU123',ref:'LCQI05831',shippedByFull:true}]);
});

test('Full is added to the store stock once: packs by units, shared listings only one time',()=>{
  // Tienda 96 + 24 en Full; el pack x4 tiene 5 packs en Full = 20 más. 3 es la de catálogo de 2 (mismo stock).
  const rows=[store(1,96,30),meli(2,24,60,24,'INVA'),meli(3,24,6,24,'INVA'),meli(4,5,3,5,'INVP')];
  const links=[link(2,1),link(4,1,4)];
  const merged=mergeLinkedStock(rows,links);
  assert.deepEqual(merged.map(row=>[row.variant_id,row.stock,row.fullUnits,row.units_sold]),[[1,140,44,30+60+6+12]]);
  assert.deepEqual(merged[0].linkedStock.map(item=>[item.variantId,item.auto]),[[2,false],[3,true],[4,false]]);
  const {depots,rows:out}=stockDepots(rows,links,[]);
  assert.deepEqual(depots.map(depot=>[depot.id,depot.name,depot.units,depot.value]),[['propio','Tu depósito',96,9600],['full','Full de Mercado Libre',44,4400]]);
  assert.equal(depots.reduce((sum,depot)=>sum+depot.value,0),total(merged),'los depósitos suman lo mismo que «Tu stock»');
  assert.equal(out[0].full.rate,(60+6+12)/30,'solo ventas de Mercado Libre');
  // Sin vínculos con la tienda: las dos publicaciones del mismo stock igual cuentan una vez.
  assert.deepEqual(mergeLinkedStock([meli(2,24,60,24,'INVA'),meli(3,24,6,24,'INVA')],[]).map(row=>[row.variant_id,row.stock,row.units_sold]),[[2,24,66]]);
  // Avisos y Renti, con la misma cuenta.
  const shared=sharedStockRows(rows.map(row=>({...row,sales_per_day:row.units_sold/30,days_stock:null})),links);
  assert.deepEqual(shared.map(row=>row.stock),[140,null,null,null]);
});

test('without Full nothing changes, and a store that does not track stock stays that way',()=>{
  const rows=[store(1,96,30),meli(2,90,60,null),store(5,null,4)];
  assert.deepEqual(mergeLinkedStock(rows,[link(2,1)]).map(row=>[row.stock,row.units_sold,row.fullUnits]),[[96,90,0],[null,4,0]]);
  const plain=rows.map(row=>({...row,sales_per_day:1,days_stock:1}));
  assert.equal(sharedStockRows(plain,[]),plain);
  assert.equal(stockDepots(rows,[link(2,1)],[]).depots.length,1);
  assert.equal(mergeLinkedStock([store(5,null),meli(6,8,3,8)],[link(6,5)])[0].stock,null);
});

test('store locations: names, the main one, and a guess when the main is unknown',()=>{
  const rows=[store(1,115,3,[{id:'A',units:95},{id:'B',units:20}]),store(2,30,1,[{id:'B',units:30}]),store(3,7),meli(4,9,2,null)];
  const locations=[{provider:'tiendanube',id:'A',name:'Central',isDefault:true},{provider:'tiendanube',id:'B',name:'Local de Palermo',isDefault:false}];
  assert.deepEqual(stockDepots(rows,[],locations).depots.map(depot=>[depot.name,depot.units]),[['Central',95+7+9],['Local de Palermo',50]]);
  assert.deepEqual(stockDepots(rows,[],[]).depots.map(depot=>[depot.name,depot.units]),[['Tu depósito',95+16],['Depósito 2',50]]);
});

test('what to send to Full: enough for the days chosen, never more than there is elsewhere',()=>{
  // 24 en Full, 2 por día: 12 días. Para 30 días faltan 36.
  assert.deepEqual(fullPlan(24,60,96,30,30),{status:'mandar',units:24,rate:2,days:12,send:36,partial:false});
  assert.deepEqual([fullPlan(24,60,10,30,30).send,fullPlan(24,60,10,30,30).partial],[10,true]);
  assert.equal(fullPlan(0,60,0,30,30).status,'sin_deposito');
  assert.equal(fullPlan(40,60,96,30,30).status,'bien');assert.equal(fullPlan(400,60,96,30,30).status,'sobra');
  assert.equal(fullPlan(140,0,95,30,30).status,'sin_ventas');
  assert.equal(fullPlan(24,60,96,30,60).send,96,'60 días: faltan 96');
  const {rows,toSend}=stockDepots([store(1,96),meli(2,24,60,24),store(3,50),meli(4,200,10,200)],[link(2,1)],[]);
  assert.deepEqual(rows.map(item=>[item.row.variant_id,item.full?.status??null]),[[1,'mandar'],[4,'sobra'],[3,null]]);
  assert.equal(toSend.length,1);
  const many=Array.from({length:4000},(_,index)=>index%2?meli(index,20,index%9,20):store(index,30)),start=performance.now();
  stockDepots(many,many.filter(row=>row.provider==='mercadolibre').map(row=>link(row.variant_id,row.variant_id-1)),[]);
  assert.ok(performance.now()-start<1500);
});

test('Tiendanube re-reads every product once to learn the locations, without importing sales again',()=>{
  const old={version:newImportProgress(null).version,since:null,until:'2026-12-20T00:00:00.000Z',productsPage:2,productsDone:true,windows:[],orders:1,products:1,done:true};
  const first=newImportProgress(old,new Date('2026-12-26T00:00:00.000Z'));
  assert.equal(first.allProducts,true);assert.equal(first.windows[0].start,'2026-12-19T23:55:00.000Z','las ventas siguen desde donde estaban');
  assert.equal(newImportProgress({...first,done:true},new Date('2026-12-27T00:00:00.000Z')).allProducts,undefined);
});

async function shop(pg,provider,external,token) {
  const sealed=await encryptToken(token,KEY);
  await pg.query("INSERT INTO accounts (user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES ('s','s@example.invalid','Owner','Store','2026-09-01','2026-09-01','2026-09-01')");
  await pg.query('INSERT INTO integrations (user_id,provider,external_store_id,encrypted_access_token,token_iv,status,connected_at,updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$7)',['s',provider,external,sealed.encryptedToken,sealed.iv,'connected','2026-11-01']);
}
const json=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{'content-type':'application/json'}});
const stored=async pg=>(await pg.query('SELECT external_variant_id AS id,stock,stock_places AS places FROM product_variants ORDER BY external_variant_id')).rows;

test('Mercado Libre sync: splits Full and own stock, and a failed lookup never stops the import',async()=>{
  const {pg,driver}=await createTestDatabase();setDatabase(driver);
  await shop(pg,'mercadolibre','777',JSON.stringify({version:1,accessToken:'fixture-access',refreshToken:'fixture-refresh',expiresAt:Date.now()+3600000,sellerId:'777'}));
  const item=(id,extra)=>({id,seller_id:777,title:id,status:'active',price:10,date_created:'2026-01-01T00:00:00Z',last_updated:'2026-12-01T00:00:00Z',pictures:[],variations:[],...extra});
  const items={
    MLA1:item('MLA1',{available_quantity:14,inventory_id:'AAAA1',user_product_id:'MLAU1',shipping:{logistic_type:'fulfillment'}}),
    MLA2:item('MLA2',{available_quantity:9,inventory_id:'BBBB2',shipping:{logistic_type:'fulfillment'}}),
    MLA3:item('MLA3',{available_quantity:6,inventory_id:'CCCC3',user_product_id:'MLAU3',shipping:{logistic_type:'fulfillment'}}),
    MLA4:item('MLA4',{available_quantity:80,user_product_id:'MLAU4',shipping:{logistic_type:'cross_docking'}}),
    MLA5:item('MLA5',{variations:[{id:51,available_quantity:3,inventory_id:'DDDD5',user_product_id:'MLAU5'},{id:52,available_quantity:4}],shipping:{logistic_type:'xd_drop_off'}}),
  };
  const calls=[],original=globalThis.fetch;let scans=0;
  globalThis.fetch=async input=>{
    const url=new URL(String(input)),path=url.pathname;calls.push(path);
    if(path==='/orders/search')return json({paging:{total:0},results:[]});
    if(path==='/users/777/items/search')return json(scans++?{results:[],scroll_id:'z'}:{results:Object.keys(items),scroll_id:'z'});
    if(path.startsWith('/items/'))return json(items[path.split('/')[2]]);
    if(path==='/user-products/MLAU1/stock')return json({id:'MLAU1',locations:[{type:'meli_facility',quantity:5},{type:'selling_address',quantity:9}]});
    if(path==='/inventories/BBBB2/stock/fulfillment')return json({total:8,available_quantity:7,not_available_quantity:1});
    if(path==='/user-products/MLAU5/stock')return json({locations:[{type:'meli_facility',quantity:0},{type:'selling_address',quantity:3}]});
    if(path.startsWith('/user-products/')||path.startsWith('/inventories/'))return json({error:'forbidden'},403);
    return json({id:777,site_id:'MLA'});
  };
  try{for(let turn=0;turn<6;turn++){const result=await reconcileMercadoLibre('s',true);if(!result.pending)break;}}finally{globalThis.fetch=original;}
  assert.deepEqual(await stored(pg),[
    {id:'MLA1',stock:14,places:[{id:'full',units:5,ref:'AAAA1'},{id:'propio',units:9,ref:'AAAA1'}]},
    {id:'MLA2',stock:9,places:[{id:'full',units:7,ref:'BBBB2'},{id:'propio',units:2,ref:'BBBB2'}]},
    {id:'MLA3',stock:6,places:[{id:'full',units:6,ref:'CCCC3'}]},
    {id:'MLA4',stock:80,places:null},
    {id:'MLA5:51',stock:3,places:[{id:'full',units:0,ref:'DDDD5'},{id:'propio',units:3,ref:'DDDD5'}]},
    {id:'MLA5:52',stock:4,places:null},
  ]);
  assert.ok(!calls.includes('/user-products/MLAU4/stock'),'sin Full no se consulta de más');
});

test('Tiendanube sync: stock per location and names; no permission for names keeps the store connected',async()=>{
  const {pg,driver}=await createTestDatabase();setDatabase(driver);
  await shop(pg,'tiendanube','123','fixture-token');
  let allowed=false,levels=true,stock=25,sold=[];const asked=[];
  const original=globalThis.fetch;
  globalThis.fetch=async input=>{
    const url=new URL(String(input)),path=url.pathname;
    if(path.endsWith('/locations'))asked.push('locations');
    if(path.endsWith('/orders')&&url.searchParams.get('per_page')==='100')return json(sold);
    if(path.endsWith('/locations'))return allowed?json([{id:'A',name:{es_AR:'Central'},is_default:true},{id:'B',name:{es_AR:'Local'},is_default:false}]):json({code:401},401);
    if(path.endsWith('/products'))return json([{id:1,name:{es:'Crema'},published:true,variants:[{id:11,price:'10',stock,stock_management:true,...(levels?{inventory_levels:[{location_id:'A',stock:20},{location_id:'B',stock:5}]}:{})},{id:12,price:'10',stock:null,stock_management:false,inventory_levels:[{location_id:'A',stock:null}]}]}]);
    if(path.endsWith('/orders'))return json([]);
    return json({plan_name:'Esencial'});
  };
  const run=async()=>{for(let turn=0;turn<6;turn++){const result=await syncTiendanube('s');if(!result.pending)break;}};
  try{
    await run();
    const split=[{id:'A',units:20},{id:'B',units:5}];
    assert.deepEqual(await stored(pg),[{id:'11',stock:25,places:split},{id:'12',stock:null,places:null}]);
    assert.deepEqual(await listStockLocations('s'),[]);
    assert.equal((await pg.query('SELECT status FROM integrations')).rows[0].status,'connected');
    // Sin permiso: el nombre sale de las ventas (con cualquiera de los dos nombres de campo).
    sold=[{id:1,fulfillments:[{assigned_location:{location_id:'B',name:'Local viejo'}}]},{id:2,fulfillment_orders:[{assigned_location:{id:'A',name:'Principal'}}]},{id:3,fulfillments:[{}]}];
    await run();
    assert.deepEqual((await listStockLocations('s')).map(item=>[item.id,item.name,item.isDefault]),[['B','Local viejo',false],['A','Principal',false]]);
    allowed=true;levels=false;await run();
    assert.deepEqual((await listStockLocations('s')).map(item=>[item.id,item.name,item.isDefault]),[['A','Central',true],['B','Local',false]]);
    assert.deepEqual((await stored(pg))[0].places,split,'si no viene el dato y el stock es el mismo, se conserva');
    stock=30;await run();
    assert.equal((await stored(pg))[0].places,null,'con otro total ya no vale');
    const before=asked.length;await run();
    assert.equal(asked.length,before,'con un solo depósito no se pregunta nada');
  }finally{globalThis.fetch=original;}
});
