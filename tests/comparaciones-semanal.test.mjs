import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {registerHooks} from 'node:module';

registerHooks({resolve(specifier,context,next){
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
}});

// Segunda tanda de comparaciones, resumen semanal y gráficos: fechas del período anterior, semana sin
// ventas, pérdidas contra períodos sin base, el día de hoy "en curso", el eje con pérdidas chicas,
// el mail de los lunes en formato argentino y la estimación de campañas estable.
const {previousPeriodName,noBaseExplanation,profitChange,shareGrowth,comparisonBase}=await import('../lib/period-compare.ts');
const {weekCards}=await import('../lib/week-compare.ts');
const {ongoingPoint,argentinaToday}=await import('../lib/chart-series.ts');
const {signedScale,niceScale}=await import('../lib/chart-scale.ts');
const {weeklySummaryEmail}=await import('../lib/email/templates.ts');
const {buildPanelDemo}=await import('../lib/panel-demo-data.ts');
const {campaignMargins,campaignProfits}=await import('../lib/campaign-profit.ts');

const money=value=>`${value<0?'-':''}$ ${Math.round(Math.abs(value)).toLocaleString('es-AR')}`;
const plain=text=>text.replace(/\s/g,' ');

test('el globo del Dashboard nombra las fechas del período anterior',()=>{
  assert.equal(previousPeriodName({start:'2026-10-22',end:'2026-11-20'},'El período anterior',2026),'El período anterior (22 oct al 20 nov)');
  assert.equal(previousPeriodName({start:'2025-12-20',end:'2026-01-18'},'El período anterior',2026),'El período anterior (20 dic 2025 al 18 ene 2026)');
  assert.equal(previousPeriodName({start:'2026-11-20',end:'2026-11-20'},'El período anterior',2026),'El período anterior (20 nov)');
  assert.equal(previousPeriodName(undefined),'El período anterior');
  assert.equal(previousPeriodName({start:'x',end:'2026-11-20'}),'El período anterior');
  assert.equal(noBaseExplanation({totalOrders:4,totalRevenue:371500},previousPeriodName({start:'2026-10-22',end:'2026-11-20'},'El período anterior',2026)),
    'El período anterior (22 oct al 20 nov) tuvo solo 4 ventas. Con tan pocas ventas cualquier porcentaje engaña: un pedido más o menos cambia todo. Cuando el período anterior tenga 5 ventas o más, vuelve la comparación.');
});

test('pérdida contra un período sin ventas o con menos de 5: sin base, nunca en pesos',()=>{
  assert.deepEqual(profitChange(-48332,-18000,comparisonBase({totalOrders:0,totalRevenue:0})),{kind:'sin-base'});
  assert.deepEqual(profitChange(-48332,144500,comparisonBase({totalOrders:4,totalRevenue:371500})),{kind:'sin-base'});
  assert.deepEqual(profitChange(61210,-18000,comparisonBase({totalOrders:1,totalRevenue:9000})),{kind:'sin-base'});
  // Con 5 ventas o más, el cambio de signo se dice en pesos.
  assert.deepEqual(profitChange(-48332,134255,comparisonBase({totalOrders:5,totalRevenue:500000})),{kind:'pesos',diff:-182587,current:-48332,previous:134255});
  // Compartir sigue la misma regla, y sin ventas no muestra "-100%".
  assert.equal(shareGrowth(-48332,134255,'no'),'');
  assert.equal(shareGrowth(0,792000,'si'),'');
  assert.equal(shareGrowth(0,10,'si'),'');
});

