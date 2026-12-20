import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {createTestDatabase} from './helpers/postgres.mjs';

// Cuenta y detalles: lugares del equipo, barra de uso del plan (la misma cuenta que el tope),
// textos para personas en vez de códigos y la hoja de imprimir.
registerHooks({resolve(specifier,context,next){
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
}});
const {seatBoxes,nextSeatPlan,invitationDaysLeft,MAX_SEAT_BOXES}=await import('../lib/team-seats.ts');
const {planUsage}=await import('../lib/plan-usage.ts');
const labels=await import('../lib/plain-labels.ts');
const {bestAds}=await import('../lib/best-ads.ts');
const {LEGAL}=await import('../lib/legal.ts');
const {setDatabase}=await import('../db/client.ts');
const database=await import('../db/database.ts');

test('team seats: used first, then pending invitations, then free',()=>{
  assert.deepEqual(seatBoxes({limit:5,active:2,pending:1}),['used','used','pending','free','free']);
  // Nunca más casilleros que el cupo, aunque haya más gente que lugares.
  assert.deepEqual(seatBoxes({limit:2,active:2,pending:3}),['used','used']);
  assert.deepEqual(seatBoxes({limit:3,active:1,pending:5}),['used','pending','pending']);
  assert.deepEqual(seatBoxes({limit:null,active:1,pending:0}),[]);
  assert.equal(seatBoxes({limit:MAX_SEAT_BOXES+1,active:1,pending:0}).length,0);
  assert.equal(seatBoxes({limit:20,active:2,pending:0}).length,20);
});

test('team seats: the next plan with more people, and invitation expiry in days',()=>{
  assert.equal(nextSeatPlan(2).id,'growth');
  assert.equal(nextSeatPlan(5).id,'pro');
  assert.equal(nextSeatPlan(10).id,'scale');
  assert.equal(nextSeatPlan(20),null);
  assert.equal(nextSeatPlan(null),null);
  const now=Date.parse('2026-12-20T12:00:00Z');
  assert.equal(invitationDaysLeft(now+7*86400000,now),7);
  // Días de calendario en Argentina: vence el 26 a la tarde → 6; esta misma tarde → hoy (0); 23:30 del 20 → hoy.
  assert.equal(invitationDaysLeft(now+6.2*86400000,now),6);
  assert.equal(invitationDaysLeft(now+3600000,now),0);
  assert.equal(invitationDaysLeft(Date.parse('2026-12-21T02:30:00Z'),now),0);
  assert.equal(invitationDaysLeft(Date.parse('2026-12-21T03:30:00Z'),now),1);
  assert.equal(invitationDaysLeft(now-1,now),0);
});

test('plan usage: calendar month in Argentina, reset day and projection',()=>{
  // 20 de diciembre: van 20 días y faltan 12 para el 1 de enero.
  const now=new Date('2026-12-20T15:00:00Z');
  const near=planUsage(271,300,now);
  assert.deepEqual([near.monthName,near.nextMonthName,near.daysGone,near.daysInMonth,near.daysToReset],['diciembre','enero',20,31,12]);
  assert.equal(near.remaining,29);
  assert.equal(near.state,'near');
  assert.equal(near.projected,Math.round(271/20*31));
  assert.equal(Math.round(near.percent),90);
  const ok=planUsage(142,300,now);
  assert.deepEqual([ok.state,ok.projected,ok.remaining],['ok',220,158]);
  // 200 en 20 días: todavía lejos del 85 %, pero al ritmo cierra en 310.
  const pace=planUsage(200,300,now);
  assert.deepEqual([pace.state,pace.projected],['projected_over',310]);
  const over=planUsage(300,300,now);
  assert.deepEqual([over.state,over.remaining,over.percent],['over',0,100]);
  const beyond=planUsage(320,300,now);
  assert.deepEqual([beyond.state,beyond.remaining,beyond.percent],['over',0,100]);
  const unlimited=planUsage(23,null,now);
  assert.deepEqual([unlimited.state,unlimited.remaining,unlimited.percent],['unlimited',null,0]);
  // 1 de enero a las 02:00 UTC todavía es 31 de diciembre en Argentina.
  const lastDay=planUsage(10,300,new Date('2027-01-01T02:00:00Z'));
  assert.deepEqual([lastDay.monthName,lastDay.daysGone,lastDay.daysToReset],['diciembre',31,1]);
  const february=planUsage(10,300,new Date('2028-02-10T12:00:00Z'));
  assert.equal(february.daysInMonth,29);
});

