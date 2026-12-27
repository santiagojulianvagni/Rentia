import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {createTestDatabase} from './helpers/postgres.mjs';

// Pausar y volver a activar campañas de Meta: la ruta de verdad, con una API de Meta inventada (sin red).
const OWNER='dueno@example.invalid';
registerHooks({resolve(specifier,context,next){
  if(specifier.endsWith('server/http/route'))return {url:'data:text/javascript,'+encodeURIComponent(`import {createRoute,HttpError} from ${JSON.stringify(new URL('../server/http/handler.ts',import.meta.url).href)};export {HttpError};export const route=createRoute({getUser:async()=>globalThis.testUser,canManage:user=>user.role!=='member',permits:async()=>globalThis.testUser.role!=='member',configuredOrigin:()=>'https://app.test',log:()=>undefined});`),shortCircuit:true};
  if(/\/lib\/billing-checkout$/.test(specifier))return {url:'data:text/javascript,'+encodeURIComponent(`export const isRentiaOwnerEmail=email=>email===${JSON.stringify(OWNER)};`),shortCircuit:true};
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
}});
process.env.TOKEN_ENCRYPTION_KEY=Buffer.alloc(32,5).toString('base64');
process.env.META_APP_SECRET='synthetic-meta-secret';
const {setDatabase}=await import('../db/client.ts');
const database=await import('../db/database.ts');
const {encryptToken}=await import('../lib/token-crypto.ts');
const {fetchMetaScopes}=await import('../lib/meta.ts');
const control=await import('../lib/ad-control.ts');
const server=await import('../server/ad-control.ts');
const api=await import('../app/api/ads/control/route.ts');

const money=value=>`$ ${value}`;
const now='2026-12-27T12:00:00.000Z';
const campaigns={};
let writes=[],failWith=null,ignoreWrites=false;
globalThis.fetch=async(input,init={})=>{
  const url=new URL(String(input));
  assert.equal(url.origin,'https://graph.facebook.com');
  assert.ok(url.searchParams.get('appsecret_proof'));
  const id=url.pathname.replace(/^\/v\d+\.\d+\//,'');
  if(id==='me/permissions')return Response.json({data:[{permission:'ads_read',status:'granted'},{permission:'ads_management',status:'declined'}]});
  if(init.method==='POST'){
    writes.push([id,Object.fromEntries(init.body)]);
    if(failWith)return Response.json({error:{message:'no',code:failWith,...(failWith===200?{error_subcode:77,error_user_msg:'Tu cuenta está frenada'}:{})}},{status:400});
    if(!ignoreWrites)Object.assign(campaigns[id],{status:init.body.get('status'),effective_status:'IN_PROCESS'});
    return Response.json({success:true});
  }
  return campaigns[id]?Response.json(campaigns[id]):Response.json({error:{message:'missing',code:100}},{status:400});
};

async function seed(scopes='ads_read,business_management,ads_management') {
  const {pg,driver}=await createTestDatabase();setDatabase(driver);
  for(const id of ['u','v'])await pg.query("INSERT INTO accounts (user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES ($1,$1||'@example.invalid','Owner','Store',$2,$2,$2)",[id,now]);
  const token=await encryptToken('synthetic',process.env.TOKEN_ENCRYPTION_KEY);
  await database.saveIntegration({userId:'u',provider:'meta',storeId:'m',encryptedToken:token.encryptedToken,iv:token.iv,scopes});
  const account=(user,id,selected)=>pg.query("INSERT INTO meta_ad_accounts (user_id,external_account_id,name,currency,account_status,selected,synced_at) VALUES ($1,$2,$2,'ARS',1,$3,$4)",[user,id,selected,now]);
  await account('u','act_1',1);await account('u','act_2',0);await account('v','act_9',1);
  const campaign=async(user,accountId,id,status)=>{await pg.query("INSERT INTO meta_campaigns (user_id,external_account_id,external_campaign_id,name,status,effective_status,daily_budget,lifetime_budget,synced_at) VALUES ($1,$2,$3,$4,$5,$5,0,0,$6)",[user,accountId,id,`Campaña ${id}`,status,now]);campaigns[id]={id,name:`Campaña ${id}`,status,effective_status:status,account_id:accountId.slice(4)};};
  await campaign('u','act_1','11','ACTIVE');await campaign('u','act_1','12','ARCHIVED');await campaign('u','act_2','21','ACTIVE');await campaign('v','act_9','91','ACTIVE');
  writes=[];failWith=null;ignoreWrites=false;
  globalThis.testUser={id:'u',email:OWNER,role:'owner',name:'Santi'};
  return pg;
}
const call=async(campaignId,action,origin='https://app.test')=>{const response=await api.POST(new Request('https://app.test/api/ads/control',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({campaignId,action})}));return {...await response.json(),status:response.status};};
const stored=async(pg,id)=>(await pg.query('SELECT status,effective_status FROM meta_campaigns WHERE external_campaign_id=$1',[id])).rows[0];