test('semana sin ventas: margen y ticket en "—", sin "-100%", una sola línea neutra',()=>{
  const now={totalRevenue:0,profit:-12400,margin:0,totalOrders:0,totalAov:0,adSpend:0};
  const before={totalRevenue:792000,profit:48968,margin:6.2,totalOrders:10,totalAov:79200,adSpend:110000};
  const cards=weekCards(now,before,'si',money);
  const by=Object.fromEntries(cards.map(card=>[card.title,card]));
  assert.equal(by['Margen real'].value,'—');assert.equal(by['Margen real'].quiet,true);
  assert.equal(by['Ticket promedio'].value,'—');assert.equal(by['Ticket promedio'].quiet,true);
  assert.equal(by['Órdenes'].quiet,true);assert.equal(by['Facturación'].quiet,true);
  assert.deepEqual(cards.filter(card=>card.note).map(card=>card.note),['No hubo ventas esta semana'],'una sola línea');
  // La pérdida y la inversión siguen comparando.
  assert.equal(by['Pérdida'].change.kind,'pesos');assert.equal(Math.round(by['Pérdida'].change.diff),-61368);
  assert.equal(by['Inversión publicitaria'].quiet,undefined);
  // Semana con ventas: todo como antes.
  const normal=weekCards({...before,totalRevenue:887000,profit:61210,margin:6.9,totalOrders:12,totalAov:73917,adSpend:120000},before,'si',money);
  assert.ok(normal.every(card=>!card.quiet));assert.equal(normal[2].value,'6,9%');
  assert.equal(Math.round(normal[0].change.value),12);
});

test('hoy en curso: el último punto se marca solo si contiene a hoy',()=>{
  const days=['2026-12-18','2026-12-19','2026-12-20'].map(date=>({date,profit:-1}));
  assert.deepEqual(ongoingPoint(days,'2026-12-20'),{index:2,unit:'día'});
  assert.equal(ongoingPoint(days,'2026-12-21'),null,'el período terminó ayer: no está en curso');
  // Informes agrupado por semana (key = lunes) y por mes.
  assert.deepEqual(ongoingPoint([{key:'2026-12-07'},{key:'2026-12-14'}],'2026-12-20'),{index:1,unit:'semana'});
  assert.equal(ongoingPoint([{key:'2026-12-07'},{key:'2026-12-14'}],'2026-12-21'),null);
  assert.deepEqual(ongoingPoint([{key:'2026-11-01'},{key:'2026-12-01'}],'2026-12-20'),{index:1,unit:'mes'});
  assert.equal(ongoingPoint([{label:'lun'}],'2026-12-20'),null,'sin fecha no se marca');
  assert.equal(ongoingPoint([],'2026-12-20'),null);
  // Hoy en hora argentina: el domingo 23:30 de Argentina ya es lunes en UTC.
  assert.equal(argentinaToday(Date.parse('2026-12-21T02:30:00Z')),'2026-12-20');
  // El gráfico pinta hoy punteado y sin rojo; el gráfico principal hace lo mismo con su línea.
  const chart=readFileSync(new URL('../components/panel/rp-chart.tsx',import.meta.url),'utf8');
  assert.match(chart,/closedNeg&&<span><i style=\{\{background:lossColor\}\}\/>\{lossLabel\}/);
  const hero=readFileSync(new URL('../app/panel/sections/hero-chart.tsx',import.meta.url),'utf8');
  assert.match(hero,/min<0&&closedLoss&&<path/);
});

test('una pérdida chica no baja el eje un tramo entero',()=>{
  // Mes con ganancias de cientos de miles y hoy -$ 4.105: antes el eje bajaba a -$ 400 mil.
  const scale=signedScale(-4105,1600000);
  assert.equal(scale.values[0],0,'sin marcas negativas');
  assert.ok(scale.bottom<0&&scale.bottom<=-4105*1.25+1e-6,'la pérdida entra con aire');
  assert.ok(-scale.bottom<scale.step*0.2,'mucho menos que un tramo');
  assert.ok((scale.top-0)/(scale.top-scale.bottom)>0.9,'más del 90 % del alto queda para las ganancias');
  // Casi nada de pérdida: un mínimo visible (4 % del alto positivo).
  assert.equal(signedScale(-1,1000).bottom,-signedScale(-1,1000).top*0.04);
  // Pérdidas grandes: igual que antes, tramos enteros.
  const big=signedScale(-62400,239253);
  assert.equal(Math.abs(big.bottom%big.step),0);assert.ok(big.values[0]<0);
  assert.deepEqual(signedScale(0,124500).values,niceScale(124500).values);
});

