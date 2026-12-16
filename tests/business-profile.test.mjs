import test from 'node:test';
import assert from 'node:assert/strict';
import {parseBusinessProfile,SUGGESTED_PLAN,GOAL_SECTION,MONTHLY_ORDERS,validCuitDigits} from '../lib/business-profile.ts';
import {RENTIA_PLANS} from '../lib/plans.ts';

// Preguntas del onboarding: solo se aceptan las opciones fijas.
test('only the fixed onboarding answers are kept',()=>{
  assert.deepEqual(parseBusinessProfile({category:'cosmetica',monthlyOrders:'100-300',taxCondition:'monotributo',goal:'publicidad'}),{category:'cosmetica',categoryDetail:null,monthlyOrders:'100-300',taxCondition:'monotributo',goal:'publicidad',cuit:null});
  assert.deepEqual(parseBusinessProfile({category:'<script>',monthlyOrders:5,taxCondition:'',goal:undefined}),{category:null,categoryDetail:null,monthlyOrders:null,taxCondition:null,goal:null,cuit:null});
  assert.equal(SUGGESTED_PLAN['300-1000'],'Growth');
  assert.equal(GOAL_SECTION.planificar,'cashflow');
});

// Un tramo de órdenes por cada plan, en el mismo orden.
test('every plan has its own monthly orders range',()=>{
  assert.deepEqual(MONTHLY_ORDERS.map(([id])=>SUGGESTED_PLAN[id]),RENTIA_PLANS.map(plan=>plan.name));
});

// "Otro rubro": el texto libre se guarda limpio y solo con esa opción.
test('the free text for another category is cleaned and only kept for "otro"',()=>{
  assert.equal(parseBusinessProfile({category:'otro',categoryDetail:'  Mascotas <y>\n accesorios '}).categoryDetail,'Mascotas y accesorios');
  assert.equal(parseBusinessProfile({category:'otro',categoryDetail:'x'.repeat(200)}).categoryDetail.length,60);
  assert.equal(parseBusinessProfile({category:'cosmetica',categoryDetail:'Mascotas'}).categoryDetail,null);
  assert.equal(parseBusinessProfile({category:'otro',categoryDetail:42}).categoryDetail,null);
});

// El CUIT se guarda solo si el dígito verificador es correcto.
test('the CUIT is kept only when its check digit is right',()=>{
  assert.equal(validCuitDigits('30719669081'),true);
  assert.equal(validCuitDigits('30719669082'),false);
  assert.equal(parseBusinessProfile({cuit:'30-71966908-1'}).cuit,'30719669081');
  assert.equal(parseBusinessProfile({cuit:'30-71966908-2'}).cuit,null);
  assert.equal(parseBusinessProfile({cuit:{}}).cuit,null);
});
