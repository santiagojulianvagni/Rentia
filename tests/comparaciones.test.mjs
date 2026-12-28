import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';

registerHooks({resolve(specifier,context,next){
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
}});

// Comparaciones con el período anterior (boceto "comparaciones"): una sola regla para todo el panel
// y pérdidas del resumen semanal dichas en pesos.
const {MIN_PREVIOUS_ORDERS,comparisonBase,noBaseReason,noBaseExplanation,alertsNoBaseNote,shareGrowth,relativeChange,profitChange}=await import('../lib/period-compare.ts');
const {signedMoney,profitChangeSentence,previousWeekNote,weekStoryLead}=await import('../lib/week-compare.ts');
const {buildAlerts,defaultAlertSettings}=await import('../lib/alerts.ts');

const money=value=>`${value<0?'-':''}$ ${Math.round(Math.abs(value)).toLocaleString('es-AR')}`;
const text=parts=>parts.map(part=>part.text).join('');

test('sin base: la explicación dice cuántas ventas tuvo el período anterior',()=>{
  assert.equal(noBaseReason({totalOrders:4,totalRevenue:90000}),'El período anterior tuvo solo 4 ventas.');
  assert.equal(noBaseReason({totalOrders:1,totalRevenue:9000}),'El período anterior tuvo solo 1 venta.');
  assert.equal(noBaseReason({totalOrders:0,totalRevenue:0}),'El período anterior no tuvo ventas.');
  assert.equal(noBaseReason({totalOrders:8,totalRevenue:0}),'El período anterior no tuvo facturación.');
  assert.equal(noBaseExplanation({totalOrders:4,totalRevenue:90000}),'El período anterior tuvo solo 4 ventas. Con tan pocas ventas cualquier porcentaje engaña: un pedido más o menos cambia todo. Cuando el período anterior tenga 5 ventas o más, vuelve la comparación.');
  // Con fechas, la segunda mención va sin ellas.
  assert.equal(noBaseExplanation({totalOrders:2,totalRevenue:1},'La semana anterior (30 de noviembre al 6 de diciembre)'),'La semana anterior (30 de noviembre al 6 de diciembre) tuvo solo 2 ventas. Con tan pocas ventas cualquier porcentaje engaña: un pedido más o menos cambia todo. Cuando la semana anterior tenga 5 ventas o más, vuelve la comparación.');
  assert.equal(alertsNoBaseNote({totalOrders:4,totalRevenue:90000}),'No comparamos con el período anterior: tuvo solo 4 ventas. Cuando haya 5 o más, acá te avisamos si el margen o las ventas cayeron.');
});

