import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';

// Cashflow con una sola cuenta: la proyección, el calendario, el simulador y el objetivo del mes
// usan la misma publicidad (la de los últimos 14 días) y dan el mismo cierre.
registerHooks({resolve(specifier,context,next){
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
}});
const {cashflow,weeklySchedule,simulate,goalPaths,goalChips,ordersPerDayText,dailyProfitPath,noBreakEvenReason,THIN_MARGIN}=await import('../lib/cashflow.ts');
const {cashflowView}=await import('../components/panel/use-cashflow.ts');

const rule=(name,amount,extra={})=>({category:'additional',calculation:'fixed_monthly',amount,percentage:0,starts_at:null,ends_at:null,enabled:1,name,...extra});
const near=(actual,expected,message)=>assert.ok(Math.abs(actual-expected)<1e-6,`${message||''} ${actual} ≠ ${expected}`);
// Al 20 de diciembre (día 20 de 31): vendiste 200.000; antes de publicidad te quedan 100.000 (50%),
// la publicidad del mes fue 60.000 y los gastos fijos son 31.000 (1.000 por día).
const metrics={revenue:200000,productCost:80000,shipping:20000,commissions:0,taxes:0,refundLoss:0,totalAdSpend:60000,orders:20};
const base={month:'2026-12',today:'2026-12-20',metrics,rules:[rule('Alquiler',31000)],recentDaily:Array(14).fill(10000)};

test('one ad model: the close adds what is left of each new day after the last 14 days of ads',()=>{
  const r=cashflow({...base,recentAdsDaily:4800});
  near(r.marginSoFar,0.2);near(r.marginBeforeAds,0.5);
  assert.equal(r.daysLeft,11);assert.equal(r.dailyAds,4800);
  near(r.leftPerDay,10000*0.5-4800,'200 por día');
  near(r.profitSoFar,40000-20000);
  near(r.fixedLeft,11000);
  // 20.000 ganados + 11 días × 200 − 11.000 de fijos que faltan.
  near(r.projectedProfit,20000+2200-11000);
  near(r.projectedRevenue,310000);
  // Margen del mes completo: (40.000 + 2.200) / 310.000; con él, punto de equilibrio y cierre cuadran.
  near(r.margin,42200/310000);
  near(r.projectedRevenue*r.margin-r.fixed,r.projectedProfit,'cierre = facturación × margen − fijos');
  near(r.dailyNet,200-1000);
  near(r.profitIfAdsUp1,11200-0.01*110000);
  assert.equal(r.thin,false);
  // Con el modelo viejo (margen del mes para todo) daba 310.000 × 20% − 31.000 = 31.000.
  assert.notEqual(Math.round(r.projectedProfit),31000);
});

test('without the last 14 days of ads, ads follow the month share of sales (same as before)',()=>{
  const r=cashflow(base);
  near(r.dailyAds,10000*0.3);
  near(r.margin,0.2);
  near(r.projectedProfit,310000*0.2-31000);
});

test('the weekly calendar ends the month on the same number as the projection',()=>{
  const r=cashflow({...base,recentAdsDaily:4800});
  const weeks=weeklySchedule({today:'2026-12-20',weeks:4,receivables:{pagoNube:[{date:'2026-12-20',amount:700},{date:'2026-12-23',amount:300}],mercadolibre:{amount:0}},
    rules:[{...rule('Alquiler',31000)},{...rule('Contador',5000),due_day:20}],dailySales:r.pace,marginBeforeAds:r.marginBeforeAds,dailyAds:r.dailyAds,
    closeMonth:{month:'2026-12',profitSoFar:r.profitSoFar,fixed:r.fixed}});
  // Arranca mañana y la segunda semana se corta el 31.
  assert.deepEqual(weeks.map(week=>[week.start,week.end,week.days]),[['2026-12-21','2026-12-27',7],['2026-12-28','2026-12-31',4],['2027-01-01','2027-01-07',7],['2027-01-08','2027-01-14',7]]);
  near(weeks[0].newSales,10000*0.5*7);near(weeks[0].ads,4800*7);
  near(weeks[0].profitChange,1400-7000);near(weeks[0].monthProfit,20000-5600);
  near(weeks[1].monthProfit,r.projectedProfit,'el 31 da la ganancia proyectada');
  assert.equal(weeks[2].monthProfit,null);assert.equal(weeks[2].profitChange,null);
  // Lo de hoy (un cobro y un pago con día 20) va en la primera semana.
  assert.equal(weeks[0].collections,1000);
  assert.deepEqual(weeks[0].fixedItems,[{name:'Contador',date:'2026-12-20',amount:5000}]);
});

