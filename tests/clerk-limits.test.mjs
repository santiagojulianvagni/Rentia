import test from 'node:test';
import assert from 'node:assert/strict';
import {applyClerkMemberLimit,clerkMemberCap,clerkMemberLimit,clerkMemberLimits,clerkRejectedLimit} from '../lib/clerk-limits.ts';

// Error como los de Clerk (ClerkAPIResponseError): status y errors con el dato rechazado.
const clerkError=(status,paramName='max_allowed_memberships')=>Object.assign(new Error('rejected'),{status,errors:[{code:'form_param_value_invalid',meta:paramName?{paramName}:{}}]});

// Clerk rechaza crear o actualizar una organización con más miembros de los que permite su plan
// (todos los planes de Clerk incluyen 20): por eso el registro fallaba al pedir 25.
test('the member limit sent to Clerk never exceeds the Clerk plan',()=>{
  assert.equal(clerkMemberCap({}),20);
  assert.equal(clerkMemberLimit(2,{}),2);
  // Pro vende 10 personas y Scale 20: ya no quedan trabados en 5.
  assert.equal(clerkMemberLimit(10,{}),10);
  assert.equal(clerkMemberLimit(20,{}),20);
  assert.equal(clerkMemberLimit(null,{}),20);
  assert.equal(clerkMemberLimit(25,{}),20);
  assert.equal(clerkMemberLimit(10,{CLERK_ORG_MEMBER_CAP:'5'}),5);
  assert.equal(clerkMemberLimit(50,{CLERK_ORG_MEMBER_CAP:'100'}),50);
  assert.equal(clerkMemberCap({CLERK_ORG_MEMBER_CAP:'cero'}),20);
});

// Si la instancia de Clerk sigue con el tope viejo de 5, se reintenta con 5 en vez de fallar.
test('when Clerk refuses the plan seats, the old cap of 5 is tried next',async()=>{
  assert.deepEqual(clerkMemberLimits(10,{}),[10,5]);
  assert.deepEqual(clerkMemberLimits(2,{}),[2]);
  assert.deepEqual(clerkMemberLimits(5,{}),[5]);
  const asked=[];
  const result=await applyClerkMemberLimit(10,async limit=>{asked.push(limit);if(limit>5)throw clerkError(422);return 'ok';},{});
  assert.deepEqual(asked,[10,5]);
  assert.deepEqual(result,{limit:5,result:'ok'});
  const first=await applyClerkMemberLimit(10,async limit=>limit,{});
  assert.equal(first.limit,10);
  await assert.rejects(applyClerkMemberLimit(10,async()=>{throw new Error('down');},{}),/down/);
});

// Solo un rechazo del cupo hace reintentar: una caída o un tiempo agotado se propagan (si no, al crear
// la organización se podían crear dos para la misma tienda).
test('only a refused seat limit is retried with the old cap; other Clerk errors are not',async()=>{
  assert.equal(clerkRejectedLimit(clerkError(422)),true);
  assert.equal(clerkRejectedLimit(clerkError(400,null)),true,'refused without saying which field');
  assert.equal(clerkRejectedLimit(clerkError(403)),true);
  assert.equal(clerkRejectedLimit(clerkError(422,'name')),false,'another field was refused');
  for(const status of [404,408,429,500,502,503])assert.equal(clerkRejectedLimit(clerkError(status)),false,String(status));
  assert.equal(clerkRejectedLimit(new Error('fetch failed')),false);
  assert.equal(clerkRejectedLimit(null),false);
  for(const error of [new Error('timeout'),clerkError(503),clerkError(429),clerkError(404)]){
    const asked=[];
    await assert.rejects(applyClerkMemberLimit(10,async limit=>{asked.push(limit);throw error;},{}),error);
    assert.deepEqual(asked,[10],'not retried');
  }
  const asked=[];
  await assert.rejects(applyClerkMemberLimit(10,async limit=>{asked.push(limit);throw clerkError(422);},{}),/rejected/);
  assert.deepEqual(asked,[10,5]);
});