test('pausing changes only that campaign, confirms it with Meta and leaves a record; it can be undone',async()=>{
  const pg=await seed();
  const paused=await call('11','pause');
  assert.equal(paused.status,200);
  assert.deepEqual(writes,[['11',{status:'PAUSED'}]]);
  assert.deepEqual(await stored(pg,'11'),{status:'PAUSED',effective_status:'PAUSED'});
  assert.deepEqual(paused.control.changes.map(row=>[row.name,row.action,row.actor]),[['Campaña 11','pause','Santi']]);
  // Tocarlo dos veces no manda otro cambio ni otro registro.
  assert.equal((await call('11','pause')).changed,false);
  assert.equal(writes.length,1);
  const active=await call('11','resume');
  assert.deepEqual(await stored(pg,'11'),{status:'ACTIVE',effective_status:'ACTIVE'});
  assert.deepEqual(active.control.changes.map(row=>row.action),['resume','pause']);
});

test('refuses other stores, other ad accounts, closed campaigns and bad requests without touching Meta',async()=>{
  await seed();
  const refused=async(id,action,status,error)=>{const result=await call(id,action);assert.deepEqual([result.status,result.error],[status,error]);};
  await refused('91','pause',404,'unknown_campaign');
  await refused('21','pause',404,'unknown_campaign');
  await refused('12','resume',409,'campaign_closed');
  await refused('11/../me','pause',400,'invalid_campaign');
  await refused('11','delete',400,'invalid_campaign');
  assert.equal((await call('11','pause','https://malo.test')).status,403);
  // Si Meta dice que la campaña es de otra cuenta, tampoco.
  campaigns['11'].account_id='777';await refused('11','pause',404,'unknown_campaign');
  assert.deepEqual(writes,[]);
});

test('only the owner of Rentia, as owner of the store and with the extra permission',async()=>{
  await seed('ads_read,business_management');
  assert.deepEqual(await server.getAdControl(globalThis.testUser),{state:'needs-permission',changes:[],launch:'needs-permission'});
  assert.equal((await call('11','pause')).error,'meta_permission');
  await seed();
  for(const user of [{id:'u',email:'otra@example.invalid',role:'owner',name:'X'},{id:'u',email:OWNER,role:'admin',name:'X'}]){
    globalThis.testUser=user;
    assert.equal((await server.getAdControl(user)).state,'off');
    assert.equal((await call('11','pause')).error,'meta_permission');
  }
  globalThis.testUser={id:'u',email:OWNER,role:'member',name:'X'};
  assert.equal((await call('11','pause')).status,403);
  assert.deepEqual(writes,[]);
  assert.equal(server.adControlAllowed({id:'u',email:'otra@example.invalid',role:'admin',name:'X'},{RENTIA_ADS_CONTROL_PUBLIC:'1'}),true);
});

test('when Meta refuses or does not confirm, nothing is recorded and the reason is explained',async()=>{
  const pg=await seed();
  for(const [code,error] of [[200,'meta_permission'],[190,'meta_reconnect'],[17,'meta_busy'],[1,'meta_error']]){
    failWith=code;assert.deepEqual([(await call('11','pause')).error],[error]);
  }
  // La explicación y el código de Meta llegan a la persona.
  failWith=200;assert.deepEqual((await call('11','pause')).meta,{message:'Tu cuenta está frenada',code:'200-77'});
  failWith=null;ignoreWrites=true;assert.equal((await call('11','pause')).error,'not_confirmed');
  assert.deepEqual(await stored(pg,'11'),{status:'ACTIVE',effective_status:'ACTIVE'});
  assert.equal(Number((await pg.query('SELECT COUNT(*) AS n FROM ad_changes')).rows[0].n),0);
  for(const error of ['meta_permission','meta_reconnect','meta_busy','not_confirmed','campaign_closed','unknown_campaign'])assert.notEqual(control.adControlError(error),control.adControlError('otra'));
});

test('only granted permissions count',async()=>{
  await seed();
  assert.deepEqual(await fetchMetaScopes('t'),['ads_read']);
  assert.equal(control.adControlState(true,'ads_read, ads_management'),'ready');
  assert.equal(control.adControlState(true,null),'off');
});

test('the question says what will happen, and warns before pausing a campaign that makes money',()=>{
  const base={name:'DEOS',dailyBudget:5000,period:'30 días',money};
  assert.match(control.adConfirmText({...base,action:'pause',profit:-900}).message,/perdió \$ 900 estimados[\s\S]*dejan de mostrarse/);
  assert.match(control.adConfirmText({...base,action:'pause',profit:900}).message,/Ojo: .*dejó \$ 900/);
  assert.match(control.adConfirmText({...base,action:'resume',profit:-900}).message,/perdió[\s\S]*gastar hasta \$ 5000 por día/);
  assert.doesNotMatch(control.adConfirmText({...base,action:'resume',profit:900,dailyBudget:null}).message,/Ojo|hasta/);
  assert.deepEqual(['ACTIVE','PAUSED','ARCHIVED','DELETED',null].map(control.adActionFor),['pause','resume',null,null,null]);
});