test('without closeMonth the calendar keeps starting today in 7-day blocks',()=>{
  const weeks=weeklySchedule({today:'2026-12-28',weeks:2,receivables:{pagoNube:[],mercadolibre:{amount:0}},rules:[],dailySales:100,marginBeforeAds:0.5,dailyAds:10});
  assert.deepEqual(weeks.map(week=>[week.start,week.end,week.days,week.monthProfit]),[['2026-12-28','2027-01-03',7,null],['2027-01-04','2027-01-10',7,null]]);
});

test('if each sale does not cover its own costs, the calendar subtracts it like the projection',()=>{
  const weeks=weeklySchedule({today:'2026-12-20',weeks:1,receivables:{pagoNube:[],mercadolibre:{amount:0}},rules:[],dailySales:1000,marginBeforeAds:-0.1,dailyAds:0});
  near(weeks[0].newSales,-700);
});

test('thin margin: under 5% of contribution the warning turns on',()=>{
  // Margen del mes 2,5% y publicidad reciente que se lleva casi todo lo que dejan las ventas.
  const thin=cashflow({...base,metrics:{...metrics,totalAdSpend:95000},rules:[rule('Alquiler',3100)],recentAdsDaily:4900});
  assert.ok(thin.margin>0&&thin.margin<THIN_MARGIN);assert.equal(thin.thin,true);
  near(thin.projectedProfit,3000+1100-1100);
  // Un punto más de publicidad sobre las ventas que faltan (110.000) le saca 1.100.
  near(thin.profitIfAdsUp1,3000-1100);
  // Con margen finito igual cubre los fijos: el aviso sale aunque el cartel diga que ya cubriste.
  assert.equal(thin.status,'cubierto');
  const healthy=cashflow({...base,recentAdsDaily:3000});
  assert.equal(healthy.thin,false);
});

test('recent ads above the margin leave no break-even and blame advertising',()=>{
  const r=cashflow({...base,metrics:{...metrics,totalAdSpend:99000},recentAdsDaily:9000});
  assert.ok(r.margin<=0);assert.equal(r.breakEven,null);
  assert.equal(noBreakEvenReason(r),'publicidad');
});

// Lo vendido ya dejó su contribución real; lo que falta sale de lo que deja cada venta nueva.
// Antes se usaba el margen mezclado del mes para todo y el cartel contradecía la proyección.
const june=(metrics,fixed,recentAdsDaily)=>cashflow({month:'2026-06',today:'2026-06-15',metrics,rules:[rule('Alquiler',fixed)],recentDaily:Array(14).fill(100000),recentAdsDaily});
test('covered means what you already earned pays the fixed costs, not the blended margin',()=>{
  // Vendiste 1.000.000, te quedan 100.000 después de productos y publicidad; fijos 150.000; publicidad pausada.
  const r=june({revenue:1000000,productCost:700000,shipping:0,commissions:0,taxes:0,refundLoss:0,totalAdSpend:200000,orders:100},150000,0);
  assert.notEqual(r.status,'cubierto');assert.equal(r.status,'en-camino');
  near(r.newMargin,0.3);near(r.remaining,50000/0.3);near(r.breakEven,1000000+50000/0.3);
  // Cada día nuevo deja 30.000: los 50.000 que faltan se cubren en 2 días.
  assert.equal(r.breakEvenDay,'2026-06-17');
  near(r.projectedProfit,100000+30000*15-150000);
});

