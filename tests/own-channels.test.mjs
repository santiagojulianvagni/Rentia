import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {createTestDatabase} from './helpers/postgres.mjs';

// Canales propios: cada uno junta sus ventas sueltas y sus totales por día, con sus porcentajes de cada momento.
registerHooks({resolve(specifier,context,next){
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
}});
const {setDatabase}=await import('../db/client.ts');
const database=await import('../db/database.ts');
const db=await import('../db/own-channels.ts');
const {percentsAt,splitStoreSales,mergeChannels}=await import('../lib/own-channels.ts');
const {changeHistory}=await import('../lib/channel-costs.ts');
const {emptySalesChannel,salesChannelLabel,isOfflineChannel}=await import('../lib/sales-channels.ts');
const account=pg=>pg.query("INSERT INTO accounts (user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES ('s','s@example.invalid','Owner','Store','2026-08-01','2026-08-01','2026-08-01')");

test('channels keep their own days, a sheet replaces only its days and can be undone',async()=>{
  const {pg,driver}=await createTestDatabase();setDatabase(driver);await account(pg);
  const palermo=await db.createChannel('s',{name:'Palermo',kind:'local',costPercent:40,feePercent:3}),belgrano=await db.createChannel('s',{name:'Belgrano',kind:'local',costPercent:35,feePercent:0});
  assert.equal(palermo.provider,'directa_local');
  assert.equal(belgrano.provider,`directa_local_${belgrano.id}`);
  assert.equal(palermo.taxPercent,null,'a new channel uses the taxes of the whole store');
  assert.equal(await db.createChannel('s',{name:'Palermo',kind:'feria',costPercent:1,feePercent:1}),'taken');

  await db.saveChannelDays('s',palermo.id,[{date:'2026-10-01',orders:5,revenue:50000,productCost:null},{date:'2026-10-02',orders:4,revenue:40000,productCost:16000}]);
  await db.saveChannelDays('s',belgrano.id,[{date:'2026-10-01',orders:1,revenue:9000}]);
  // Corregir un día sin mandar el costo conserva el que tenía; en cero, el día se borra.
  await db.saveChannelDays('s',palermo.id,[{date:'2026-10-02',orders:4,revenue:41000}]);
  const october=()=>db.getChannelDays('s',palermo.id,'2026-10-01','2026-10-31');
  assert.deepEqual((await october())[1],{date:'2026-10-02',orders:4,revenue:41000,productCost:16000});

  await db.importChannelDays('s',palermo.id,'caja.xlsx',[{date:'2026-10-02',orders:6,revenue:60000,productCost:null},{date:'2026-10-03',orders:2,revenue:20000,productCost:null},{date:'2026-10-04',orders:1,revenue:9999.99,productCost:100}]);
  assert.deepEqual((await october()).map(day=>[day.date,day.revenue]),[['2026-10-01',50000],['2026-10-02',60000],['2026-10-03',20000],['2026-10-04',9999.99]]);
  assert.deepEqual((await db.channelBook('s')).channels.map(channel=>[channel.name,channel.days,channel.lastImport?.file??null,channel.lastImport?.days??null]),[['Palermo',4,'caja.xlsx',3],['Belgrano',1,null,null]]);
  // El día 3 se corrigió después a mano: al deshacer, queda.
  await db.saveChannelDays('s',palermo.id,[{date:'2026-10-03',orders:2,revenue:25000}]);
  assert.deepEqual(await db.undoImport('s',palermo.id),{undone:2,kept:1});
  assert.deepEqual((await october()).map(day=>[day.date,day.orders,day.revenue,day.productCost]),[['2026-10-01',5,50000,null],['2026-10-02',4,41000,16000],['2026-10-03',2,25000,null]]);
  assert.equal(await db.undoImport('s',palermo.id),null);
  assert.equal((await db.getChannelDays('s',belgrano.id,'2026-10-01','2026-10-31')).length,1);
  await pg.close();
});