test('plain labels: order products, units and campaign names',()=>{
  assert.equal(labels.itemNames([{name:'Desodorante corporal Deos™'},{name:'Mascara Hidrogel Bio-Colageno'},{name:'Desodorante corporal Deos™'}]),'Desodorante corporal Deos™ + Mascara Hidrogel Bio-Colageno');
  assert.equal(labels.unitsLabel([{quantity:2},{quantity:1}]),'3 unidades');
  assert.equal(labels.unitsLabel([{quantity:1}]),'1 unidad');
  assert.equal(labels.unitsLabel([]),'');
  const names=labels.splitCampaignNames(['[NATURAE] DEOS | Advantage+ Ventas | AR | Oct26','[NATURAE] DEOS | ABO Testing Creativos | AR | Oct26','[NATURAE] DEOS | ABO Ganadores Mayo | AR | Nov26']);
  assert.equal(names.prefix,'[NATURAE] DEOS');
  assert.deepEqual(names.rows.map(row=>[row.name,row.tail]),[['Advantage+ Ventas','AR · Oct26'],['ABO Testing Creativos','AR · Oct26'],['ABO Ganadores Mayo','AR · Nov26']]);
  // Una sola campaña, o nombres sin nada en común: no se agrupa.
  assert.equal(labels.splitCampaignNames(['[NATURAE] DEOS | Advantage+']).prefix,'');
  const mixed=labels.splitCampaignNames(['Ventas noche','[NATURAE] DEOS | Test']);
  assert.equal(mixed.prefix,'');
  assert.deepEqual(mixed.rows.map(row=>row.name),['Ventas noche','[NATURAE] DEOS | Test']);
  // Aunque compartan todo menos el final, a cada fila le queda algo propio.
  const same=labels.splitCampaignNames(['A | B | C','A | B | D']);
  assert.equal(same.prefix,'A B');
  assert.deepEqual(same.rows.map(row=>row.name),['C','D']);
});

test('plain labels: Mercado Libre codes, stock days and dates',()=>{
  assert.equal(labels.meliListingLabel('gold_pro'),'Premium (cuotas sin interés)');
  assert.equal(labels.meliListingLabel('gold_special'),'Clásica');
  assert.equal(labels.meliLogisticLabel('xd_drop_off'),'lo llevás a un punto de despacho');
  assert.equal(labels.meliLogisticLabel('fulfillment'),'Full: lo envía Mercado Libre desde su depósito');
  assert.equal(labels.meliLogisticLabel('algo_nuevo'),'otro tipo de envío');
  assert.equal(labels.meliLogisticLabel(null),'');
  assert.deepEqual(labels.stockDuration(6360),{text:'más de 10 años de stock',overstock:true});
  assert.deepEqual(labels.stockDuration(1568),{text:'más de 4 años de stock',overstock:true});
  assert.deepEqual(labels.stockDuration(400),{text:'más de 1 año de stock',overstock:true});
  assert.deepEqual(labels.stockDuration(157),{text:'te alcanza para unos 5 meses',overstock:false});
  assert.deepEqual(labels.stockDuration(21),{text:'te alcanza para unas 3 semanas',overstock:false});
  assert.deepEqual(labels.stockDuration(5.7),{text:'te alcanza para 5 días',overstock:false});
  assert.deepEqual(labels.stockDuration(0.4),{text:'te alcanza para menos de 1 día',overstock:false});
  assert.equal(labels.stockDuration(null),null);
  assert.equal(labels.compactDate('2026-05-20'),'20 may 2026');
  assert.equal(labels.compactDate('2026-05-16','pt-BR'),'16 mai 2026');
  assert.equal(labels.listJoin(['Mercado Libre','Facturación externa']),'Mercado Libre y Facturación externa');
  assert.equal(labels.listJoin(['A','B','C']),'A, B y C');
});

test('price inputs show thousands and still read back as the same number',()=>{
  // Mismo lector que el simulador de precio de Mercado Libre.
  const read=text=>Number(text.replace(/[^\d,]/g,'').replace(',','.'))||0;
  for(const value of [59796,7000,51802.4,999,1234567.89]) assert.equal(read(labels.priceInputText(value)),value);
  assert.equal(labels.priceInputText(59796),'59.796');
  assert.equal(labels.priceInputText(51802.4),'51.802,4');
});

test('channels without sales are collapsed, unless every channel is empty',()=>{
  const tn={provider:'tiendanube',orders:35,revenue:3110408,netRevenue:2455557};
  const ml={provider:'mercadolibre',orders:0,revenue:0,netRevenue:0};
  const external={provider:'external',orders:0,revenue:0,netRevenue:0};
  const refunds={provider:'mercadolibre',orders:0,revenue:0,netRevenue:0,refundLoss:5000};
  assert.deepEqual(labels.idleChannelRows([tn,ml,external]),[ml,external]);
  assert.deepEqual(labels.idleChannelRows([tn,refunds]),[]);
  assert.deepEqual(labels.idleChannelRows([ml,external]),[]);
  assert.equal(labels.shareOfSales(512000,3165407).toFixed(1),'16.2');
  assert.equal(labels.shareOfSales(10,0),null);
});

