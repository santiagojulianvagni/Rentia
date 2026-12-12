import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';

registerHooks({resolve(specifier,context,next){
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
}});

// Correcciones del informe de testing del 11/12/2026.
const {prorateMonthly}=await import('../lib/cost-engine.ts');
const {paymentMethodLabel}=await import('../lib/payment-methods.ts');
const {dailyGreeting}=await import('../lib/mascot.ts');

const DAY=86400000,at=date=>Date.parse(`${date}T03:00:00Z`);

test('fixed monthly costs use the real days of each month',()=>{
  // Diciembre tiene 31 días: 11 días de $79.000 son 79.000 × 11/31, no × 11/30.
  assert.equal(Math.round(prorateMonthly(79000,at('2026-12-01'),at('2026-12-12'))),Math.round(79000*11/31));
  // Un mes completo suma exactamente el monto mensual, tenga 28, 30 o 31 días.
  for (const [from,to] of [['2026-02-01','2026-03-01'],['2026-11-01','2026-12-01'],['2026-12-01','2027-01-01']]) assert.ok(Math.abs(prorateMonthly(79000,at(from),at(to))-79000)<1e-6);
  // Un período que cruza meses reparte con los días de cada uno.
  assert.ok(Math.abs(prorateMonthly(30000,at('2026-11-21'),at('2026-12-11'))-(30000*10/30+30000*10/31))<1e-6);
  assert.equal(prorateMonthly(1000,at('2026-12-10'),at('2026-12-10')),0);
  // Noviembre en hora de Argentina (del 1/11 03:00 UTC al 1/12 03:00 UTC) suma exactamente el monto mensual.
  const art=date=>Date.parse(`${date}T03:00:00Z`);
  assert.ok(Math.abs(prorateMonthly(79000,art('2026-11-01'),art('2026-12-01'))-79000)<1e-6);
  assert.ok(DAY>0);
});

test('payment methods read as people say them',()=>{
  assert.equal(paymentMethodLabel('pago-nube'),'Pago Nube');
  assert.equal(paymentMethodLabel('mercado-pago'),'Mercado Pago');
  assert.equal(paymentMethodLabel('mercadolibre'),'Mercado Libre');
  assert.equal(paymentMethodLabel('Transferencia bancaria'),'Transferencia bancaria','un texto ya legible no se toca');
  assert.equal(paymentMethodLabel('otro_medio'),'Otro medio');
  assert.equal(paymentMethodLabel(null),'');
});

test('late at night Renti talks about yesterday, not about "tomorrow"',()=>{
  const money=value=>`$ ${Math.round(value).toLocaleString('es-AR')}`;
  const text=greeting=>greeting.pieces.map(piece=>piece.text).join('');
  const days=[{date:'2026-12-10',orders:4,revenue:120000}];
  const night=text(dailyGreeting(days,'2026-12-11',1,'es',money));
  assert.equal(night,'Es de madrugada. Ayer cerraste con $ 120.000. Cuando arranque el día te cuento cómo viene.');
  assert.doesNotMatch(night,/Mañana/);
  // Con ventas pasada la medianoche, tampoco dice "mañana".
  assert.equal(text(dailyGreeting([...days,{date:'2026-12-11',orders:1,revenue:64300}],'2026-12-11',0,'es',money)),'Es de madrugada y ya llevás $ 64.300 vendidos hoy. Cuando arranque el día te cuento cómo viene.');
  // A las 22 sigue el mensaje de siempre.
  assert.match(text(dailyGreeting([...days,{date:'2026-12-11',orders:2,revenue:50000}],'2026-12-11',22,'es',money)),/Mañana te cuento cómo cerró el día/);
});