test('what is missing uses the margin of new sales when it differs from the month so far',()=>{
  // Lo vendido dejó 300.000 (30 %); las ventas nuevas dejan 15 % con la publicidad reciente.
  const r=june({revenue:1000000,productCost:500000,shipping:0,commissions:0,taxes:0,refundLoss:0,totalAdSpend:200000,orders:100},450000,35000);
  near(r.newMargin,0.15);near(r.leftPerDay,15000);
  near(r.remaining,1000000);assert.equal(r.ordersNeeded,100);
  assert.equal(r.breakEvenDay,'2026-06-25');assert.equal(r.status,'en-camino');
  // En camino ⇔ la ganancia proyectada no es negativa ⇔ facturación proyectada ≥ equilibrio.
  near(r.projectedProfit,300000+15000*15-450000);assert.ok(r.projectedRevenue>=r.breakEven);
  // Si los fijos son más de lo que va a dejar el mes: en riesgo, y lo que falta vender cuadra con la proyección.
  const risk=june({revenue:1000000,productCost:500000,shipping:0,commissions:0,taxes:0,refundLoss:0,totalAdSpend:200000,orders:100},600000,35000);
  assert.equal(risk.status,'en-riesgo');assert.equal(risk.breakEvenDay,null);
  near(risk.shortfall,-risk.projectedProfit/0.15);
  // Ya cubierto: no falta nada y el equilibrio quedó por debajo de lo vendido.
  const done=june({revenue:1000000,productCost:500000,shipping:0,commissions:0,taxes:0,refundLoss:0,totalAdSpend:200000,orders:100},250000,35000);
  assert.equal(done.status,'cubierto');assert.equal(done.remaining,0);assert.equal(done.shortfall,0);assert.ok(done.breakEven<=1000000);
});

test('without sales in the last 14 days the reason says so instead of "no data"',()=>{
  const r=cashflow({month:'2026-06',today:'2026-06-15',metrics:{revenue:1000000,productCost:700000,shipping:0,commissions:0,taxes:0,refundLoss:0,totalAdSpend:200000,orders:100},rules:[rule('Alquiler',150000)],recentDaily:Array(14).fill(0),recentAdsDaily:0});
  assert.equal(r.breakEven,null);assert.equal(noBreakEvenReason(r),'sin-ritmo');
});

test('orders needed are a month total, and per day is separate',()=>{
  // Gastos fijos 41.000: lo vendido ya dejó 40.000, falta 1.000 y cada venta nueva deja 2 % (200 de 10.000).
  const r=cashflow({...base,rules:[rule('Alquiler',41000)],recentAdsDaily:4800});
  const remaining=1000/0.02;
  near(r.newMargin,0.02);near(r.remaining,remaining);near(r.breakEven,200000+remaining);
  assert.equal(r.ordersNeeded,Math.ceil(remaining/10000));
  near(r.ordersPerDayNeeded,remaining/11/10000);
  assert.equal(r.breakEvenDay,'2026-12-25');assert.equal(r.status,'en-camino');
  near(r.ordersPerDayNow,1);
  assert.equal(ordersPerDayText(0.4),'Menos de 1 orden por día');
  assert.equal(ordersPerDayText(0.89),'Casi 1 orden por día');
  assert.equal(ordersPerDayText(1.02),'1 orden por día');
  assert.equal(ordersPerDayText(2.46),'Unas 2,5 órdenes por día');
  assert.equal(ordersPerDayText(12.4),'Unas 12 órdenes por día');
});

test('goal: two paths, sell more or keep more of each sale',()=>{
  const r=cashflow({...base,recentAdsDaily:4800});
  assert.equal(goalPaths(r,0),null);
  const reached=goalPaths(r,10000);
  assert.equal(reached.reached,true);assert.equal(reached.progress,1);
  const plan=goalPaths(r,20000);
  assert.equal(plan.reached,false);
  near(plan.progress,11200/20000);
  // Lo que tienen que dejar los 11 días: 20.000 − 20.000 + 11.000.
  near(plan.needed,11000);
  near(plan.marginNow,200/10000);
  // Vender más: 11.000 / 2% = 550.000 en 11 días.
  near(plan.sell.total,550000);near(plan.sell.perDay,50000);near(plan.sell.timesToday,5);
  near(plan.sell.ordersPerDay,5);assert.equal(plan.sell.ordersTotal,55);
  // Que te quede más: hacen falta 11.000 y hoy dejan 2.200 → 800 menos de publicidad por día.
  near(plan.keep.marginNeeded,11000/110000);
  near(plan.keep.cutPerDay,800);near(plan.keep.adsPerDay,4000);near(plan.keep.cutShare,800/4800);
  assert.equal(plan.keep.adsEnough,true);
  // Con ese recorte el mes cierra justo en el objetivo.
  const cut=cashflow({...base,recentAdsDaily:4000});
  near(cut.projectedProfit,20000);
});

