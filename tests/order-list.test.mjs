import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {createTestDatabase} from './helpers/postgres.mjs';

registerHooks({resolve(specifier,context,next){
  if(/\/lib\/session$/.test(specifier))return {url:'data:text/javascript,export async function getRentiaUser(){return globalThis.__ordersUser;}export function canManageRentia(user){return user.role!=="member";}',shortCircuit:true};
  if(specifier==='next/server')return next('next/server.js',context);
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
}});
const {setDatabase}=await import('../db/client.ts');
const {adShare,adsAside,canSplitByAd,dayAdsNote,packAdDays,unpackAdDays,inView,listTotals,rangeAround,sortOrders,viewCounts}=await import('../lib/order-list.ts');
const {orderSearch}=await import('../lib/order-search.ts');
const {orderBook}=await import('../lib/order-book.ts');
const {connectionHealth}=await import('../lib/connection-health.ts');
const ordersRoute=await import('../app/api/orders/route.ts'),exportRoute=await import('../app/api/orders/export/route.ts'),refundRoute=await import('../app/api/orders/refund-adjustment/route.ts');

const none={meta:0,google:0,tiktok:0,mercadolibre:0};
const context=(extra={})=>({mode:'igual',total:0,orders:0,revenue:0,spend:none,arrivals:none,...extra});
const sale=(id,extra={})=>({cursor_id:id,provider:'tiendanube',payment_status:'paid',status:'open',total:100,profit:60,source_created_at:`2026-12-${String(id).padStart(2,'0')}T12:00:00.000Z`,refund_loss:null,commission_source:'real',arrival:{key:'none'},...extra});

test('reparto por anuncio: cada plataforma a sus ventas y el total siempre es lo gastado',()=>{
  const orders=[sale(1,{arrival:{key:'meta_ads'}}),sale(2,{arrival:{key:'meta_ads'}}),sale(3),sale(4,{provider:'mercadolibre',arrival:null})];
  // Meta 100 entre 2 ventas; Mercado Ads 20 a la de Mercado Libre; Google 40 sin ventas propias: entre las 4.
  const ads=context({mode:'anuncio',total:160,orders:4,revenue:400,spend:{meta:100,google:40,tiktok:0,mercadolibre:20},arrivals:{meta:2,google:0,tiktok:0,mercadolibre:1}});
  assert.deepEqual(orders.map(order=>adShare(ads,order)),[60,60,10,30]);
  for(const mode of ['igual','proporcional','anuncio'])assert.equal(Math.round(orders.reduce((sum,order)=>sum+adShare({...ads,mode},order),0)),160,mode);
  assert.equal(canSplitByAd(ads),true);
  assert.equal(canSplitByAd({spend:{...none,mercadolibre:50},arrivals:{...none,mercadolibre:3}}),false);
  assert.equal(adShare(context(),orders[0]),0);
});

