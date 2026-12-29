import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';

registerHooks({resolve(specifier,context,next){
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
}});
const {customerGeo,provinceLabel,niceRound,quantile,boxesOverlap,labelBox,moneyBands,moneyTone,cityRadius,provinceShade,placeLabels}=await import('../lib/customer-geo.ts');
const {findPlace}=await import('../lib/place-lookup.ts');
const {customerInsights}=await import('../lib/customer-insights.ts');

const order=(province,city,total=1000)=>({province,city,total});

test('orders are grouped by province and by city on the map, written in different ways',()=>{
  const geo=customerGeo([
    order('Córdoba','Córdoba',3000),
    order('CORDOBA','cordoba capital',1000),
    order('Provincia de Córdoba','Cosquín',2000),
    order('Capital Federal','Palermo',500),
    order('CABA',null,700),
    order(null,'Rosario, Santa Fe',900),
    order('Buenos Aires','Pueblo Inventado',400),
    order('Montevideo','Montevideo',100),
    order(null,null,9999),
    order('','  ',9999),
  ]);
  assert.equal(geo.withPlace,8);
  // Pueblo Inventado (cuenta en Buenos Aires) y Montevideo (ni provincia) no tienen punto en el mapa.
  assert.equal(geo.unlocated,2);
  assert.deepEqual(geo.provinces.map(p=>[p.id,p.name,p.orders,p.revenue]),[
    ['cordoba','Córdoba',3,6000],['caba','CABA',2,1200],['santa-fe','Santa Fe',1,900],['buenos-aires','Buenos Aires',1,400],
  ]);
  // La participación es sobre las órdenes con provincia reconocida (7).
  assert.equal(geo.provinces[0].share,3/7);
  assert.deepEqual(geo.cities.map(c=>[c.name,c.province,c.orders,c.revenue]),[
    ['Córdoba','cordoba',2,4000],['Ciudad de Buenos Aires','caba',2,1200],['Cosquín','cordoba',1,2000],['Rosario','santa-fe',1,900],
  ]);
  assert.equal(geo.cities[1].provinceName,'CABA');
  assert.ok(Number.isFinite(geo.cities[0].lat)&&Number.isFinite(geo.cities[0].lon));
});

test('a city that only exists in another province is not placed in the wrong one',()=>{
  const geo=customerGeo([order('Buenos Aires','Rosario',100)]);
  assert.equal(geo.cities.length,0);
  assert.equal(geo.unlocated,1);
  assert.equal(geo.provinces[0].id,'buenos-aires');
});

test('towns outside the short list are placed too, and each province says what a sale leaves',()=>{
  const geo=customerGeo([{...order('Santa Fe','Roldan'),profit:300},{...order('Santa Fe','Rosario'),profit:-100},order('Santa Fe','Rosario'),order('Buenos Aires','Pueblo Inventado')],findPlace);
  assert.deepEqual(geo.cities.map(city=>city.name),['Rosario','Roldán']);
  assert.equal(geo.unlocated,1);
  assert.equal(geo.provinces[0].profitPerOrder,100);
  assert.equal(geo.provinces[1].profitPerOrder,null);
  assert.equal(findPlace('Rio Terccero','cordoba')?.name||findPlace('Rio Terccero','cordoba')?.label,'Río Tercero');
  assert.equal(findPlace('Rosario','buenos-aires'),null);
});

test('empty input gives an empty map',()=>{
  assert.deepEqual(customerGeo([]),{provinces:[],cities:[],withPlace:0,unlocated:0});
  assert.equal(provinceLabel('tierra-del-fuego'),'Tierra del Fuego');
});

test('the customer profile carries every province and city for the map, not only the top 10',()=>{
  const base={provider:'tiendanube',customerKey:null,firstOrderAt:null,shippingMethod:null,paymentMethod:null,paymentType:null,installments:null,createdAt:'2026-10-05T15:00:00.000Z',total:1000,storefront:'store'};
  const names=['Córdoba','Mendoza','Salta','Jujuy','Tucumán','Chaco','Formosa','Misiones','Corrientes','La Pampa','Neuquén','Chubut'];
  const result=customerInsights(names.map(name=>({...base,province:name,city:null})),'2026-10-01T00:00:00Z');
  assert.equal(result.provinces.length,10);
  assert.equal(result.geo.provinces.length,12);
  assert.equal(result.geo.unlocated,12);
});

