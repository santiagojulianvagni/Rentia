import test from 'node:test';
import assert from 'node:assert/strict';
import {buildPanelDemo,demoIncomeMonth,lastClosedMonth} from '../lib/panel-demo-data.ts';
import {campaignMargins,campaignProfits} from '../lib/campaign-profit.ts';
import {registerHooks} from 'node:module';

// Los módulos de lib importan sin extensión ('./rounding'): se resuelven a .ts.
registerHooks({resolve(specifier,context,next){
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
}});
const {incomeStatement}=await import('../lib/income-statement.ts');

const NOW=new Date('2026-12-15T17:30:00Z');
const sum=(rows,pick)=>rows.reduce((total,row)=>total+pick(row),0);

test('the landing demo dashboard adds up: revenue minus every cost is the profit shown',()=>{
  const demo=buildPanelDemo(NOW);
  const m=demo.dashboard.metrics;
  assert.equal(m.profitBeforeAds,m.revenue-m.productCost-m.shipping-m.commissions-m.taxes-m.additional-m.refundLoss);
  assert.equal(m.totalAdSpend,m.adSpend+m.googleAdSpend+m.tiktokAdSpend+m.meliAdSpend);
  assert.equal(m.profit,m.profitBeforeAds-m.totalAdSpend-m.fixedCosts);
  assert.ok(Math.abs(m.margin-m.profit/m.revenue*100)<1e-9);
  assert.ok(Math.abs(m.reportedRoas-m.metaReportedRevenue/m.adSpend)<1e-9);
  assert.ok(Math.abs(m.blendedRoas-m.revenue/m.totalAdSpend)<1e-9);
  // Día por día, por canal y por producto suman lo mismo que el total.
  const timeline=demo.dashboard.timeline;
  assert.equal(timeline.length,30);
  assert.equal(sum(timeline,point=>point.storeRevenue),m.revenue);
  assert.equal(sum(timeline,point=>point.orders),m.orders);
  assert.ok(Math.abs(sum(timeline,point=>point.profit)-m.profit)<1);
  // Cada día: ganancia real + publicidad descontada + gastos fijos = ganancia de los canales antes de publicidad.
  for(const point of timeline){
    const channels=Object.values(demo.dashboard.channelTimelines).flat().filter(row=>row.date===point.date);
    assert.ok(Math.abs(point.profit+point.adsDeducted+point.fixedCosts-sum(channels,row=>row.profit+row.adSpend))<1e-6,point.date);
  }
  assert.ok(Math.abs(sum(timeline,point=>point.adsDeducted)-m.totalAdSpend)<1e-6);
  assert.ok(Math.abs(sum(timeline,point=>point.fixedCosts)-m.fixedCosts)<1);
  const stores=demo.dashboard.channels.filter(row=>row.provider!=='external');
  assert.equal(sum(stores,row=>row.revenue),m.revenue);
  assert.equal(sum(stores,row=>row.orders),m.orders);
  assert.equal(sum(stores,row=>row.profitBeforeAds??row.profit),m.profitBeforeAds);
  assert.equal(sum(demo.products,row=>row.revenue),m.revenue);
  assert.equal(sum(demo.products,row=>row.profit),m.profitBeforeAds+m.refundLoss);
  for(const row of demo.products)assert.equal(row.profit,row.revenue-row.total_costs);
  // Meta Ads: el resumen es la suma de sus campañas.
  assert.equal(sum(demo.metaAds.campaigns,row=>row.spend),m.adSpend);
  assert.equal(sum(demo.metaAds.campaigns,row=>row.purchase_value),m.metaReportedRevenue);
  // Mismos datos cada vez, y un período anterior más chico (variaciones positivas).
  assert.deepEqual(buildPanelDemo(NOW).dashboard.metrics,m);
  assert.ok(demo.previousDashboard.metrics.revenue<m.revenue);
});

test('the protector sells the most units but loses money, and campaigns land in all three states',()=>{
  const demo=buildPanelDemo(NOW);
  const top=[...demo.products].sort((a,b)=>b.units_sold-a.units_sold)[0];
  assert.match(top.product_name,/Protector solar FPS 50/);
  assert.ok(top.profit<0);
  const margins=campaignMargins(demo.dashboard);
  const rows=campaignProfits({meta:demo.metaAds.campaigns,mercadolibre:demo.meliCampaigns,tiktok:demo.dashboard.tiktokAds.campaigns,google:demo.dashboard.googleAds.campaigns,metaMargin:margins.meta,meliMargin:margins.mercadolibre});
  const verdicts=new Set(rows.map(row=>row.verdict));
  for(const verdict of ['gana','limite','pierde'])assert.ok(verdicts.has(verdict),verdict);
  for(const row of rows)assert.ok(Math.abs(row.roas-row.revenue/row.spend)<1e-9);
});

test('the demo income statement for the last closed month adds up line by line',()=>{
  const month=lastClosedMonth(NOW);
  assert.equal(month,'2026-11');
  const data=demoIncomeMonth(month,NOW);
  const lines=Object.fromEntries(incomeStatement(data.metrics).map(line=>[line.key,line.amount]));
  assert.equal(lines.gross,lines.revenue+(lines.refunds||0)+lines.productCost);
  assert.equal(lines.beforeAds,lines.gross+lines.shipping+lines.commissions+lines.taxes+(lines.additional||0));
  assert.equal(lines.contribution,lines.beforeAds+lines.ads);
  assert.equal(lines.net,lines.contribution+lines.fixed);
  assert.equal(lines.fixed,-2350000);
  assert.equal(sum(data.channels,row=>row.revenue),data.metrics.revenue);
  assert.equal(demoIncomeMonth('2027-01',NOW),null);
});