test('reparto por día: carga solo lo que pudo venir de un anuncio y lo que sobra queda aparte',()=>{
  const at=(day,key,extra={})=>sale(day,{arrival:{key},...extra}),meli=day=>sale(day,{provider:'mercadolibre',arrival:null});
  const orders=[at(20,'meta_ads'),at(20,'none'),at(20,'known'),at(20,'renewal'),at(20,'email'),at(21,'known'),at(29,'known'),at(29,'none'),meli(20),meli(20),sale(20,{provider:'local',arrival:null})];
  // Día 20: 100 entre 2; día 21: 40 sin nadie que los cargue; día 22: 60 sin ventas; Mercado Ads: 30 el 20 y 10 el 25.
  const spend={stores:{'2026-12-20':100,'2026-12-21':40,'2026-12-22':60},meli:{'2026-12-20':30,'2026-12-25':10}};
  const ads=context({mode:'dia',total:240,orders:10,revenue:1000,days:{spend,carriers:{stores:{'2026-12-20':2,'2026-12-29':1},meli:{'2026-12-20':2}}}});
  assert.deepEqual(orders.map(order=>adShare(ads,order)),[50,50,0,0,0,0,0,0,15,15,0]);
  assert.deepEqual(adsAside(ads),{spend:110,days:3});
  assert.equal(listTotals(orders,ads).ads+adsAside(ads).spend,240,'nada se pierde ni se cuenta dos veces');
  // Quien ya había comprado pero entró por un anuncio sí carga; y no depende del período: con un solo día da lo mismo.
  const short=context({mode:'dia',total:130,orders:5,days:{spend:{stores:{'2026-12-20':100},meli:{'2026-12-20':30}},carriers:ads.days.carriers}});
  assert.equal(adShare(short,orders[0]),50);assert.deepEqual(adsAside(short),{spend:0,days:0});
  assert.deepEqual(adsAside({...ads,mode:'igual'}),{spend:0,days:0});assert.equal(adShare({...ads,days:undefined},orders[0]),null);
  // De noche en Argentina todavía es el día anterior.
  assert.equal(adShare(ads,{...orders[0],source_created_at:'2026-12-21T01:00:00.000Z'}),50);
  assert.match(dayAdsNote(ads,orders[0]),/entre las 2 ventas/);assert.match(dayAdsNote(ads,orders[2]),/Ya te había comprado/);
  assert.match(dayAdsNote(ads,orders[4]),/No llegó por un anuncio/);assert.match(dayAdsNote(ads,orders[7]),/no gastaste/);assert.match(dayAdsNote(ads,orders[8]),/Mercado Ads/);assert.equal(dayAdsNote(ads,orders[3]),'');
  assert.deepEqual(unpackAdDays(packAdDays(spend)),spend);assert.equal(packAdDays({stores:{},meli:{}}),'');
  assert.deepEqual(unpackAdDays('cualquiera_1_2'),{stores:{},meli:{}});assert.deepEqual(unpackAdDays(''),{stores:{},meli:{}});
  const years=Object.fromEntries(Array.from({length:731},(_,index)=>[new Date(Date.UTC(2025,0,1+index)).toISOString().slice(0,10),123456.78]));
  assert.ok(packAdDays({stores:years,meli:years}).length<12000,'dos años entran en la dirección');
});

test('filtros, totales y orden por ganancia',()=>{
  const list=[sale(1,{profit:60}),sale(2,{profit:10,total:300}),sale(3,{payment_status:'voided',profit:0}),sale(4,{payment_status:'refunded',profit:-30,refund_loss:30}),sale(5,{payment_status:'refunded',profit:0}),sale(6,{payment_status:'pending',profit:0}),sale(7,{commission_source:'Sin costo de pago informado',profit:90})];
  const ads=context({total:90,orders:3,revenue:500}),ids=view=>list.filter(order=>inView(order,view,ads)).map(order=>order.cursor_id);
  assert.deepEqual(ids('cobradas'),[1,2,7]);assert.deepEqual(ids('pierden'),[2,4]);assert.deepEqual(ids('falta'),[5,7]);
  assert.deepEqual(ids('pendientes'),[6]);assert.deepEqual(ids('anuladas'),[3]);assert.deepEqual(ids('devueltas'),[4,5]);
  const totals=listTotals(list,ads);
  assert.deepEqual([totals.sales,totals.before,totals.ads,totals.refunds,totals.refundPending,totals.refundLoss],[3,130,90,2,1,30]);
  assert.deepEqual(sortOrders(list,'ganancia-mayor',ads).map(order=>order.cursor_id),[7,1,2,4,6,5,3]);
  assert.deepEqual(sortOrders(list,'ganancia-menor',ads).map(order=>order.cursor_id).slice(0,2),[4,2]);
  assert.deepEqual(sortOrders(list,'venta-mayor',ads)[0].cursor_id,2);assert.equal(sortOrders(list,'antiguas',ads)[0].cursor_id,1);
  assert.deepEqual(viewCounts([{provider:'tiendanube',payment_status:'paid',status:'open',total:3},{provider:'tiendanube',payment_status:'paid',status:'cancelled',total:1},{provider:'mercadolibre',payment_status:'refunded',status:'cancelled',total:2}]),{todas:6,cobradas:3,pendientes:0,anuladas:1,devueltas:2});
  assert.equal(viewCounts([{provider:'tiendanube',payment_status:'paid',status:'open',total:3}],'mercadolibre').todas,0);
});

