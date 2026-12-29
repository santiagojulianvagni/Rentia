import test from 'node:test';
import assert from 'node:assert/strict';
import {inventoryPlan,inventoryTotals,dayFromToday,orderNow,DEFAULT_PLAN,OVERSTOCK_DAYS} from '../lib/inventory-plan.ts';

// Inventario: estados con Sobrestock, plata en stock y parada, y cuánto pedir y cuándo.
const plan=(stock,unitsSold,unitCost,settings)=>inventoryPlan({stock,unitsSold,unitCost},settings);

test('17 years of stock is overstock, not healthy; no sales in 30 days is money sitting still',()=>{
  const mask=plan(212,1,4000);
  assert.equal(mask.status,'sobrestock');
  assert.ok(Math.abs(mask.days-6360)<1e-6,'212 units at 1 every 30 days');
  assert.equal(mask.extraUnits,206,'212 − 6 units for 180 days');
  assert.equal(mask.extraValue,206*4000);
  assert.equal(mask.value,848000);
  const brush=plan(68,0,40000);
  assert.equal(brush.status,'sin_movimiento');assert.equal(brush.value,2720000);assert.equal(brush.days,null);assert.equal(brush.orderQty,0);
  assert.equal(plan(null,5,1000).status,'no_controla');
  assert.equal(plan(0,6,1000).status,'sin_stock');
  assert.equal(plan(0,0,1000).status,'sin_stock');
  assert.equal(plan(-3,0,1000).value,0,'negative stock never subtracts money');
});

test('when to order: at the reorder point (lead time + cushion), and how much (pace × days to cover)',()=>{
  // 72 vendidas en 30 días = 2,4 por día. Tarda 30 días + 7 de colchón → punto de pedido 88,8 u.
  const deo=plan(377,72,7000);
  assert.ok(Math.abs(deo.rate-2.4)<1e-9);
  assert.ok(Math.abs(deo.reorderPoint-88.8)<1e-9);
  assert.ok(Math.abs(deo.daysToOrder-(377-88.8)/2.4)<1e-9,'about 120 days from today');
  assert.equal(deo.status,'saludable');
  assert.equal(deo.orderQty,144,'2,4 × 60 days');
  assert.equal(deo.orderValue,144*7000);
  const soon=plan(100,72,7000);
  assert.equal(soon.status,'pronto','(100 − 88,8) / 2,4 ≈ 4,7 days');
  assert.equal(soon.orderQty,144);
  // Ya pasó el punto de pedido: suma lo que falta para llegar.
  const late=plan(50,72,7000);
  assert.equal(late.status,'pedir');
  assert.equal(late.orderQty,Math.ceil(2.4*(30+7+60)-50),'233 units');
  assert.equal(plan(50,72,7000,{leadDays:5,safetyDays:0,coverDays:30}).status,'saludable','with a 5-day lead time there are almost 16 days left before ordering');
  assert.equal(plan(2000,72,7000).status,'sobrestock',`more than ${OVERSTOCK_DAYS} days`);
});

test('totals: stock value at cost, money sitting still, extra stock and the next order',()=>{
  const rows=[
    {name:'Deo',stock:377,units:72,cost:7000},
    {name:'Mask',stock:212,units:1,cost:4000},
    {name:'Brush',stock:68,units:0,cost:40000},
    {name:'Pack',stock:99,units:0,cost:10000},
    {name:'No cost',stock:10,units:0,cost:0},
    {name:'Untracked',stock:null,units:3,cost:2500},
    {name:'Low',stock:40,units:72,cost:7000},
  ].map(row=>({...row,plan:inventoryPlan({stock:row.stock,unitsSold:row.units,unitCost:row.cost},DEFAULT_PLAN)}));
  const totals=inventoryTotals(rows);
  assert.equal(totals.value,377*7000+212*4000+68*40000+99*10000+40*7000);
  assert.equal(totals.deadValue,68*40000+99*10000);
  assert.deepEqual(totals.dead.map(row=>row.name),['Brush','Pack','No cost'],'largest money first');
  assert.equal(totals.extraValue,206*4000);
  assert.equal(totals.next.name,'Low','the one that needs ordering first');
  assert.equal(totals.missingCost,1);
  assert.equal(totals.untracked,1);
  assert.equal(totals.units,377+212+68+99+10+40);
});

test('dates are counted in Argentine days',()=>{
  const now=Date.parse('2026-12-21T01:30:00Z');// 20 de diciembre, 22:30 en Argentina
  assert.equal(dayFromToday(0,now),'2026-12-20');
  assert.equal(dayFromToday(12.9,now),'2027-01-01');
});

test('when the pace comes from another period, it is divided by that period\'s days',()=>{
  // 90 unidades en 90 días = 1 por día; dividido por 30 daría 3 por día y pediría de más.
  const right=inventoryPlan({stock:45,unitsSold:90,unitCost:100},DEFAULT_PLAN,90);
  assert.equal(right.rate,1);assert.equal(right.status,'pronto');
  assert.equal(inventoryPlan({stock:45,unitsSold:90,unitCost:100}).status,'pedir');
});

test('"Pedir ya": what runs out before the next order arrives, never what is not selling',()=>{
  const rows=[
    {stock:20,units_sold:30,effective_cost:1},// 1 por día, punto de pedido 37: pedir ya
    {stock:0,units_sold:5,effective_cost:1},// sin stock y se vende: pedir ya
    {stock:0,units_sold:0,effective_cost:1},// sin stock y sin ventas: no
    {stock:500,units_sold:30,effective_cost:1},// alcanza para 500 días: no
    {stock:50,units_sold:30,effective_cost:1},// pedir pronto (13 días): no cuenta como ya
    {stock:null,units_sold:30,effective_cost:1},// no controla stock: no
  ];
  const urgent=days=>rows.filter(row=>orderNow(inventoryPlan({stock:row.stock,unitsSold:row.units_sold,unitCost:1},DEFAULT_PLAN,days))).length;
  assert.equal(urgent(30),2);
  assert.equal(orderNow(inventoryPlan({stock:0,unitsSold:5,unitCost:1})),true);
  // Con 90 días de ventas, el primero vende 1 cada 3 días y ya no es urgente.
  assert.equal(urgent(90),1);
});