test('goal: when sales leave nothing after ads, selling more is not a path',()=>{
  const r=cashflow({...base,recentAdsDaily:5500});
  const plan=goalPaths(r,100000);
  assert.equal(plan.sell,null);
  assert.ok(plan.keep.cutPerDay>5500);assert.equal(plan.keep.adsEnough,false);assert.equal(plan.keep.adsPerDay,0);
});

test('goal chips are round amounts above the projection',()=>{
  assert.deepEqual(goalChips(8353,79000),[13000,17000,26000,42000]);
  assert.deepEqual(goalChips(-5000,80000),[60000,80000,120000,200000]);
});

test('daily profit path ends on profit so far and on the projected close',()=>{
  const r=cashflow({...base,recentAdsDaily:4800});
  const daily=Array.from({length:31},(_,index)=>index<20?(index%2?15000:5000):0);
  const ads=Array.from({length:31},(_,index)=>index<20?3000:0);
  const path=dailyProfitPath({daily,dailyAds:ads,elapsed:20,totalDays:31,revenue:200000,ads:60000,marginBeforeAds:r.marginBeforeAds,fixed:31000,dailyNet:r.dailyNet});
  assert.equal(path.actual.length,20);assert.equal(path.projected.length,11);
  near(path.actual[19],r.profitSoFar);
  near(path.projected[10],r.projectedProfit);
  // Día 1: 5.000 × 50% − 3.000 − 1.000 de fijos.
  near(path.actual[0],2500-3000-1000);
});

test('the panel view feeds the simulator with the same projection',()=>{
  const timeline=[{date:'2026-12-01',storeRevenue:200000,adSpend:60000}];
  const month={metrics:{...metrics,adSpend:60000},timeline,quality:{completeOrders:20,totalOrders:20}};
  const recentTimeline=Array.from({length:14},(_,index)=>({date:`2026-12-${String(6+index).padStart(2,'0')}`,storeRevenue:10000}));
  const recent={metrics:{...metrics,totalAdSpend:4800*14,adSpend:4800*14},timeline:recentTimeline,quality:{completeOrders:1,totalOrders:1}};
  const view=cashflowView({today:'2026-12-20',month:'2026-12',current:month,recent,receivables:null},[rule('Alquiler',31000)]);
  near(view.result.dailyAds,4800);
  near(view.result.projectedProfit,11200);
  near(simulate(view.simulation,0,0).current.profit,view.result.projectedProfit,'simulador = proyección');
  near(view.profitPath.projected.at(-1),view.result.projectedProfit);
});

test('goal: "selling more barely adds up" only under the thin-margin threshold',()=>{
  // 2 % después de publicidad (menos de 5 %): margen finito.
  assert.equal(goalPaths(cashflow({...base,recentAdsDaily:4800}),20000).sell.thin,true);
  // 8,9 % después de publicidad: pide 2 veces o más lo que vendés, pero el margen no es finito.
  const r=cashflow({...base,recentAdsDaily:4110});
  const plan=goalPaths(r,60000);
  near(plan.marginNow,0.089);assert.ok(plan.sell.timesToday>2);
  assert.equal(plan.sell.thin,false);assert.ok(THIN_MARGIN<0.089);
});