test('lo que está en otras fechas abre meses enteros, sin pasarse de hoy ni de dos años',()=>{
  assert.deepEqual(rangeAround('2026-05-14','2026-05-14','2026-12-28'),{start:'2026-05-01',end:'2026-05-31'});
  assert.deepEqual(rangeAround('2026-05-14','2026-12-02','2026-12-28'),{start:'2026-05-01',end:'2026-12-28'});
  assert.deepEqual(rangeAround('2022-05-14','2026-11-02','2026-12-28'),{start:'2026-11-01',end:'2026-11-30'});
});

test('un número corto busca solo el número de orden',()=>{
  assert.deepEqual(orderSearch(' #400 ').binds,['400']);assert.match(orderSearch('400').sql,/^starts_with/);
  assert.equal(orderSearch('  ').sql,'TRUE');assert.equal(orderSearch('deos').binds.length,2);
});

test('el Excel: un dato por celda y el resumen cierra',()=>{
  const row=(extra)=>({number:'1',at:'2026-12-21T01:00:00.000Z',provider:'tiendanube',status:'paid',counting:'counted',items:'2 × Deos',units:2,method:'mercado-pago',type:'wallet',installments:1,arrival:'Anuncio de Meta',campaign:'Test',ad:null,currency:'ARS',total:100,costs:[20,10,5,0,0],profit:65,ads:30,...extra});
  const book=orderBook([row(),row({number:'2',counting:'refund',status:'refunded',costs:[15,0,0,0,0],profit:-15,ads:null}),row({number:'3',counting:'not-concreted',status:'voided',costs:null,profit:null,ads:null})],{store:'T',period:'dic',filter:'Todas',query:'',split:'Igual para todas'},text=>text);
  const [orders,summary]=book,cell=(line,name)=>orders.rows[line][orders.headers.indexOf(name)];
  // 01:00 UTC del 21 es el 20 a la noche en Argentina.
  assert.equal(cell(0,'Fecha').getDate(),20);assert.equal(cell(0,'Forma de pago'),'Billetera virtual');assert.equal(cell(0,'Ganancia final').value,35);
  assert.equal(cell(1,'Ganancia final').value,-15);assert.equal(cell(2,'Ganancia final'),null);assert.equal(cell(2,'Suma a tu ganancia'),'No, se anuló');
  const value=name=>summary.rows.find(line=>line[0]===name)[1].value;
  assert.equal(value('Antes de publicidad'),50);assert.equal(value('Te quedó, antes de gastos fijos'),20);
  assert.deepEqual(summary.bold.map(index=>summary.rows[index][0]),['Facturación','Antes de publicidad','Te quedó, antes de gastos fijos']);
  const withAside=orderBook([row()],{store:'T',period:'P',filter:'Todas',query:'',split:'Según el día',aside:40},text=>text)[1],line=name=>withAside.rows.find(item=>item[0]===name)[1].value;
  assert.equal(line('Te quedó, antes de gastos fijos'),line('Antes de publicidad')+line('Publicidad')-40);assert.equal(withAside.rows[withAside.bold[2]][0],'Te quedó, antes de gastos fijos');
  assert.equal(orderBook([row(),row({currency:'USD'})],{store:'',period:'',filter:'Todas',query:'',split:''},text=>text).length,1,'dos monedas no se suman');
});