test('legend cuts are round numbers taken from the city that sold the most',()=>{
  assert.equal(niceRound(182_045),200_000);
  assert.equal(niceRound(91_000),100_000);
  assert.equal(niceRound(340),200);
  assert.equal(niceRound(400),500);
  assert.equal(niceRound(0),0);
  assert.deepEqual(moneyBands([364_090,123_748,54_999]),{high:200_000,low:100_000});
  // Una ciudad que vende mucho más que el resto no deja a todas las demás del mismo color.
  const skewed=moneyBands([6_500_000,2_300_000,1_500_000,900_000,600_000,400_000,300_000,200_000,150_000,90_000,80_000]);
  assert.deepEqual(skewed,{high:2_000_000,low:500_000});
  assert.equal(quantile([],.5),0);
  assert.equal(quantile([1,3],.5),2);
  assert.deepEqual(moneyBands([]),{high:0,low:0});
  const bands=moneyBands([1000]);
  assert.ok(bands.low<bands.high);
  assert.equal(moneyTone(250_000,{high:200_000,low:100_000}),'high');
  assert.equal(moneyTone(200_000,{high:200_000,low:100_000}),'high');
  assert.equal(moneyTone(150_000,{high:200_000,low:100_000}),'mid');
  assert.equal(moneyTone(99_999,{high:200_000,low:100_000}),'low');
  assert.equal(moneyTone(10,{high:0,low:0}),'low');
});

test('circles grow with orders and provinces are shaded lightly',()=>{
  assert.equal(cityRadius(10,10),17);
  assert.ok(cityRadius(1,10)<cityRadius(4,10));
  assert.equal(cityRadius(0,0),4);
  assert.equal(provinceShade(0,10),0);
  assert.ok(Math.abs(provinceShade(10,10)-.34)<1e-9);
  assert.ok(provinceShade(1,10)>0&&provinceShade(1,10)<provinceShade(5,10));
});

test('labels go right or left of the circle without stepping on each other or leaving the map',()=>{
  const sides=placeLabels([
    {key:'a',x:100,y:100,r:10,text:'Córdoba'},
    {key:'b',x:160,y:102,r:6,text:'Villa María'},
    {key:'c',x:395,y:300,r:5,text:'CABA'},
    {key:'d',x:130,y:101,r:2,text:'Pisada'},
    {key:'e',x:50,y:500,r:5,text:'Sin lugar'},
  ],{width:400,height:831,max:4});
  // A la derecha de Córdoba está el círculo de Villa María: el nombre va a la izquierda.
  assert.equal(sides.get('a'),'l');
  assert.equal(sides.get('b'),'r');
  // Pegada al borde derecho: va a la izquierda.
  assert.equal(sides.get('c'),'l');
  // Entre dos nombres y encima de dos círculos no entra.
  assert.equal(sides.has('d'),false);
  assert.equal(sides.get('e'),'r');
  assert.equal(placeLabels([{key:'x',x:1,y:1,r:1,text:'Muy largo para el borde'}],{width:20,height:20}).size,0);
  assert.deepEqual(labelBox({key:'k',x:100,y:50,r:10,text:'Abc'},'r',10,20),{x1:113,x2:143,y1:40,y2:60});
  assert.deepEqual(labelBox({key:'k',x:100,y:50,r:10,text:'Abc'},'l',10,20),{x1:57,x2:87,y1:40,y2:60});
  assert.equal(boxesOverlap({x1:0,x2:10,y1:0,y2:10},{x1:10,x2:20,y1:0,y2:10}),false);
  assert.equal(boxesOverlap({x1:0,x2:10,y1:0,y2:10},{x1:9,x2:20,y1:9,y2:10}),true);
  // Solo hasta max nombres, aunque haya lugar para más.
  const many=Array.from({length:12},(_,i)=>({key:String(i),x:20,y:20+i*40,r:3,text:'Ciudad'}));
  assert.equal(placeLabels(many,{width:400,height:831,max:8}).size,8);
});

test('cities come biggest first: the map draws them in that order so small ones next to CABA stay on top and can be touched',()=>{
  const many=(count,province,city)=>[...Array(count)].map(()=>({province,city,total:1000}));
  const geo=customerGeo([...many(5,'Buenos Aires','San Isidro'),...many(40,'Capital Federal','Palermo'),...many(8,'Buenos Aires','Lanús'),...many(10,'Buenos Aires','Quilmes')]);
  assert.deepEqual(geo.cities.map(city=>city.orders),[40,10,8,5]);
  const max=geo.cities[0].orders;
  const radii=geo.cities.map(city=>cityRadius(city.orders,max));
  assert.ok(radii.every((r,index)=>index===0||r<=radii[index-1]),'each circle drawn later is not bigger than the ones before');
});
