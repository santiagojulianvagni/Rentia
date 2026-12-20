import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';

// Cuenta y detalles (lo que faltaba del boceto): montos con punto de miles en Costos, la recomendación de plan
// con la misma cuenta que la barra y "Entró por última vez" en Equipo.
registerHooks({resolve(specifier,context,next){
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
}});
const {parseCost,parsePercent,costInputDisplay,costInputEdit}=await import('../lib/amount-input.ts');
const {planUsage,recommendedForUsage}=await import('../lib/plan-usage.ts');
const {lastSignInText}=await import('../lib/team-seats.ts');
const {RENTIA_PLANS,plansFor}=await import('../lib/plans.ts');

test('costs: dots are thousands, comma is decimal',()=>{
  assert.equal(parseCost('7.000'),7000);
  assert.equal(parseCost('7.000,50'),7000.5);
  assert.equal(parseCost('7,5'),7.5);
  assert.equal(parseCost('1.234.567'),1234567);
  assert.equal(parseCost('1.234.567,89'),1234567.89);
  assert.equal(parseCost('7000'),7000);
  assert.equal(parseCost('7000,5'),7000.5);
  assert.equal(parseCost(',5'),0.5);
  assert.equal(parseCost('7,'),7);
  // Lo que muestra el campo fuera de foco se vuelve a leer igual.
  assert.equal(parseCost('$ 7.000'),7000);
  assert.equal(parseCost('$\u00a07.000,5'),7000.5);
  assert.equal(parseCost('  12.500  '),12500);
});

test('costs: a single dot is decimal only with 1 or 2 digits after it',()=>{
  assert.equal(parseCost('7.5'),7.5);
  assert.equal(parseCost('7.25'),7.25);
  assert.equal(parseCost('1234.5'),1234.5);
  assert.equal(parseCost('0.5'),0.5);
  // Tres cifras después del punto: miles.
  assert.equal(parseCost('700.125'),700125);
});

test('costs: unreadable amounts are NaN (never a cost 1000 times off)',()=>{
  for(const text of ['1234.567','0.125','7.0001','1.23.4','1.2345','1,234.5','12.34,5','1.234,5,6','abc','7k','1e3','-','$','.',',','7 000 x'])
    assert.ok(Number.isNaN(parseCost(text)),`${text} should be NaN`);
  // Vacío sigue siendo 0, como antes (los formularios usan value||'0').
  assert.equal(parseCost(''),0);
  assert.equal(parseCost('   '),0);
  // El signo se respeta: quien llama rechaza los negativos.
  assert.equal(parseCost('-7.000'),-7000);
});

test('percentages: dot and comma are both decimal',()=>{
  assert.equal(parsePercent('3.125'),3.125);
  assert.equal(parsePercent('3,5'),3.5);
  assert.equal(parsePercent('21'),21);
  assert.equal(parsePercent('0.125'),0.125);
  assert.equal(parsePercent('4,5 %'),4.5);
  assert.equal(parsePercent(''),0);
  assert.ok(Number.isNaN(parsePercent('1.234,5')));
  assert.ok(Number.isNaN(parsePercent('abc')));
});

test('costs: display and edit texts read back to the same amount',()=>{
  assert.equal(costInputDisplay(7000),'$ 7.000');
  assert.equal(costInputDisplay(7000.5),'$ 7.000,5');
  assert.equal(costInputDisplay(1234567.891),'$ 1.234.567,89');
  assert.equal(costInputEdit(7000),'7000');
  assert.equal(costInputEdit(700.125),'700,13');
  assert.equal(costInputDisplay(Number.NaN),'');
  for(const value of [0,1,7.5,99.99,100,700.12,999,1000,7000,7000.5,12345.67,999999.99,1234567,1234567.89,25000000]) {
    assert.equal(parseCost(costInputDisplay(value)),value,`display ${value}`);
    assert.equal(parseCost(costInputEdit(value)),value,`edit ${value}`);
  }
});

test('plan recommendation uses the same month count as the plan meter',()=>{
  // 20 de diciembre (mediodía en Argentina): 20 días hechos de 31.
  const now=new Date('2026-12-20T15:00:00Z');
  const meter=planUsage(271,300,now);
  const pick=recommendedForUsage(RENTIA_PLANS,271,0,now);
  // La línea del configurador y la barra dicen lo mismo: 271 ventas y unas 420 a fin de mes.
  assert.equal(pick.projected,meter.projected);
  assert.equal(pick.projected,420);
  assert.equal(pick.monthName,'diciembre');
  assert.equal(pick.plan.id,'growth');
  // Ritmo que entra en Starter.
  assert.equal(recommendedForUsage(RENTIA_PLANS,100,0,now).plan.id,'starter');
  // Pocas ventas: Gratis (100 por mes) alcanza, igual que la regla anterior del servidor.
  assert.equal(recommendedForUsage(RENTIA_PLANS,40,0,now).plan.id,'free');
  // Las ventas guardadas aparte por el tope también son ventas del mes: suben la recomendación.
  assert.equal(recommendedForUsage(RENTIA_PLANS,300,400,now).plan.id,'pro');
  assert.equal(recommendedForUsage(RENTIA_PLANS,300,400,now).projected,Math.round(700/20*31));
  // Más que cualquier tope: el último de la lista (Enterprise; con Shopify, Pro).
  assert.equal(recommendedForUsage(RENTIA_PLANS,9000,0,now).plan.id,'enterprise');
  const shopify=plansFor('shopify');
  assert.equal(recommendedForUsage(shopify,9000,0,now).plan.id,shopify[shopify.length-1].id);
  // El 1 de diciembre a las 02:00 UTC todavía es 30 de noviembre en Argentina.
  const lateNov=recommendedForUsage(RENTIA_PLANS,150,0,new Date('2026-12-01T02:00:00Z'));
  assert.equal(lateNov.monthName,'noviembre');
  assert.equal(lateNov.projected,150);
});

test('team: last sign-in in Argentine calendar days',()=>{
  const now=Date.parse('2026-12-20T15:00:00Z');
  assert.equal(lastSignInText(Date.parse('2026-12-20T03:10:00Z'),now),'Entró por última vez hoy');
  // 23:00 del 19 en Argentina (02:00 UTC del 20): ayer, aunque en UTC sea el mismo día.
  assert.equal(lastSignInText(Date.parse('2026-12-20T02:00:00Z'),now),'Entró por última vez ayer');
  assert.equal(lastSignInText(Date.parse('2026-12-15T12:00:00Z'),now),'Entró por última vez hace 5 días');
  assert.equal(lastSignInText(Date.parse('2026-11-03T12:00:00Z'),now),'Entró por última vez el 3 nov');
  assert.equal(lastSignInText(Date.parse('2025-11-03T12:00:00Z'),now),'Entró por última vez el 3 nov 2025');
  // Un reloj adelantado no da "mañana".
  assert.equal(lastSignInText(now+3600000,now),'Entró por última vez hoy');
});