test('mail de los lunes: formato argentino y la misma regla de comparación que el panel',()=>{
  const week=weeklySummaryEmail({ownerName:'Ana',storeName:'Casa',from:'2026-12-07',to:'2026-12-13',
    current:{revenue:1250000,profit:80000,margin:6.4,orders:1234,aov:1013,adSpend:120000},
    previous:{revenue:1100000,profit:63800,margin:5.8,orders:1100,aov:1000,adSpend:110000}});
  const html=plain(week.html);
  assert.match(html,/6,4 % {2}· {2}antes 5,8 %/);
  assert.doesNotMatch(html,/6\.4 %|5\.8 %/);
  assert.match(html,/margen 6,4 %/);
  assert.match(html,/1\.234 {2}· {2}▲ \+12 %/);
  // Bajas con un solo signo.
  const down=plain(weeklySummaryEmail({ownerName:'Ana',storeName:'Casa',from:'2026-12-07',to:'2026-12-13',
    current:{revenue:880000,profit:20000,margin:2.3,orders:10,aov:88000,adSpend:100000},
    previous:{revenue:1000000,profit:40000,margin:4,orders:12,aov:83333,adSpend:100000}}).html);
  assert.match(down,/▼ −12 %/);assert.doesNotMatch(down,/▼ -/);
  // Pasó a pérdida: la ganancia se compara en pesos, el asunto dice "perdiste".
  const loss=weeklySummaryEmail({ownerName:'Ana',storeName:'Casa',from:'2026-12-07',to:'2026-12-13',
    current:{revenue:881267,profit:-48332,margin:-5.48,orders:11,aov:80115,adSpend:160000},
    previous:{revenue:1049127,profit:134255,margin:12.8,orders:14,aov:74938,adSpend:150000}});
  assert.equal(plain(loss.subject),'Tu semana en Rentia: perdiste $ 48.332');
  assert.match(plain(loss.html),/-\$ 48\.332 {2}· {2}▼ −\$ 182\.587/);
  assert.match(plain(loss.html),/-5,5 %/);
  // Semana anterior con 3 ventas: no compara y lo dice.
  const few=plain(weeklySummaryEmail({ownerName:'Ana',storeName:'Casa',from:'2026-12-07',to:'2026-12-13',
    current:{revenue:640500,profit:52300,margin:8.2,orders:8,aov:80062,adSpend:90000},
    previous:{revenue:118000,profit:9800,margin:8.3,orders:3,aov:39333,adSpend:20000}}).html);
  assert.match(few,/No los comparamos con la anterior porque tuvo solo 3 ventas/);
  assert.doesNotMatch(few,/▲|▼|antes 8,3/);
  // Semana sin ventas: sin margen ni ticket, sin "-100 %".
  const none=plain(weeklySummaryEmail({ownerName:'Ana',storeName:'Casa',from:'2026-12-07',to:'2026-12-13',
    current:{revenue:0,profit:-12400,margin:0,orders:0,aov:0,adSpend:0},
    previous:{revenue:792000,profit:48968,margin:6.2,orders:10,aov:79200,adSpend:110000}}).html);
  assert.match(none,/Facturación<\/td><td[^>]*>\$ 0<\/td>/);assert.match(none,/Órdenes<\/td><td[^>]*>0<\/td>/);assert.match(none,/Margen<\/td><td[^>]*>—<\/td>/);assert.match(none,/Esta semana no hubo ventas/);
});

test('la estimación de campañas no cambia entre cargas con los mismos datos',()=>{
  // Con los mismos datos la cuenta es idéntica (no depende de la hora ni del orden de las campañas).
  const at=new Date('2026-12-20T18:00:00Z');
  const run=(dashboard,reverse=false)=>{
    const margins=campaignMargins(dashboard);
    const tiktok=reverse?[...dashboard.tiktokAds.campaigns].reverse():dashboard.tiktokAds.campaigns;
    return campaignProfits({tiktok,google:dashboard.googleAds.campaigns,metaMargin:margins.meta,meliMargin:margins.mercadolibre}).map(row=>[row.key,row.profit]).sort((a,b)=>a[0].localeCompare(b[0]));
  };
  const first=run(buildPanelDemo(at).dashboard),second=run(buildPanelDemo(new Date(at)).dashboard,true);
  assert.deepEqual(first,second);
  // Lo que se movía ($ 2 por minuto) eran los datos de ejemplo de la página de control: cuentan la
  // publicidad de hoy hasta el minuto actual. La página de control ahora usa una hora fija.
  const later=run(buildPanelDemo(new Date(at.getTime()+60000)).dashboard);
  assert.notDeepEqual(first,later,'los datos de ejemplo sí cambian minuto a minuto');
});
