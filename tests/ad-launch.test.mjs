import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {createTestDatabase} from './helpers/postgres.mjs';

// Crear anuncios de Meta desde Rentia: las rutas de verdad, con una API de Meta inventada (sin red).
const OWNER='dueno@example.invalid';
registerHooks({resolve(specifier,context,next){
  if(specifier.endsWith('http/route'))return {url:'data:text/javascript,'+encodeURIComponent(`import {createRoute,HttpError} from ${JSON.stringify(new URL('../server/http/handler.ts',import.meta.url).href)};export {HttpError};export const route=createRoute({getUser:async()=>globalThis.testUser,canManage:user=>user.role!=='member',permits:async()=>globalThis.testUser.role!=='member',configuredOrigin:()=>'https://app.test',log:()=>undefined});`),shortCircuit:true};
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
const lib=await import('../lib/ad-launch.ts');
const meta=await import('../lib/meta-launch.ts');
const server=await import('../server/ad-control.ts');
const api=await import('../app/api/ads/launch/route.ts');
const mediaApi=await import('../app/api/ads/launch/media/route.ts');

const now='2026-12-27T12:00:00.000Z',SCOPES='ads_read,business_management,ads_management,pages_show_list,pages_read_engagement';
const adset=(id,extra={})=>({id,name:`Conjunto ${id}`,status:'ACTIVE',account_id:'1',daily_budget:'500000',destination_type:'UNDEFINED',campaign:{name:'DEOS',status:'ACTIVE'},...extra});
const story={creative:{object_story_spec:{page_id:'700',instagram_user_id:'800'}}};
let adsets,adsBy,writes,fail,savedAd,videoReady;
const refusal=(code,extra={})=>Response.json({error:{message:'no',code,...extra}},{status:400});
globalThis.fetch=async(input,init={})=>{
  const url=new URL(String(input));
  if(url.hostname==='scontent.fbcdn.net')return new Response(new Uint8Array([0xff,0xd8,1]));
  assert.ok(['graph.facebook.com','graph-video.facebook.com'].includes(url.hostname));
  assert.ok(url.searchParams.get('appsecret_proof'));
  const path=url.pathname.replace(/^\/v\d+\.\d+\//,'');
  if(init.method==='POST'){
    const body=Object.fromEntries(init.body);writes.push([path,body]);
    const failure=fail?.[path];if(failure==='cut')throw new TypeError('fetch failed');if(failure)return refusal(...failure);
    if(path==='act_1/adimages')return Response.json({images:{x:{hash:'h1'}}});
    if(path==='act_1/adcreatives')return Response.json({id:'500'});
    if(path==='act_1/ads'){savedAd={status:body.status,creative:{url_tags:writes.find(([name])=>name==='act_1/adcreatives')[1].url_tags}};return Response.json({id:'900'});}
    if(path==='act_1/advideos'){
      if(body.upload_phase==='start')return Response.json({upload_session_id:'33',video_id:'44',start_offset:'0',end_offset:body.file_size});
      if(body.upload_phase==='transfer')return Response.json({start_offset:String(Number(body.start_offset)+body.video_file_chunk.size),end_offset:'10'});
      return Response.json({success:true});
    }
  }
  if(path==='act_1/adsets')return Response.json({data:Object.values(adsets)});
  if(adsets[path])return Response.json(adsets[path]);
  if(path.endsWith('/ads'))return Response.json({data:adsBy[path.split('/')[0]]||[]});
  if(path==='700')return Response.json({name:'Marca'});
  if(path==='900')return Response.json(savedAd);
  if(path==='44')return Response.json(url.searchParams.get('fields')==='status'?{status:{video_status:videoReady}}:{thumbnails:{data:[{uri:'https://scontent.fbcdn.net/a.jpg'},{uri:'https://scontent.fbcdn.net/b.jpg',is_preferred:true}]}});
  return refusal(100);
};

async function seed(scopes=SCOPES) {
  const {pg,driver}=await createTestDatabase();setDatabase(driver);
  await pg.query("INSERT INTO accounts (user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES ('u','u@example.invalid','Owner','Store',$1,$1,$1)",[now]);
  const token=await encryptToken('synthetic',process.env.TOKEN_ENCRYPTION_KEY);
  await database.saveIntegration({userId:'u',provider:'meta',storeId:'m',encryptedToken:token.encryptedToken,iv:token.iv,scopes});
  await pg.query("INSERT INTO meta_ad_accounts (user_id,external_account_id,name,currency,account_status,selected,synced_at) VALUES ('u','act_1','Cuenta','ARS',1,1,$1)",[now]);
  adsets={11:adset('11'),12:adset('12',{is_dynamic_creative:true}),13:adset('13',{account_id:'2'}),14:adset('14',{campaign:{name:'Vieja',status:'PAUSED',daily_budget:'100'},daily_budget:undefined})};
  adsBy={11:[{creative:{}},story],act_1:[]};writes=[];fail=null;savedAd=null;videoReady='ready';
  globalThis.testUser={id:'u',email:OWNER,role:'owner',name:'Santi'};
  return pg;
}
const uuid=n=>`00000000-0000-4000-8000-00000000000${n}`;
const draft={adsetId:'11',format:'image',imageHash:'h1',videoId:'',name:'Deo · Foto',message:'Hola',title:'Desodorante',link:'https://tienda.test/deo'};
const read=async response=>({...await response.json(),status:response.status});
const create=async(values={},n=1,origin='https://app.test')=>read(await api.POST(new Request('https://app.test/api/ads/launch',{method:'POST',headers:{origin},body:JSON.stringify({requestId:uuid(n),...draft,...values})})));
const media=async(query,body)=>read(await mediaApi.POST(new Request(`https://app.test/api/ads/launch/media?${query}`,{method:'POST',headers:{origin:'https://app.test'},body})));
const paths=()=>writes.map(([path])=>path);

test('creates one ad, paused, in the chosen ad set, with the page of that ad set and the link tracking',async()=>{
  const pg=await seed();
  const made=await create();
  assert.deepEqual([made.status,made.adId,made.paused,made.tracked],[200,'900',true,true]);
  assert.deepEqual(paths(),['act_1/adcreatives','act_1/ads']);
  const [creative,ad]=writes.map(([,body])=>body);
  assert.deepEqual(JSON.parse(creative.object_story_spec),{page_id:'700',instagram_user_id:'800',link_data:{link:draft.link,message:'Hola',name:'Desodorante',image_hash:'h1',call_to_action:{type:'SHOP_NOW',value:{link:draft.link}}}});
  assert.match(creative.url_tags,/utm_campaign=\{\{campaign\.name\}\}/);
  assert.deepEqual(ad,{name:draft.name,adset_id:'11',creative:'{"creative_id":"500"}',status:'PAUSED'});
  // Tocar dos veces no crea otro anuncio.
  assert.equal((await create()).adId,'900');
  assert.equal(writes.length,2);
  const options=await read(await api.GET(new Request('https://app.test/api/ads/launch')));
  assert.deepEqual(options.launches.map(row=>[row.name,row.actor,row.adId]),[['Deo · Foto','Santi','900']]);
  assert.equal(Number((await pg.query('SELECT COUNT(*) AS n FROM ad_launches')).rows[0].n),1);
});

test('a video uses the cover Meta made, and waits until Meta finished preparing it',async()=>{
  await seed();
  const video={format:'video',imageHash:'',videoId:'44'};
  videoReady='processing';assert.equal((await create(video)).error,'video_processing');
  videoReady='error';assert.equal((await create(video)).error,'video_failed');
  assert.deepEqual(writes,[]);
  videoReady='ready';assert.equal((await create(video)).paused,true);
  assert.deepEqual(paths(),['act_1/adimages','act_1/adcreatives','act_1/ads']);
  assert.deepEqual(JSON.parse(writes[1][1].object_story_spec).video_data,{video_id:'44',image_hash:'h1',message:'Hola',title:'Desodorante',call_to_action:{type:'SHOP_NOW',value:{link:draft.link}}});
});

test('refuses without touching Meta: missing data, other accounts, ad sets that do not fit and other people',async()=>{
  await seed();
  const refused=async(values,status,error)=>{const result=await create(values);assert.deepEqual([result.status,result.error],[status,error]);};
  await refused({message:' '},400,'invalid_ad');
  await refused({link:'http://tienda.test'},400,'invalid_ad');
  await refused({link:'javascript:alert(1)'},400,'invalid_ad');
  await refused({format:'video'},400,'invalid_ad');
  await refused({adsetId:'../me'},400,'invalid_ad');
  await refused({adsetId:'13'},409,'unknown_adset');
  await refused({adsetId:'12'},409,'adset_not_supported');
  adsBy={};await refused({},409,'no_page');
  assert.equal((await create({},1,'https://malo.test')).status,403);
  globalThis.testUser={id:'u',email:'otra@example.invalid',role:'owner',name:'X'};await refused({},409,'meta_permission');
  globalThis.testUser={id:'u',email:OWNER,role:'member',name:'X'};assert.equal((await create()).status,403);
  assert.deepEqual(writes,[]);
  await seed('ads_read,business_management,ads_management');await refused({},409,'meta_permission');
  assert.equal((await media('step=image',new Uint8Array([0xff,0xd8]))).error,'meta_permission');
  assert.deepEqual(writes,[]);
  const control=await server.getAdControl(globalThis.testUser);
  assert.deepEqual([control.state,control.launch],['ready','needs-permission']);
});

test('a clear refusal can be tried again; an unclear answer is never repeated blindly',async()=>{
  const pg=await seed();
  fail={'act_1/ads':[200,{error_subcode:77,error_user_msg:'Tu cuenta está frenada'}]};
  const refused=await create();
  assert.deepEqual([refused.error,refused.meta],['meta_permission',{message:'Tu cuenta está frenada',code:'200-77'}]);
  assert.equal((await pg.query('SELECT state FROM ad_launches')).rows[0].state,'failed');
  fail=null;assert.equal((await create()).adId,'900');
  writes=[];fail={'act_1/ads':'cut'};
  assert.equal((await create({},2)).error,'not_confirmed');
  fail=null;writes=[];
  assert.equal((await create({},2)).error,'not_confirmed');
  assert.deepEqual(writes,[]);
  // Un error del lado de Meta tampoco dice si lo creó.
  fail={'act_1/ads':[2]};assert.equal((await create({},3)).error,'not_confirmed');
  // Si falla antes de llegar al anuncio, seguro que no se creó.
  fail={'act_1/adcreatives':'cut'};assert.equal((await create({},4)).error,'meta_error');
  fail=null;assert.equal((await create({},4)).adId,'900');
});

test('does not add tracking twice, and says when Meta did not keep it',async()=>{
  await seed();
  assert.equal((await create({link:'https://tienda.test/deo?utm_source=ig'})).tracked,true);
  assert.equal(writes[0][1].url_tags,undefined);
});

test('lists only ad sets that take a common ad, active first, with the page used to publish',async()=>{
  await seed();
  adsets[15]=adset('15',{destination_type:'WHATSAPP'});adsets[16]=adset('16',{promoted_object:{product_set_id:'1'}});delete adsets[13];
  const options=await read(await api.GET(new Request('https://app.test/api/ads/launch')));
  assert.deepEqual([options.state,options.hidden,options.adsets.map(row=>[row.id,row.active,row.dailyBudget])],['ready',3,[['11',true,5000],['14',false,1]]]);
  assert.deepEqual(await read(await api.GET(new Request('https://app.test/api/ads/launch?adset=11'))),{pageName:'Marca',instagram:true,status:200});
  assert.deepEqual(meta.identityFrom([{creative:{effective_object_story_id:'55_1',instagram_user_id:'9'}}]),{pageId:'55',instagramId:'9'});
});

test('uploads photos and video parts, and rejects anything else',async()=>{
  await seed();
  assert.equal((await media('step=image',new Uint8Array([0x89,0x50,1]))).hash,'h1');
  assert.equal((await media('step=image',new TextEncoder().encode('<svg/>'))).error,'invalid_media');
  assert.equal((await media('step=image',new Uint8Array(4_000_001))).status,413);
  assert.equal((await media('step=start&size=999999999')).status,413);
  const started=await media('step=start&size=10');
  assert.deepEqual([started.session,started.videoId,started.start,started.end],['33','44',0,10]);
  assert.equal((await media('step=chunk&session=33&start=0',new Uint8Array(4))).start,4);
  assert.equal((await media('step=chunk&session=x&start=0',new Uint8Array(4))).error,'invalid_media');
  assert.equal((await media('step=finish&session=33&title=a')).ok,true);
  assert.equal((await media('step=otra')).error,'invalid_media');
  assert.deepEqual(lib.nextChunk(0,50_000_000,9_000_000),{start:0,end:4_000_000});
  assert.deepEqual(lib.nextChunk(8_000_000,9_000_000,9_000_000),{start:8_000_000,end:9_000_000});
  assert.equal(lib.nextChunk(9_000_000,9_000_000,9_000_000),null);
});

test('the numbers per product come from its own sales, and say so when something is missing',()=>{
  const row=(id,extra)=>({provider:'tiendanube',external_product_id:id,product_name:id,rentia_archived:0,units_sold:10,revenue:1000,profit:400,stock:30,cost_source:'manual',...extra});
  const list=lib.launchProducts([row('a'),row('a',{units_sold:20,revenue:2000,profit:800,stock:60}),row('b',{cost_source:'sin_costo'}),row('c',{units_sold:0,revenue:0,profit:0}),row('d',{profit:-50,stock:null,units_sold:1}),row('e',{provider:'mercadolibre'}),row('f',{rentia_archived:1})],60);
  assert.deepEqual(list.map(item=>item.id),['a','b','d','c']);
  assert.deepEqual([list[0].maxPerSale,list[0].minRoas,list[0].stock,list[0].stockDays],[40,2.5,90,180]);
  assert.deepEqual([list[1].maxPerSale,list[1].missingCost],[null,true]);
  assert.deepEqual([list[2].maxPerSale,list[2].minRoas,list[2].stock],[0,null,null]);
  assert.deepEqual([list[3].maxPerSale,list[3].stockDays],[null,null]);
  assert.equal(lib.suggestedAdName('x'.repeat(200),'video','2026-12-27').length,100);
  assert.equal(lib.fileProblem('image/png',9e9),null);
  for(const [type,size] of [['image/webp',1],['video/mp4',3e8+1]])assert.ok(lib.fileProblem(type,size));
});