test('Acciones: sin base no avisa caídas de margen ni de ventas (alarma falsa contra 4 ventas)',()=>{
  const base={metrics:{revenue:3165407,profit:149074,margin:4.7,orders:36},quality:{completeOrders:36,totalOrders:36},adsConnected:true,products:[],missingCosts:0,campaigns:[],settings:defaultAlertSettings,money};
  const few=buildAlerts({...base,previous:{revenue:371500,profit:144500,margin:38.9,orders:4}}).map(alert=>alert.id);
  assert.ok(few.includes('margin-low'),'el margen bajo del mínimo no compara: se queda');
  assert.ok(!few.includes('margin-drop')&&!few.includes('sales-drop'));
  const enough=buildAlerts({...base,previous:{revenue:3600000,profit:388800,margin:10.8,orders:28}});
  const drop=enough.find(alert=>alert.id==='margin-drop');
  assert.equal(drop.title,'El margen real bajó 6,1 puntos');
  assert.match(drop.detail,/\(28 ventas; margen real/);
  // Caída de ventas con base: sigue avisando.
  const sales=buildAlerts({...base,metrics:{...base.metrics,revenue:1000000},previous:{revenue:3600000,profit:388800,margin:4.7,orders:28}});
  assert.equal(sales.find(alert=>alert.id==='sales-drop').title,'Las ventas cayeron 72 %');
  // Justo 5 ventas alcanza; 4 no (lib/alerts.ts copia el mínimo de lib/period-compare).
  assert.equal(MIN_PREVIOUS_ORDERS,5);
  assert.ok(buildAlerts({...base,previous:{revenue:3600000,profit:388800,margin:20,orders:5}}).some(alert=>alert.id==='margin-drop'));
  assert.ok(!buildAlerts({...base,previous:{revenue:3600000,profit:388800,margin:20,orders:4}}).some(alert=>alert.id==='margin-drop'));
});

test('Compartir: sin base, con pérdidas o con porcentajes enormes no muestra crecimiento',()=>{
  assert.equal(shareGrowth(3165407,371500,'no'),'');
  assert.equal(shareGrowth(3165407,371500,'cargando'),'');
  assert.equal(shareGrowth(3165407,2826256,'si'),'+12%');
  assert.equal(shareGrowth(36,28,'si'),'+29%');
  assert.equal(shareGrowth(800,1000,'si'),'-20%');
  assert.equal(shareGrowth(-48332,134255,'si'),'','ganancia que pasó a pérdida');
  assert.equal(shareGrowth(61210,-48332,'si'),'','pérdida que pasó a ganancia');
  assert.equal(shareGrowth(100,0,'si'),'');
  assert.equal(shareGrowth(700,100,'si'),'','+600 % es enorme');
  assert.equal(shareGrowth(600,100,'si'),'+500%');
  assert.equal(shareGrowth(10,undefined,'si'),'');
  assert.equal(comparisonBase({totalOrders:4,totalRevenue:371500}),'no');
});

test('variación de una tarjeta: porcentaje solo con base; la ganancia con pérdidas va en pesos',()=>{
  assert.deepEqual(relativeChange(881267,1049127,'si').kind,'porcentaje');
  assert.equal(Math.round(relativeChange(881267,1049127,'si').value),-16);
  assert.deepEqual(relativeChange(881267,1049127,'no'),{kind:'sin-base'});
  assert.deepEqual(relativeChange(881267,undefined,'si'),{kind:'sin-anterior'});
  assert.deepEqual(relativeChange(881267,1049127,'cargando'),{kind:'sin-anterior'});
  assert.deepEqual(relativeChange(5000,0,'si'),{kind:'muy-grande'});
  assert.deepEqual(relativeChange(0,0,'si'),{kind:'porcentaje',value:0});
  assert.deepEqual(relativeChange(7000,1000,'si'),{kind:'muy-grande'});
  // Semana real: ganó $ 134.255 (14 ventas) y después perdió $ 48.332 → −$ 182.587.
  assert.deepEqual(profitChange(-48332,134255,'si'),{kind:'pesos',diff:-182587,current:-48332,previous:134255});
  // Sin base (menos de 5 ventas o ninguna en el período anterior) tampoco se compara en pesos.
  assert.deepEqual(profitChange(-48332,134255,'no'),{kind:'sin-base'});
  assert.deepEqual(profitChange(-48332,-18000,'no'),{kind:'sin-base'});
  assert.equal(profitChange(61210,-48332,'si').diff,109542);
  assert.equal(profitChange(-48332,-20150,'si').diff,-28182);
  assert.deepEqual(profitChange(61210,48968,'no'),{kind:'sin-base'});
  assert.equal(Math.round(profitChange(61210,48968,'si').value),25);
  assert.equal(profitChange(61210,5000,'si').kind,'pesos','+1124 % se dice en pesos');
  assert.equal(profitChange(61210,0,'si').kind,'pesos');
  assert.deepEqual(profitChange(61210,undefined,'si'),{kind:'sin-anterior'});
});

test('resumen semanal: frases de la diferencia en pesos',()=>{
  assert.equal(signedMoney(-182587,money),'−$ 182.587');
  assert.equal(signedMoney(109542,money),'+$ 109.542');
  assert.equal(signedMoney(0.4,money),'$ 0');
  assert.equal(profitChangeSentence(-48332,134255,money),'Pasaste de ganar $ 134.255 a perder $ 48.332: son $ 182.587 menos.');
  assert.equal(profitChangeSentence(61210,-48332,money),'Pasaste de perder $ 48.332 a ganar $ 61.210: son $ 109.542 más.');
  assert.equal(profitChangeSentence(-48332,-20150,money),'Perdiste $ 28.182 más que la semana anterior.');
  assert.equal(profitChangeSentence(-20150,-48332,money),'Perdiste $ 28.182 menos que la semana anterior.');
  assert.equal(profitChangeSentence(61210,5000,money),'Ganaste $ 56.210 más que la semana anterior.');
  assert.equal(profitChangeSentence(-5000,0,money),'Pasaste de quedar en cero a perder $ 5.000: son $ 5.000 menos.');
  assert.equal(profitChangeSentence(-5000,-5000,money),'Igual que la semana anterior.');
  assert.equal(previousWeekNote(134255,money),'La semana anterior ganaste $ 134.255.');
  assert.equal(previousWeekNote(-48332,money),'La semana anterior perdiste $ 48.332.');
  assert.equal(previousWeekNote(0,money),'La semana anterior quedaste en cero.');
});

test('resumen semanal: "En pocas palabras" dice la pérdida con palabras',()=>{
  const loss=weekStoryLead({revenue:881267,orders:11,profit:-48332,margin:-5.48,revenueChange:-16.04,previousProfit:134255,money});
  assert.equal(text(loss),'Vendiste $ 881.267 (-16% frente a la semana anterior) en 11 órdenes, pero perdiste $ 48.332: por cada $ 100 vendidos se fueron $ 5,48. La semana anterior habías ganado $ 134.255.');
  assert.deepEqual(loss.filter(part=>part.tone==='perdida').map(part=>part.text),['perdiste $ 48.332']);
  // Sin base no hay porcentaje entre paréntesis; si la anterior también perdió, se dice.
  assert.equal(text(weekStoryLead({revenue:881267,orders:11,profit:-48332,margin:-5.48,revenueChange:null,previousProfit:-20150,money})),'Vendiste $ 881.267 en 11 órdenes, pero perdiste $ 48.332: por cada $ 100 vendidos se fueron $ 5,48. La semana anterior habías perdido $ 20.150.');
  assert.equal(text(weekStoryLead({revenue:881267,orders:11,profit:61210,margin:6.94,revenueChange:-16.04,previousProfit:48968,money})),'Vendiste $ 881.267 (-16% frente a la semana anterior) en 11 órdenes y te quedó una ganancia de $ 61.210, un margen de 6,9%.');
  assert.equal(text(weekStoryLead({revenue:0,orders:0,profit:0,margin:0,revenueChange:null,previousProfit:null,money})),'No hubo ventas registradas esta semana.');
  assert.equal(text(weekStoryLead({revenue:0,orders:0,profit:-77301,margin:0,revenueChange:null,previousProfit:null,money})),'No hubo ventas registradas esta semana y perdiste $ 77.301.');
  assert.equal(text(weekStoryLead({revenue:15000,orders:1,profit:2500,margin:16.67,revenueChange:12.4,previousProfit:null,money})),'Vendiste $ 15.000 (+12% frente a la semana anterior) en 1 orden y te quedó una ganancia de $ 2.500, un margen de 16,7%.');
});
