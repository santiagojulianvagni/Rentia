import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
registerHooks({resolve(specifier,context,next){try{return next(specifier,context);}catch(error){if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);throw error;}}});
const {cashflow,goalPaths,nextMonth,noBreakEvenReason,recentSlowdown,simulate,weeklySchedule}=await import('../lib/cashflow.ts');
const {cashflowView}=await import('../components/panel/use-cashflow.ts');
const near=(actual,expected,message)=>assert.ok(Math.abs(actual-expected)<1e-6,`${message||''} ${actual} ≠ ${expected}`);
const rules=[{category:'additional',calculation:'fixed_monthly',amount:31000,percentage:0,starts_at:null,ends_at:null,enabled:1,name:'Alquiler'}];
const empty={revenue:0,productCost:0,shipping:0,commissions:0,taxes:0,refundLoss:0,totalAdSpend:0,orders:0};
// Últimos 30 días: de cada $100 quedan $50 antes de publicidad.
const reference={...empty,revenue:300000,productCost:120000,shipping:30000,totalAdSpend:144000,orders:30};
const first={month:'2027-01',today:'2027-01-01',rules,recentDaily:Array(14).fill(10000),recentAdsDaily:4000};

test('the first day of the month uses what the last 30 days left per sale',()=>{
  const r=cashflow({...first,metrics:{...empty,totalAdSpend:4000},reference});
  assert.equal(r.usesReference,true);near(r.marginBeforeAds,0.5);
  // Hasta hoy: solo la publicidad de hoy y un día de fijos. Faltan 30 días que dejan 1.000 cada uno.
  near(r.profitSoFar,-4000-1000);near(r.projectedProfit,-5000+30*1000-30*1000);
  near(r.averageOrder,10000);assert.notEqual(r.breakEven,null);
  // El calendario ya no resta la publicidad sin sumar ventas.
  const [week]=weeklySchedule({today:first.today,receivables:{pagoNube:[],mercadolibre:{amount:0}},rules,dailySales:r.pace,marginBeforeAds:r.marginBeforeAds,dailyAds:r.dailyAds,closeMonth:{month:first.month,profitSoFar:r.profitSoFar,fixed:r.fixed}});
  near(week.newSales,35000);near(week.net,35000-28000-7000);
});

test('one odd sale does not decide the month, and with 10 orders the month speaks for itself',()=>{
  const odd={...empty,revenue:40000,productCost:36000,totalAdSpend:4000,orders:1};
  assert.equal(noBreakEvenReason(cashflow({...first,metrics:odd})),'publicidad');
  const r=cashflow({...first,metrics:odd,reference});
  near(r.marginBeforeAds,0.5);assert.equal(noBreakEvenReason(r),null);near(r.monthMarginBeforeAds,0.1);
  assert.equal(cashflow({...first,metrics:{...odd,orders:10},reference}).usesReference,false);
  // Sin ventas y sin referencia sigue diciendo que no hay ventas.
  assert.equal(noBreakEvenReason(cashflow({...first,metrics:empty})),'sin-ventas');
});

test('a stop in sales is noticed only when sales were expected',()=>{
  const sales=[0,1200,0,1000,650,900,1000,800,0,0,0,0,0,0].map(value=>value*100),ads=[980,430,360,290,190,120,480,370,98,0,0,0,0,0];
  const slow=recentSlowdown({sales,ads,orders:7});
  assert.deepEqual(slow,{salesPerDay:0,adsPerDay:0,noSalesDays:6,noAdsDays:5});
  assert.equal(recentSlowdown({sales,ads,orders:5}),null,'con 5 órdenes en 14 días, 5 días sin vender es normal');
  assert.equal(recentSlowdown({sales,ads,orders:7,todayRevenue:120000}),null,'hoy volvió a vender');
  assert.equal(recentSlowdown({sales:Array(14).fill(100),ads:[],orders:40}),null);
  assert.equal(recentSlowdown({sales:Array(14).fill(0),ads:[],orders:0}),null);
});