// Simulador con la misma cuenta que la proyección: misma ganancia, mismo punto de equilibrio y los
// cambios cuentan desde mañana (lo vendido hasta hoy queda como pasó).
function panelView({today='2026-12-20',fixed=31000,attributed=0}={}) {
  const timeline=[{date:'2026-12-01',storeRevenue:200000,adSpend:60000}];
  const month={metrics:{...metrics,adSpend:60000,adSpendComparable:attributed>0,metaReportedRevenue:attributed},timeline,quality:{completeOrders:20,totalOrders:20}};
  const end=Date.parse(`${today}T00:00:00Z`);
  const recentTimeline=Array.from({length:14},(_,index)=>({date:new Date(end-(14-index)*864e5).toISOString().slice(0,10),storeRevenue:10000}));
  const recent={metrics:{...metrics,totalAdSpend:4800*14,adSpend:4800*14},timeline:recentTimeline,quality:{completeOrders:1,totalOrders:1}};
  return cashflowView({today,month:'2026-12',current:month,recent,receivables:null},[rule('Alquiler',fixed)]);
}

test('simulator break-even and profit match the headline, covered or not, even on the last day',()=>{
  for(const [label,options] of [['cubierto',{fixed:31000}],['sin cubrir',{fixed:62000}],['último día',{fixed:62000,today:'2026-12-31'}]]){
    const view=panelView(options),r=view.result,sim=simulate(view.simulation,0,0);
    assert.ok(r.breakEven!==null,label);
    near(sim.current.breakEven,r.breakEven,`${label}: equilibrio`);
    near(sim.current.profit,r.projectedProfit,`${label}: ganancia`);
    near(sim.current.revenue,r.projectedRevenue,`${label}: facturación`);
  }
  // Sin cubrir: 200.000 vendidos + lo que falta (62.000 − 40.000) / 2 % que deja cada peso nuevo.
  near(simulate(panelView({fixed:62000}).simulation,0,0).current.breakEven,200000+22000/0.02);
  // Cubierto: la facturación con la que se llegó, con el margen de lo que va del mes (20 %).
  near(simulate(panelView({fixed:31000}).simulation,0,0).current.breakEven,31000/0.2);
});

test('simulator changes count from tomorrow on: past sales stay as they were',()=>{
  // ROAS 2 (120.000 atribuidos / 60.000 de publicidad del mes).
  const view=panelView({fixed:62000,attributed:120000});
  near(view.simulation.roas,2);
  // +50 % de publicidad: 2.400 más por día traen 4.800 de ventas por día, que dejan 50 % antes de publicidad.
  const ads=simulate(view.simulation,0.5,0);
  near(ads.deltaRevenue,4800*11);
  near(ads.deltaProfit,(4800*0.5-2400)*11);
  // +10 % de precios: solo sobre los 110.000 de los 11 días que faltan; productos y envíos no cambian.
  const price=simulate(view.simulation,0,0.1);
  near(price.deltaRevenue,11000);near(price.deltaProfit,11000);
  // El punto de equilibrio del escenario sigue la misma cuenta: lo vendido + lo que falta / margen nuevo.
  // Un día nuevo a +10 %: 11.000 − 5.000 de productos y envíos − 4.800 de publicidad = 1.200 (10,9 %).
  near(price.scenario.breakEven,200000+22000/(1200/11000));
  // Último día: no quedan días para cambiar, el cierre no se mueve.
  assert.equal(simulate(panelView({fixed:62000,today:'2026-12-31',attributed:120000}).simulation,0.5,0.1).deltaProfit,0);
});

