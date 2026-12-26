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

async function creatives(t,answer,adsAnswer=()=>Response.json({data:[]}),videos={}) {
  const {pg,driver}=await createTestDatabase();setDatabase(driver);
  await pg.query("INSERT INTO accounts (user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES ('s','s@example.invalid','Owner','Store','2026-08-01','2026-08-01','2026-08-01')");
  const token=await encryptToken('fake-token',KEY);
  await pg.query("INSERT INTO integrations (user_id,provider,external_store_id,encrypted_access_token,token_iv,status,connected_at,updated_at) VALUES ('s','meta','1',$1,$2,'connected','2026-11-01','2026-11-01')",[token.encryptedToken,token.iv]);
  await pg.query("INSERT INTO meta_ad_accounts (user_id,external_account_id,name,currency,selected,synced_at) VALUES ('s','act_1','Cuenta','ARS',1,'2026-12-01')");
  const asked=[];
  t.mock.method(globalThis,'fetch',async input=>{
    const url=new URL(input);
    if(url.pathname.endsWith('/advideos'))return videos.library?Response.json({data:videos.library}):Response.json({error:{message:'sin permiso'}},{status:400});
    if(url.searchParams.get('fields')==='length')return videos.single?Response.json({id:'x',length:videos.single}):Response.json({error:{message:'sin permiso'}},{status:400});
    if(url.pathname.endsWith('/ads'))return adsAnswer(url.searchParams.get('fields'));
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

test('an ad with several videos loaded is recognised in both Meta formats',async t=>{
  const curve=()=>Response.json({data:[{ad_id:'v1',video_play_actions:action('8000'),video_play_curve_actions:action(CURVE)}]});
  const flexible=await creatives(t,curve,fields=>Response.json({data:fields.includes('creative_asset_groups_spec')?[{id:'v1',creative_asset_groups_spec:{groups:[{videos:[{video_id:'1'},{video_id:'2'}]}]}}]:[]}));
  assert.deepEqual(flexible.ads.map(ad=>ad.severalVideos),[true,false]);
  assert.equal(flexible.account.status,0);
  t.mock.restoreAll();
  const dynamic=await creatives(t,curve,fields=>Response.json({data:fields.includes('asset_feed_spec')?[{id:'v1',creative:{asset_feed_spec:{videos:[{video_id:'1'},{video_id:'2'}]}}}]:[]}));
  assert.equal(dynamic.ads[0].severalVideos,true);
  t.mock.restoreAll();
  const single=await creatives(t,curve,fields=>Response.json({data:fields.includes('creative_asset_groups_spec')?[{id:'v1',creative_asset_groups_spec:{groups:[{videos:[{video_id:'1'},{video_id:'1'}]}]}}]:[]}));
  assert.equal(single.ads[0].severalVideos,false,'el mismo video repetido es uno solo');
});

test('if Meta refuses to say how many videos an ad has, nothing else is lost',async t=>{
  const {ads}=await creatives(t,()=>Response.json({data:[{ad_id:'v1',video_play_actions:action('8000'),video_play_curve_actions:action(CURVE)}]}),fields=>/asset/.test(fields)?Response.json({error:{message:'campo no disponible'}},{status:400}):Response.json({data:[{id:'v1',effective_status:'ACTIVE'}]}));
  assert.deepEqual([ads[0].severalVideos,ads[0].status,ads[0].retention.plays],[false,'ACTIVE',8000]);
});

test('a curve that goes on after the video ends means the ad showed other videos too',async t=>{
  const long=[100,85,53,41,34,30,26,22,20,18,16,15,14,13,12,13,10,8,9,5,2,2];
  const curve=()=>Response.json({data:[{ad_id:'v1',video_play_actions:action('3334'),video_play_curve_actions:action(long)}]});
  const detail=()=>Response.json({data:[{id:'v1',effective_status:'ACTIVE',creative:{video_id:'77'}}]});
  const several=async videos=>{const {ads}=await creatives(t,curve,detail,videos);t.mock.restoreAll();return ads[0].severalVideos;};
  assert.equal(await several({library:[{id:'77',length:10.04}]}),true);
  assert.equal(await several({library:[{id:'77',length:64}]}),false,'un video largo de verdad');
  assert.equal(await several({library:[],single:10}),true,'si no está en la biblioteca, se pide solo');
  assert.equal(await several({}),false,'sin la duración no se afirma nada');
});