test('old revenue without a channel moves into one without touching its days',async()=>{
  const {pg,driver}=await createTestDatabase();setDatabase(driver);await account(pg);
  for(const [date,revenue] of [['2026-09-01',1000],['2026-09-02',2000]])await pg.query("INSERT INTO external_revenue (user_id,revenue_date,order_count,revenue,currency,updated_at) VALUES ('s',$1,1,$2,'ARS','x')",[date,revenue]);
  const feria=await db.createChannel('s',{name:'Feria',kind:'feria',costPercent:0,feePercent:0});
  await db.saveChannelDays('s',feria.id,[{date:'2026-09-02',orders:3,revenue:9000}]);
  assert.deepEqual((await db.channelBook('s')).unassigned,{days:2,first:'2026-09-01',last:'2026-09-02'});
  assert.deepEqual(await db.assignLooseDays('s',feria.id),{moved:1,left:1});
  assert.deepEqual((await db.getChannelDays('s',feria.id,'2026-09-01','2026-09-30')).map(day=>day.revenue),[1000,9000]);
  await pg.close();
});

test('a new percentage counts from its day and taxes come from the store',()=>{
  const store={id:1,provider:'directa_local',name:'Local',costPercent:50,feePercent:5,taxPercent:null,history:changeHistory({costPercent:40,feePercent:5},[],{costPercent:50,feePercent:5},'2026-12-10')};
  assert.equal(percentsAt(store,'2026-12-09').costPercent,40);
  assert.equal(percentsAt(store,'2026-12-10').costPercent,50);
  const taxes={percent:4,history:[{until:'2026-12-10T03:00:00.000Z',percent:2}]};
  const rows=[{store_id:1,revenue_date:'2026-12-09',order_count:2,revenue:1000},{store_id:1,revenue_date:'2026-12-10',order_count:1,revenue:1000},{store_id:null,revenue_date:'2026-12-10',order_count:9,revenue:500}];
  const split=splitStoreSales(rows,[store],taxes);
  assert.deepEqual(split.priced.map(day=>[day.productCost,day.fees,day.taxes,day.profit]),[[400,50,20,530],[500,50,40,410]]);
  assert.deepEqual(split.unpriced,[{date:'2026-12-10',orders:9,revenue:500}]);
  // Un canal de antes con su propio % de impuestos lo mantiene.
  assert.equal(splitStoreSales(rows.slice(0,1),[{...store,taxPercent:0}],taxes).totals.taxes,0);
  // Ventas sueltas y totales por día del mismo canal: una sola fila.
  const single={...emptySalesChannel('directa_local'),orders:1,revenue:300,coveredProfit:100,completeOrders:1};
  const [row,...rest]=mergeChannels([single,emptySalesChannel('tiendanube'),...split.channels]);
  assert.equal(rest.length,1);
  assert.deepEqual([row.orders,row.revenue,row.coveredProfit,row.completeOrders],[4,2300,1040,4]);
});

test('channel names fall back to their kind and tell what is sold in person',()=>{
  assert.equal(salesChannelLabel('directa_whatsapp'),'WhatsApp');
  assert.equal(salesChannelLabel('directa_local_12'),'Venta en local');
  assert.equal(isOfflineChannel('directa_feria_3'),true);
  assert.equal(isOfflineChannel('directa_instagram'),false);
  assert.equal(isOfflineChannel('tiendanube'),false);
});

test('old cart contacts are erased after 90 days',async()=>{
  const {pg,driver}=await createTestDatabase();setDatabase(driver);await account(pg);
  const cart=(id,createdAt)=>({externalId:id,createdAt,completedAt:null,total:1000,currency:'ARS',units:1,items:[],contactEncrypted:'cifrado',contactIv:'iv'});
  await database.upsertAbandonedCarts('s','tiendanube',[cart('viejo','2026-06-01T10:00:00Z'),cart('nuevo','2026-10-15T10:00:00Z')]);
  // Una actualización sin contacto no borra el que ya estaba guardado.
  await database.upsertAbandonedCarts('s','tiendanube',[{...cart('nuevo','2026-10-15T10:00:00Z'),contactEncrypted:null,contactIv:null}]);
  await database.purgeOldCartContacts('s',Date.parse('2026-10-19T00:00:00Z'));
  const rows=(await pg.query('SELECT external_id,contact_encrypted FROM abandoned_checkouts ORDER BY external_id')).rows;
  assert.deepEqual(rows.map(row=>[row.external_id,row.contact_encrypted]),[['nuevo','cifrado'],['viejo',null]]);
  await pg.close();
});
