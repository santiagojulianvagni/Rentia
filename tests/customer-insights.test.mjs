import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';

// customer-insights importa otros archivos de lib sin extensión, como lo resuelve Next.js.
registerHooks({resolve(specifier,context,next){
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
}});
const {argentinaSlot,customerInsights,paymentLabel}=await import('../lib/customer-insights.ts');
const {shippingName}=await import('../lib/shipping-names.ts');
const {provinceName,countProvinces}=await import('../lib/provinces.ts');

test('provinces written in different ways count once',()=>{
  assert.equal(provinceName('Capital Federal'),'CABA');
  assert.equal(provinceName('Ciudad Autónoma de Buenos Aires'),'CABA');
  assert.equal(provinceName('Bs. As.'),'Buenos Aires');
  assert.equal(provinceName('Provincia de Buenos Aires'),'Buenos Aires');
  assert.equal(provinceName('CORDOBA'),'Córdoba');
  assert.equal(provinceName('Tierra del Fuego, Antártida e Islas del Atlántico Sur'),'Tierra del Fuego');
  assert.equal(provinceName('Montevideo'),null);
  assert.equal(countProvinces(['CABA','Capital Federal','Cordoba','Córdoba','Neuquen',null,'Narnia']),3);
});
const {customerKey,placeName,tiendanubeCategories,tiendanubeOrderExtras}=await import('../lib/order-customer.ts');

const order=(values)=>({provider:'tiendanube',customerKey:null,firstOrderAt:null,province:null,city:null,shippingMethod:null,paymentMethod:null,paymentType:null,installments:null,createdAt:'2026-10-05T15:00:00.000Z',total:1000,storefront:'store',...values});

test('Tiendanube orders keep only an anonymous customer code plus where and how they ship',()=>{
  const extras=tiendanubeOrderExtras({customer:{id:123,email:'ana@example.com',name:'Ana'},shipping_address:{province:'BUENOS AIRES',city:'la plata'},shipping_option:'Correo Argentino - Clásico',storefront:'store'});
  assert.equal(extras.customerKey,customerKey('tiendanube','123'));
  assert.equal(extras.customerKey.length,24);
  assert.ok(!JSON.stringify(extras).includes('ana@example.com')&&!JSON.stringify(extras).includes('Ana'));
  assert.equal(extras.province,'Buenos Aires');
  assert.equal(extras.city,'La Plata');
  assert.equal(extras.shippingMethod,'Correo Argentino - Clásico');
  assert.equal(tiendanubeOrderExtras({shipping_pickup_type:'pickup'}).shippingMethod,'Retiro en el local');
  assert.equal(tiendanubeOrderExtras({}).customerKey,null);
  assert.equal(placeName('ciudad autónoma de buenos aires'),'Ciudad Autónoma de Buenos Aires');
  assert.equal(placeName('caba (capital federal)'),'CABA (Capital Federal)');
  assert.deepEqual(tiendanubeCategories({categories:[{name:{es:'Remeras'}},{name:{es:'Verano'}},{name:{es:'Remeras'}}]}),['Remeras','Verano']);
});

test('new and returning customers, places, payments and the purchase heatmap',()=>{
  const orders=[
    order({customerKey:'a',firstOrderAt:'2026-10-05T12:00:00.000Z',createdAt:'2026-10-05T12:00:00.000Z',province:'Córdoba',city:'Córdoba',paymentType:'credit_card',installments:3,total:3000,profit:900}),
    order({customerKey:'a',firstOrderAt:'2026-10-05T12:00:00.000Z',province:'Córdoba',city:'Córdoba',paymentType:'credit_card',installments:1,total:1000}),
    order({customerKey:'b',firstOrderAt:'2026-03-01T10:00:00Z',province:'Buenos Aires',city:'La Plata',paymentMethod:'pago-nube',shippingMethod:'Retiro en el local',total:2000,profit:800}),
    order({provider:'mercadolibre',paymentType:'account_money',createdAt:'2026-10-06T02:30:00Z',total:500}),
  ];
  const result=customerInsights(orders,'2026-10-01T00:00:00Z');
  // "a" compró por primera vez y repitió: es nuevo y también volvió. "b" ya había comprado antes.
  assert.deepEqual([result.customers.total,result.customers.newCount,result.customers.returningCount,result.customers.both],[2,1,2,1]);
  assert.deepEqual(result.customers.first,{orders:1,revenue:3000,profit:900,known:1,knownRevenue:3000});
  // A la segunda compra de "a" le falta un costo: cuenta como venta, pero no en lo que deja.
  assert.deepEqual(result.customers.again,{orders:2,revenue:3000,profit:800,known:1,knownRevenue:2000});
  assert.deepEqual(result.channels.map(row=>[row.provider,row.orders]),[['tiendanube',3],['mercadolibre',1]]);
  assert.deepEqual(result.devices.map(row=>row.name),['Desde la computadora']);
  assert.equal(result.totals.coverage,.75);
  assert.equal(result.provinces[0].name,'Córdoba');
  assert.equal(result.provinces[0].orders,2);
  assert.deepEqual(result.payments.map(row=>row.name),['Tarjeta de crédito','Pago Nube','Dinero en cuenta']);
  assert.deepEqual(result.installments.map(row=>row.name).sort(),['1 pago','3 cuotas']);
  // 2026-10-05 15:00 UTC es lunes 12:00 en Argentina; 2026-10-06 02:30 UTC es lunes 23:30.
  assert.equal(result.heat[0][12].orders,2);
  assert.equal(result.heat[0][9].orders,1);
  assert.equal(result.heat[0][23].orders,1);
});

test('in a whole year everybody is new, and those who bought again still count as returning',()=>{
  const buy=(key,first,created)=>order({customerKey:key,firstOrderAt:first,createdAt:created}),a='2026-02-01T10:00:00.000Z',b='2026-03-01T10:00:00.000Z';
  const {customers}=customerInsights([buy('a',a,a),buy('a',a,'2026-04-01T10:00:00.000Z'),buy('b',b,b)],'2026-01-01T00:00:00Z');
  assert.deepEqual([customers.total,customers.newCount,customers.returningCount,customers.both],[2,2,1,1]);
  // Dos órdenes del mismo instante: una sola es la primera.
  const twin=customerInsights([buy('a',a,a),buy('a',a,a)],'2026-01-01T00:00:00Z').customers;
  assert.deepEqual([twin.first.orders,twin.again.orders],[1,1]);
});

test('the same carrier written in two ways is one row',()=>{
  assert.equal(shippingName('Envío Nube - Correo Argentino Clásico a domicilio'),'Correo Argentino a domicilio');
  assert.equal(shippingName('Correo Argentino Clasico - Envio a domicilio'),'Correo Argentino a domicilio');
  assert.equal(shippingName('Andreani Estándar - Retiro en sucursal'),'Andreani a sucursal');
  assert.equal(shippingName('Retiro en el local'),'Retiro en el local');
  assert.equal(shippingName('Moto propia'),'Moto propia');
  assert.equal(shippingName('  '),null);
});

test('payment names and Argentine time slots',()=>{
  assert.equal(paymentLabel({paymentType:null,paymentMethod:'mercadopago'}),'Mercado Pago (no informa con qué)');
  assert.equal(paymentLabel({paymentType:'bank_transfer',paymentMethod:null}),'Transferencia');
  assert.deepEqual(argentinaSlot('2026-10-04T02:00:00Z'),{weekday:5,hour:23});
});
