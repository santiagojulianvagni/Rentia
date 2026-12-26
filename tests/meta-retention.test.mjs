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

async function creatives(t,answer,videosAnswer=()=>Response.json({data:[]}),looksAnswer=()=>Response.json({data:[]})) {
  const {pg,driver}=await createTestDatabase();setDatabase(driver);
  await pg.query("INSERT INTO accounts (user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES ('s','s@example.invalid','Owner','Store','2026-08-01','2026-08-01','2026-08-01')");
  const token=await encryptToken('fake-token',KEY);
  await pg.query("INSERT INTO integrations (user_id,provider,external_store_id,encrypted_access_token,token_iv,status,connected_at,updated_at) VALUES ('s','meta','1',$1,$2,'connected','2026-11-01','2026-11-01')",[token.encryptedToken,token.iv]);
  await pg.query("INSERT INTO meta_ad_accounts (user_id,external_account_id,name,currency,selected,synced_at) VALUES ('s','act_1','Cuenta','ARS',1,'2026-12-01')");
  const asked=[];
  t.mock.method(globalThis,'fetch',async input=>{
    const url=new URL(input);
    if(url.pathname.endsWith('/advideos')||url.searchParams.get('fields')?.includes('creative_asset_groups_spec'))return looksAnswer(url);
    if(url.pathname.endsWith('/ads'))return Response.json({data:[{id:'v1',effective_status:'ACTIVE',creative:{video_id:'103',thumbnail_url:'https://img.example/anuncio.jpg'}}]});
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

const buy=(value,click)=>[{action_type:'omni_purchase',value:String(value),'7d_click':String(click)}];
const SPLIT=[
  {ad_id:'v1',creative_automation_asset_id:'101',spend:'900',actions:[...action('2000'),...buy(3,2)],action_values:buy(180,120)},
  {ad_id:'v1',creative_automation_asset_id:'102',spend:'60',actions:action('30')},
  {ad_id:'v1',creative_automation_asset_id:'103',spend:'40',actions:action('20')},
  {ad_id:'v1',creative_automation_asset_id:'104',spend:'5'},
];

test('each video of the ad brings its spend, its sales, its name and its picture',async t=>{
  let asked;
  const {ads}=await creatives(t,oneCurve,params=>{asked=params;return Response.json({data:SPLIT});},url=>url.pathname.endsWith('/advideos')
    ?Response.json({data:[{id:'101',title:'VideoTikTok5.mp4',picture:'https://img.example/101.jpg'},{id:'103',title:'Pies.mp4'},{id:'999',title:'Otro.mp4'}]})
    :Response.json({data:[{id:'v1',creative_asset_groups_spec:{groups:[{videos:[{video_id:'102',image_url:'https://img.example/102.jpg'},{video_id:'101',image_url:'javascript:alert(1)'}]}]}}]}));
  assert.match(asked.get('fields'),/spend/);
  assert.deepEqual(JSON.parse(asked.get('action_attribution_windows')),['7d_click','1d_view']);
  assert.deepEqual(ads[0].videos,[
    {id:'101',name:'VideoTikTok5',thumbnail:'https://img.example/101.jpg',spend:900,purchases:3,purchaseValue:180,purchasesClick:2,purchaseValueClick:120},
    {id:'102',name:null,thumbnail:'https://img.example/102.jpg',spend:60,purchases:0,purchaseValue:0,purchasesClick:0,purchaseValueClick:0},
    {id:'103',name:'Pies',thumbnail:'https://img.example/anuncio.jpg',spend:40,purchases:0,purchaseValue:0,purchasesClick:0,purchaseValueClick:0},
  ]);
  assert.deepEqual(ads[1].videos,[]);
});

test('without names or pictures the split is still there, and without the split the note is still there',async t=>{
  const refused=()=>Response.json({error:{message:'(#10) sin permiso'}},{status:400});
  const first=await creatives(t,oneCurve,()=>Response.json({data:SPLIT}),refused);t.mock.restoreAll();
  assert.deepEqual(first.ads[0].videos.map(video=>[video.id,video.name,video.spend]),[['101',null,900],['102',null,60],['103',null,40]]);
  const {ads}=await creatives(t,oneCurve,params=>params.get('fields').includes('spend')?refused():byVideo([9,9,9])());
  assert.deepEqual([ads[0].severalVideos,ads[0].videos],[true,[]]);
});

test('names and pictures are only asked when an ad has several videos',async t=>{
  let looks=0;await creatives(t,oneCurve,byVideo([1200,770]),()=>{looks++;return Response.json({data:[]});});
  assert.equal(looks,0);
});

test('the name and the picture that Meta sends with each video are used first',async t=>{
  const cards=[
    {id:'9001',video_id:'101',video_name:'VideoTikTok5.mp4',thumbnail_url:'https://img.example/a.jpg',url:'https://video.example/a'},
    {id:'9002',video_id:'102',name:'Pies.mp4',thumbnail_url:'http://img.example/b.jpg'},
    {id:'9003',video_id:'103'},
  ];
  const rows=cards.map((card,index)=>({ad_id:'v1',creative_automation_asset_id:card,spend:String(300-index),actions:action('9')}));
  let looks=0;
  const {ads}=await creatives(t,oneCurve,()=>Response.json({data:rows}),url=>{looks++;return Response.json({data:url.pathname.endsWith('/advideos')?[{id:'101',title:'Otro',picture:'https://img.example/x.jpg'},{id:'102',title:'Otro',picture:'https://img.example/102.jpg'}]:[]});});
  assert.deepEqual(ads[0].videos.map(video=>[video.id,video.name,video.thumbnail,'videoId' in video]),[
    ['9001','VideoTikTok5','https://img.example/a.jpg',false],
    ['9002','Pies','https://img.example/102.jpg',false],
    ['9003',null,'https://img.example/anuncio.jpg',false],
  ]);
  assert.equal(looks,2);t.mock.restoreAll();
  looks=0;
  const full=rows.map((row,index)=>({...row,creative_automation_asset_id:{...cards[0],id:String(index+1)}}));
  await creatives(t,oneCurve,()=>Response.json({data:full}),()=>{looks++;return Response.json({data:[]});});
  assert.equal(looks,0,'si ya vino todo, no se pide nada más');
});
