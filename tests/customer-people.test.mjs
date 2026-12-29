import test from 'node:test';
import assert from 'node:assert/strict';

const {buyingRhythm,customerPeople,customerProducts,writeGroup}=await import('../lib/customer-people.ts');
const NOW=Date.parse('2026-12-29T15:00:00Z'),ago=days=>new Date(NOW-days*86400000).toISOString();
let number=0;
const buy=(key,days,first,extra={})=>({provider:'tiendanube',orderId:String(++number),number:String(number),customerKey:key,firstOrderAt:ago(first),createdAt:ago(days),province:null,city:null,shippingMethod:null,paymentMethod:null,paymentType:null,installments:null,total:1000,storefront:'store',profit:200,...extra});
const item=(order,name,extra={})=>({provider:order.provider,orderId:order.orderId,productId:name,name,quantity:1,revenue:1000,...extra});
const people=(orders,extra={})=>customerPeople({orders,items:[],marks:new Map(),products:new Map(),rhythm:40,now:NOW,...extra});

test('the rhythm is the median between purchases, with a default when there are few',()=>{
  const list=[];for(let i=0;i<6;i++)list.push({customerKey:`c${i}`,createdAt:ago(100)},{customerKey:`c${i}`,createdAt:ago(100-[30,40,42,42,60,90][i])});
  assert.deepEqual(buyingRhythm(list),{days:42,known:true,sample:6});
  assert.deepEqual(buyingRhythm(list.slice(0,4)),{days:45,known:false,sample:2});
});

test('people are suggested when they are due, not right after buying',()=>{
  assert.deepEqual([10,33,34,80,81].map(days=>writeGroup(ago(days),40,NOW)),[null,null,'ahora','ahora','hace-mucho']);
  const result=people([buy('reciente',5,5),buy('una',50,50,{total:9000}),buy('dos',90,90),buy('dos',45,90),buy('vieja',200,200),buy(null,50,50)]);
  // Primero la que más veces compró.
  assert.deepEqual(result.write.now.map(person=>person.orders),[2,1]);
  assert.equal(result.write.oldCount,1);
  assert.equal(result.count,4);
  assert.equal(result.best[0].total,9000);
  assert.equal(result.topShare,null);
});

test('who was written to is not suggested again, and a purchase after the message shows up',()=>{
  const orders=[buy('a',60,60),buy('b',60,60),buy('b',2,60,{total:5000}),buy('c',200,200),buy('d',100,100),buy('d',20,100)];
  const mark=days=>({at:ago(days),by:'Ana',via:'whatsapp'});
  const result=people(orders,{marks:new Map([['tiendanube:a',mark(3)],['tiendanube:b',mark(10)],['tiendanube:c',mark(95)],['tiendanube:d',mark(60)]])});
  assert.deepEqual(result.write.now,[]);
  // Pasaron más de 90 días del mensaje: se puede volver a sugerir.
  assert.equal(result.write.oldCount,1);
  assert.equal(result.writtenCount,1);
  // "d" compró 40 días después del mensaje: no se cuenta como que volvió por él.
  assert.deepEqual([result.boughtCount,result.boughtTotal],[1,5000]);
});

test('the profit of a person is unknown when one of their sales misses a cost',()=>{
  const [person]=people([buy('a',60,60),buy('a',50,60,{profit:null})]).best;
  assert.deepEqual([person.total,person.profit],[2000,null]);
});

test('entry products, what returning customers take, and which one brings people back',()=>{
  const orders=[],items=[];
  // Crema: 20 entran y vuelven 8. Jabón: 40 entran y vuelve 1.
  for(let i=0;i<60;i++){const name=i<20?'Crema':'Jabón',back=i<8||i===20,first=buy(`p${i}`,200,200);orders.push(first);items.push(item(first,name));if(back){const next=buy(`p${i}`,100,200);orders.push(next);items.push(item(next,'Serum',{quantity:2}));}}
  // Uno de ayer: todavía no pudo volver, no baja el porcentaje.
  const fresh=buy('nuevo',1,1);orders.push(fresh);items.push(item(fresh,'Crema'));
  const result=customerProducts({orders,items,products:new Map(),rhythm:40,now:NOW});
  assert.deepEqual(result.entry.map(row=>[row.name,row.customers,row.eligible,row.back]),[['Jabón',40,40,1],['Crema',21,20,8]]);
  assert.deepEqual(result.repeat.map(row=>[row.name,row.orders,row.units]),[['Serum',9,18]]);
  assert.equal(result.best.name,'Crema');
  assert.equal(result.rate,9/60);
});
