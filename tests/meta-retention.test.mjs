import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {createTestDatabase} from './helpers/postgres.mjs';

registerHooks({resolve(specifier,context,next){
  try{return next(specifier,context);}catch(error){
    if(error.code==='ERR_MODULE_NOT_FOUND'&&specifier.startsWith('.')&&!/\.[a-z]+$/i.test(specifier))return next(`${specifier}.ts`,context);
    throw error;
  }
}});
const KEY=Buffer.alloc(32,7).toString('base64');
Object.assign(process.env,{META_APP_SECRET:'test-secret',META_APP_ID:'1',TOKEN_ENCRYPTION_KEY:KEY});
const {setDatabase}=await import('../db/client.ts');
const {encryptToken}=await import('../lib/token-crypto.ts');
const {fetchMetaCreatives}=await import('../lib/meta.ts');

const action=value=>[{action_type:'video_view',value}];
const CURVE=[100,70,45,30,28,26,25,24,20,16,13,12,0,0,0,0,0,0,0,0,0,0];
const ROWS=[
  {ad_id:'v1',ad_name:'Video',campaign_name:'C',adset_name:'S',spend:'1000',impressions:'9000',actions:action('2700'),video_thruplay_watched_actions:action('500')},
  {ad_id:'f1',ad_name:'Foto',campaign_name:'C',adset_name:'S',spend:'500',impressions:'4000'},
];

async function creatives(t,answer,videosAnswer=()=>Response.json({data:[]})) {
  const {pg,driver}=await createTestDatabase();setDatabase(driver);
  await pg.query("INSERT INTO accounts (user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES ('s','s@example.invalid','Owner','Store','2026-08-01','2026-08-01','2026-08-01')");
  const token=await encryptToken('fake-token',KEY);
  await pg.query("INSERT INTO integrations (user_id,provider,external_store_id,encrypted_access_token,token_iv,status,connected_at,updated_at) VALUES ('s','meta','1',$1,$2,'connected','2026-11-01','2026-11-01')",[token.encryptedToken,token.iv]);
  await pg.query("INSERT INTO meta_ad_accounts (user_id,external_account_id,name,currency,selected,synced_at) VALUES ('s','act_1','Cuenta','ARS',1,'2026-12-01')");
  const asked=[];
  t.mock.method(globalThis,'fetch',async input=>{
    const url=new URL(input);
    if(url.pathname.endsWith('/ads'))return Response.json({data:[{id:'v1',effective_status:'ACTIVE'}]});
    if(url.searchParams.get('breakdowns'))return videosAnswer(url.searchParams);
    if(!url.searchParams.get('fields').includes('video_play_curve_actions'))return Response.json({data:ROWS});
    asked.push(url.searchParams);
    return answer();
  });
  t.mock.method(console,'warn',()=>{});
  return {...await fetchMetaCreatives('s','2026-12-01','2026-12-25'),asked};
}

test('each video brings its retention curve, asked only for the videos of the period',async t=>{
  const {ads,asked}=await creatives(t,()=>Response.json({data:[{ad_id:'v1',video_play_actions:action('8000'),video_avg_time_watched_actions:action('4.8'),video_play_curve_actions:action(CURVE)}]}));
  const [video,photo]=ads;
  assert.deepEqual(video.retention,{curve:CURVE.slice(0,12),plays:8000,averageSeconds:4.8});
  assert.equal(photo.retention,null);
  assert.equal(asked.length,1);
  assert.deepEqual(JSON.parse(asked[0].get('filtering')),[{field:'ad.id',operator:'IN',value:['v1']}]);
  assert.deepEqual(JSON.parse(asked[0].get('time_range')),{since:'2026-12-01',until:'2026-12-25'});
});

test('the ads are still listed when Meta does not give the curve',async t=>{
  const {ads}=await creatives(t,()=>Response.json({error:{message:'no disponible'}},{status:400}));
  assert.deepEqual(ads.map(ad=>[ad.adId,ad.retention,ad.thruplays]),[['v1',null,500],['f1',null,0]]);
});

test('without the number of plays, the 3-second views are used as the minimum',async t=>{
  const {ads}=await creatives(t,()=>Response.json({data:[{ad_id:'v1',video_play_curve_actions:action(CURVE)}]}));
  assert.deepEqual([ads[0].retention.plays,ads[0].retention.averageSeconds],[2700,null]);
});

const oneCurve=()=>Response.json({data:[{ad_id:'v1',video_play_actions:action('8000'),video_play_curve_actions:action(CURVE)}]});
const byVideo=counts=>()=>Response.json({data:counts.map((views,index)=>({ad_id:'v1',creative_automation_asset_id:String(100+index),actions:views?action(String(views)):undefined}))});

test('an ad that showed several videos is recognised; the same video in two formats is not',async t=>{
  const several=async counts=>{const {ads,account}=await creatives(t,oneCurve,byVideo(counts));t.mock.restoreAll();assert.equal(account.status,0);return ads.map(ad=>ad.severalVideos);};
  assert.deepEqual(await several([1294,25,4,12,8,6,1]),[true,false]);
  assert.deepEqual(await several([1200,770]),[false,false],'vertical y 4x5');
  const {ads}=await creatives(t,oneCurve,()=>Response.json({data:['1','2','3'].map(id=>({ad_id:'v1',creative_automation_asset_id:{id},actions:action('9')}))}));t.mock.restoreAll();
  assert.equal(ads[0].severalVideos,true,'también si Meta manda cada video como objeto');
  assert.deepEqual(await several([1200,770,0,0]),[false,false],'los que nadie miró no cuentan');
});

test('the videos are asked with the same ads and dates as the curve',async t=>{
  let asked;await creatives(t,oneCurve,params=>{asked=params;return Response.json({data:[]});});
  assert.equal(asked.get('breakdowns'),'creative_automation_asset_id');
  assert.deepEqual(JSON.parse(asked.get('filtering')),[{field:'ad.id',operator:'IN',value:['v1']}]);
  assert.deepEqual(JSON.parse(asked.get('time_range')),{since:'2026-12-01',until:'2026-12-25'});
});

test('if Meta refuses to say how many videos an ad has, nothing else is lost',async t=>{
  const {ads}=await creatives(t,oneCurve,()=>Response.json({error:{message:'no disponible'}},{status:400}));
  assert.deepEqual([ads[0].severalVideos,ads[0].status,ads[0].retention.plays],[false,'ACTIVE',8000]);
});