test('un repaso común de Mercado Libre no se anuncia como importación en pausa',()=>{
  const now=Date.parse('2026-12-28T22:47:00.000Z');
  const health=(completed,extra={})=>connectionHealth({loaded:true,integrations:[{provider:'mercadolibre',status:'connected'}],tiendanube:null,meta:null,metaSelected:false,tiendanubeRunning:false,metaRunning:false,meliRunning:false,mercadolibre:{available:true,connection:{status:'connected',sellerId:'1'},phase:'products',pending:true,retryAt:now+60000,orders:27,products:9,pendingEvents:0,status:{last_completed_at:completed,last_error:null,webhook_status:'active'},...extra}},now).label;
  assert.equal(health('2026-12-28T20:40:00.000Z'),'Sincronizando…');
  assert.equal(health(null),'Importación en pausa');
  assert.equal(health('2026-12-28T10:00:00.000Z'),'Actualización pendiente');
});

test('la lista: buscar por producto, en otras fechas, filtrar, ordenar, exportar y cerrar una devolución de la tienda',async()=>{
  const {pg,driver}=await createTestDatabase();setDatabase(driver);
  for(const id of ['a','b'])await pg.query('INSERT INTO accounts (user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7)',[id,`${id}@example.invalid`,'T',id,'2026-01-01','2026-01-01','2026-01-01']);
  const add=async(user,id,number,date,extra={})=>{
    const row={provider:'tiendanube',status:'open',payment:'paid',method:'mercado-pago',total:10000,utm:null,name:'Máscara Hidrogel',cost:2000,fee:1000,...extra};
    await pg.query('INSERT INTO orders (user_id,provider,external_order_id,order_number,status,payment_status,payment_method,payment_type,source_shipping_cost,source_commission_cost,total,source_created_at,synced_at,landing_utm) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)',[user,row.provider,id,number,row.status,row.payment,row.method,'wire_transfer',500,row.fee,row.total,date,date,row.utm]);
    await pg.query('INSERT INTO order_items (user_id,provider,external_order_id,external_line_id,external_variant_id,name,quantity,unit_price,unit_cost) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)',[user,row.provider,id,'l','v',row.name,1,row.total,row.cost]);
  };
  const meta='utm_source=facebook&utm_medium=paid&utm_campaign=Mayo';
  await add('a','1540081','501','2026-12-10T12:00:00.000Z',{utm:meta});
  await add('a','1540082','502','2026-12-11T12:00:00.000Z',{name:'Deos',total:4000});
  await add('a','1540083','503','2026-12-12T12:00:00.000Z',{payment:'refunded',status:'cancelled',name:'Deos'});
  await add('a','2000019','2000019','2026-12-13T12:00:00.000Z',{provider:'mercadolibre',method:'mercadolibre'});
  await add('a','1540040','400','2026-05-14T12:00:00.000Z');
  await add('b','1540099','400','2026-12-10T12:00:00.000Z',{name:'Deos ajeno'});
  globalThis.__ordersUser={id:'a',role:'owner'};
  const period='start=2026-12-01&end=2026-12-28';
  const read=async query=>(await ordersRoute.GET(new Request(`https://example.invalid/api/orders?${period}&${query}`))).json();
  const numbers=data=>data.orders.map(order=>order.order_number);
  const all=await read('');
  assert.deepEqual(numbers(all),['2000019','503','502','501']);assert.deepEqual(all.counts,{todas:4,cobradas:3,pendientes:0,anuladas:0,devueltas:1});
  assert.deepEqual(all.channels,['mercadolibre','tiendanube']);assert.deepEqual(all.arrivals,{meta:1,google:0,tiktok:0,mercadolibre:1});assert.equal(all.totals,null);
  assert.ok(!JSON.stringify(all).includes('utm_source'),'el link de entrada no sale del servidor');
  assert.deepEqual(numbers(await read('q=mascara')),['2000019','501'],'sin tilde y sin mayúscula');
  assert.deepEqual(numbers(await read('q=mercado%20pago')),['503','502','501']);
  assert.deepEqual(numbers(await read('q=transferencia')).length,4);
  // 400 está en otra fecha; el de la otra tienda no aparece, y los códigos internos con "400" tampoco.
  const other=await read('q=400');
  assert.equal(other.orders.length,0);assert.deepEqual(other.elsewhere,{total:1,first:'2026-05-14T12:00:00.000Z',last:'2026-05-14T12:00:00.000Z'});
  assert.equal((await read('q=nada-de-esto')).elsewhere,null);
  assert.deepEqual(numbers(await read('channel=mercadolibre')),['2000019']);
  // 501 deja 6.500 y 502, 500. Con 6.000 de publicidad (2.000 cada una) pierde solo 502; por anuncio, toda va a 501.
  const losing=await read('view=pierden&split=igual&ads=6000,6000,0,0,0');
  assert.deepEqual(numbers(losing),['502']);assert.equal(losing.totals.before,500);assert.equal(losing.totals.ads,2000);
  assert.deepEqual(numbers(await read('view=pierden&split=anuncio&ads=6000,6000,0,0,0')),[]);
  assert.deepEqual(numbers(await read('view=pierden&split=anuncio&ads=7000,7000,0,0,0')),['501']);
  assert.equal(numbers(await read('sort=ganancia-menor&view=cobradas'))[0],'502');
  // Por día (sin pedir otra cosa): 502 es de alguien que ya había comprado y no carga nada; 501 carga todo lo del 10.
  await pg.query("UPDATE orders SET customer_key='k1' WHERE user_id='a' AND external_order_id IN ('1540040','1540082')");
  await pg.query("UPDATE orders SET customer_key='k1' WHERE user_id='b'");
  const adays=packAdDays({stores:{'2026-12-10':7000,'2026-12-11':900},meli:{'2026-12-13':8000}}),byDay=await read(`view=pierden&ads=15900,7900,0,0,8000&adays=${adays}`);
  assert.deepEqual(numbers(byDay),['2000019','501']);assert.equal(byDay.totals.ads,15000);
  assert.deepEqual(byDay.carriers,{stores:{'2026-12-10':1},meli:{'2026-12-13':1}});
  const known=(await read('')).orders.find(order=>order.order_number==='502');
  assert.equal(known.arrival.key,'known');assert.equal('bought_before' in known,false);
  assert.equal((await read('')).orders.find(order=>order.order_number==='501').arrival.key,'meta_ads');
  assert.deepEqual(numbers(await read('view=falta')),['503']);
  assert.equal((await read('page=0')).error,'invalid_page');
  const lines=(await (await exportRoute.GET(new Request(`https://example.invalid/api/orders/export?${period}&q=deos&split=anuncio&ads=7000,7000,0,0,0`))).text()).split('\n').filter(Boolean).map(line=>JSON.parse(line));
  assert.deepEqual(lines.map(line=>[line.number,line.items,line.units,line.ads]),[['502','1 × Deos',1,0],['503','1 × Deos',1,null]]);
  const close=async(adjustment,provider='tiendanube',user='a',id='1540083')=>{globalThis.__ordersUser={id:user,role:'owner'};const response=await refundRoute.POST(new Request('https://example.invalid/api/orders/refund-adjustment',{method:'POST',headers:{'content-type':'application/json',origin:'https://example.invalid'},body:JSON.stringify({provider,orderId:id,adjustment,confirm:true})}));globalThis.__ordersUser={id:'a',role:'owner'};return response.status;};
  const before=process.env.RENTIA_PUBLIC_ORIGIN;process.env.RENTIA_PUBLIC_ORIGIN='https://example.invalid';
  const gone={version:1,kind:'full_keep_product',shipping:300,fees:0,taxes:0,extra:0};
  assert.equal(await close(gone,'tiendanube','b'),409,'otra tienda no puede cerrarla');
  assert.equal(await close(gone,'shopify'),409);assert.equal(await close(gone,'tiendanube','a','1540082'),409,'una venta cobrada no es una devolución');
  assert.equal(await close(gone),200);
  const closed=await read('view=devueltas');
  assert.equal(closed.orders[0].refund_loss,2300);assert.equal(closed.totals.refundLoss,2300);assert.deepEqual(numbers(await read('view=falta')),[]);
  if(before===undefined)delete process.env.RENTIA_PUBLIC_ORIGIN;else process.env.RENTIA_PUBLIC_ORIGIN=before;
  setDatabase(null);await pg.close();
});