test('best ads: only ads that left money, highest first, same math as Acciones',()=>{
  const ad=(adId,spend,purchaseValue,status='ACTIVE')=>({adId,name:adId,campaign:'C',adset:'S',status,kind:'imagen',thumbnail:null,spend,impressions:1000,linkClicks:10,purchases:purchaseValue?2:0,purchaseValue,purchasesClick:0,purchaseValueClick:0,videoViews3s:0,thruplays:0});
  // Margen 50 %: deja purchaseValue × 0,5 − spend.
  const ads=[ad('a',100000,400000),ad('b',50000,250000,'PAUSED'),ad('c',80000,100000),ad('d',0,0)];
  const best=bestAds(ads,{margin:.5,averageTicket:50000});
  assert.deepEqual(best.map(item=>[item.adId,item.profit]),[['a',100000],['b',75000]]);
  assert.equal(bestAds(ads,{margin:null,averageTicket:null}).length,0);
});

test('the ARCA guide shows the Rentia company CUIT, never an empty one',()=>{
  assert.equal(LEGAL.company,'IMPORTADORA SOLDOUT S.R.L.');
  assert.equal(LEGAL.taxId.replace(/\D/g,''),'30719669081');
});

// La barra de "Plan" y el tope cuentan lo mismo: ventas del mes sin canceladas ni reembolsadas.
const order=(id,createdAt,status='open',paymentStatus='paid')=>({externalId:id,number:id,currency:'ARS',status,paymentStatus,paymentMethod:'pago-nube',paymentType:null,paymentInstallments:null,shippingStatus:null,shippingCost:0,total:1000,subtotal:1000,discount:0,createdAt,updatedAt:createdAt,items:[]});
async function store(plan='free',status='active') {
  const {pg,driver}=await createTestDatabase();setDatabase(driver);
  await pg.query("INSERT INTO accounts (user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES ('s','s@example.invalid','Owner','Store','2026-08-01','2026-08-01','2026-08-01')");
  await pg.query("INSERT INTO subscriptions (user_id,plan_id,status,billing_cycle,trial_ends_at,created_at,updated_at) VALUES ('s',$1,$2,'monthly','2026-09-01','2026-08-01','2026-08-01')",[plan,status]);
  return pg;
}
const count=async(pg,table)=>Number((await pg.query(`SELECT COUNT(*) AS n FROM ${table}`)).rows[0].n);

test('cancelled and refunded orders do not count for the monthly quota',async()=>{
  delete process.env.RENTIA_BILLING_ENFORCED;
  await store('free','free');
  await database.upsertOrders('s','tiendanube',[
    order('a','2026-10-02T10:00:00+0000'),order('b','2026-10-03T10:00:00+0000'),
    order('c','2026-10-04T10:00:00+0000','cancelled'),order('d','2026-10-05T10:00:00+0000','open','refunded'),
    order('sept','2026-09-30T10:00:00+0000'),
  ]);
  const quota=await database.getOrderQuota('s',new Date('2026-10-11T00:00:00Z'));
  assert.equal(quota.used,2);
  assert.equal(quota.limit,100);
});

test('a cancelled order frees its slot in the monthly limit',async()=>{
  process.env.RENTIA_BILLING_ENFORCED='1';
  try {
    const pg=await store('free','free');
    await database.upsertOrders('s','tiendanube',Array.from({length:100},(_,i)=>order(`o${i}`,'2026-10-02T10:00:00+0000')));
    await database.upsertOrders('s','tiendanube',[order('late','2026-10-05T10:00:00+0000')]);
    assert.equal(await count(pg,'orders'),100);
    assert.equal(await count(pg,'skipped_orders'),1);
    // Se cancela una de las importadas: el cupo vuelve a tener lugar y la omitida entra.
    await database.upsertOrders('s','tiendanube',[order('o1','2026-10-02T10:00:00+0000','cancelled')]);
    assert.equal((await database.getOrderQuota('s',new Date('2026-10-11T00:00:00Z'))).used,99);
    await database.upsertOrders('s','tiendanube',[order('late','2026-10-05T10:00:00+0000')]);
    assert.equal(await count(pg,'orders'),101);
    assert.equal(await count(pg,'skipped_orders'),0);
  } finally { delete process.env.RENTIA_BILLING_ENFORCED; }
});