test('no sales in the last 14 days: the sales extra ads bring still carry the month costs',()=>{
  // Ventas a principio de mes (200.000: 50 % de productos y envíos), pero los últimos 14 días en cero,
  // con 20.000 de publicidad por día y ROAS 3 (600.000 atribuidos / 200.000 del mes).
  const timeline=[{date:'2026-12-01',storeRevenue:200000,adSpend:60000}];
  const month={metrics:{...metrics,commissions:20000,totalAdSpend:200000,adSpend:200000,adSpendComparable:true,metaReportedRevenue:600000},timeline,quality:{completeOrders:20,totalOrders:20}};
  const recent={metrics:{...metrics,revenue:0,productCost:0,shipping:0,commissions:0,totalAdSpend:20000*14,adSpend:20000*14},timeline:[],quality:{completeOrders:0,totalOrders:0}};
  const view=cashflowView({today:'2026-12-20',month:'2026-12',current:month,recent,receivables:null},[rule('Alquiler',31000)]);
  assert.equal(view.result.pace,0);near(view.simulation.roas,3);
  near(view.simulation.goodsRatio,0.5);near(view.simulation.feeRatio,0.1);
  // +100 %: 20.000 más por día traen 60.000 de ventas, que pagan 30.000 de productos y envíos y 6.000 de
  // comisiones. Cada día deja 60.000 − 36.000 − 40.000 = −16.000 contra −20.000 de hoy: +4.000 por día.
  const sim=simulate(view.simulation,1,0);
  near(sim.deltaRevenue,60000*11);
  near(sim.deltaProfit,4000*11,'no son ventas gratis');
  near(sim.current.profit,view.result.projectedProfit,'sin cambios = proyección');
  // Con ventas en el ritmo, los ratios no cambian nada (dan lo mismo que la base).
  const withPace=panelView({fixed:62000,attributed:120000}).simulation;
  const {goodsRatio,feeRatio,...plain}=withPace;
  assert.ok(goodsRatio>0);
  near(simulate(withPace,0.5,0.1).deltaProfit,simulate(plain,0.5,0.1).deltaProfit);
});

test('a noted stock order is the restock: its merchandise is not taken out twice from the calendar',()=>{
  // 100.000 por día con 40 % de costo de productos: el margen de ventas nuevas ya descuenta 40.000 por día de reposición.
  const input={today:'2026-12-20',receivables:{pagoNube:[],mercadolibre:{amount:0}},rules:[],dailySales:100000,marginBeforeAds:0.5,goodsRate:0.4,dailyAds:0,openingBalance:0,closeMonth:{month:'2026-12',profitSoFar:0,fixed:0}};
  const without=weeklySchedule(input);
  // 300 u. × 4.000 pedidas hoy, de un producto que vende 2 por día: cubre 8.000 por día de reposición durante 150 días.
  const order={name:'Pedido',amount:1200000,date:'2026-12-20',units:300,dailyUnits:2};
  const weeks=weeklySchedule({...input,plannedPayments:[order]});
  assert.deepEqual(weeks.map(week=>week.days),[7,4,7,7,7]);
  assert.deepEqual(weeks.map(week=>week.stockCovered),[56000,32000,56000,56000,56000]);
  near(weeks[0].net,without[0].net-1200000+56000);
  near(weeks[1].net,without[1].net+32000);
  near(weeks.at(-1).balance,without.at(-1).balance-1200000+256000);
  // Comprar stock no es un gasto del mes y la reposición sigue contando en la ganancia: no cambia.
  assert.deepEqual(weeks.map(week=>week.monthProfit),without.map(week=>week.monthProfit));
  // Sin el ritmo del producto: hasta el costo de productos de todas las ventas (40.000 por día) y hasta el valor del pedido.
  const blind=weeklySchedule({...input,plannedPayments:[{...order,dailyUnits:null}]});
  assert.deepEqual(blind.map(week=>week.stockCovered),[280000,160000,280000,280000,200000]);
  near(blind.reduce((sum,week)=>sum+week.stockCovered,0),1200000);
  // Dos pedidos no pueden devolver más que el costo de productos del día; uno a futuro empieza en su fecha.
  const two=weeklySchedule({...input,plannedPayments:[{...order,dailyUnits:9},{...order,name:'Otro',dailyUnits:9},{...order,name:'Futuro',date:'2026-12-25',dailyUnits:2}]});
  assert.equal(two[0].stockCovered,40000*7);
  // Pagos sin unidades (no son stock), sin costo de productos conocido o sin margen: nada vuelve.
  assert.equal(weeklySchedule({...input,plannedPayments:[{name:'Contador',amount:50000,date:'2026-12-22'}]})[0].stockCovered,0);
  assert.equal(weeklySchedule({...input,goodsRate:null,plannedPayments:[order]})[0].stockCovered,0);
  assert.equal(weeklySchedule({...input,marginBeforeAds:null,plannedPayments:[order]})[0].stockCovered,0);
});