test('next month: same pace, its own fixed costs, and it feeds the goal and the simulator',()=>{
  const metrics={...empty,revenue:200000,productCost:80000,shipping:20000,totalAdSpend:60000,orders:20};
  const r=cashflow({month:'2026-12',today:'2026-12-28',metrics,rules:[...rules,{...rules[0],amount:3100,name:'Nuevo',starts_at:'2027-01-01'}],recentDaily:Array(14).fill(10000),recentAdsDaily:4000});
  const next=nextMonth(r,[...rules,{...rules[0],amount:3100,name:'Nuevo',starts_at:'2027-01-01'}]);
  assert.equal(next.month,'2027-01');assert.equal(next.totalDays,31);near(next.fixed,34100);
  near(next.projectedProfit,31*1000-34100);near(next.breakEven,341000);
  assert.equal(next.ordersNeeded,35);assert.equal(next.ordersAtPace,31);
  const plan=goalPaths(next,10000);
  near(plan.needed,44100);near(plan.sell.perDay,44100/0.1/31);
});

const day=(end,index)=>new Date(Date.parse(`${end}T00:00:00Z`)-(14-index)*864e5).toISOString().slice(0,10);
const board=(metrics,timeline=[])=>({metrics:{adSpend:metrics.totalAdSpend,...metrics},timeline,quality:{completeOrders:1,totalOrders:1}});

test('the view: a failed 14 days request is not "zero sales", and the frozen and next month views agree',()=>{
  const metrics={...empty,revenue:280000,productCost:112000,shipping:28000,totalAdSpend:84000,orders:28};
  const base={today:'2026-12-28',month:'2026-12',current:board(metrics),receivables:null};
  const failed=cashflowView({...base,recent:null},rules);
  near(failed.result.pace,10000,'usa el promedio del mes');assert.equal(failed.slow,null);
  const timeline=Array.from({length:14},(_,index)=>({date:day('2026-12-28',index),storeRevenue:index<8?17500:0,adSpend:index<9?5000:0}));
  const view=cashflowView({...base,recent:board({...empty,revenue:140000,totalAdSpend:45000,orders:14},timeline)},rules);
  assert.equal(view.slow.noSalesDays,6);
  near(view.slow.close,view.result.profitSoFar-view.result.fixedLeft,'frenada: solo quedan los fijos');
  near(view.slow.next.projectedProfit,-31000);
  near(simulate(view.nextSimulation,0,0).current.profit,view.next.projectedProfit,'simulador del mes que viene = su proyección');
});

test('the view on day 1: chart, simulator and projection use the same reference',()=>{
  const recent=board({...empty,revenue:140000,totalAdSpend:56000,orders:14},Array.from({length:14},(_,index)=>({date:day('2027-01-01',index),storeRevenue:10000,adSpend:4000})));
  const view=cashflowView({today:'2027-01-01',month:'2027-01',current:board({...empty,totalAdSpend:4000}),recent,receivables:null,reference:board(reference)},rules);
  near(simulate(view.simulation,0,0).current.profit,view.result.projectedProfit);
  near(view.profitPath.actual[0],view.result.profitSoFar);near(view.profitPath.projected.at(-1),view.result.projectedProfit);
  near(view.goodsRate,0.4);
});

test('the calendar puts Pago Nube money on the day it arrives, without moving the profit',()=>{
  const input={today:'2026-12-31',weeks:4,receivables:{pagoNube:[],mercadolibre:{amount:0}},rules:[],dailySales:1000,marginBeforeAds:0.5,dailyAds:0,closeMonth:{month:'2027-01',profitSoFar:0,fixed:0}};
  const cash=share=>weeklySchedule({...input,salesDelay:{days:14,share}}).map(week=>week.salesCash);
  assert.deepEqual(cash(1),[0,0,3500,3500]);
  assert.deepEqual(cash(0.5),[1750,1750,3500,3500]);
  const weeks=weeklySchedule({...input,salesDelay:{days:14,share:1}});
  assert.deepEqual(weeks.map(week=>week.monthProfit),[3500,7000,10500,14000]);
  assert.deepEqual(weeks.map(week=>week.net),[0,0,3500,3500]);
  assert.deepEqual(weeklySchedule(input).map(week=>week.salesCash),[3500,3500,3500,3500]);
  // 3 días: de la primera semana entran las ventas de 4 días.
  near(weeklySchedule({...input,salesDelay:{days:3,share:1}})[0].salesCash,2000);
  // La mercadería ya pagada de un pedido se mueve junto con la venta.
  const order=[{name:'Pedido',amount:100000,date:'2027-01-01',units:100,dailyUnits:null}];
  assert.deepEqual(weeklySchedule({...input,goodsRate:0.4,plannedPayments:order,salesDelay:{days:14,share:1}}).map(week=>week.stockCovered),[0,0,2800,2800]);
});
