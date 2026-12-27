import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createTestDatabase} from './helpers/postgres.mjs';

// Crear anuncios de Meta desde Rentia: las rutas de verdad, con una API de Meta inventada (sin red).
const OWNER='dueno@example.invalid';
// Renti arrastra la sincronización de Mercado Libre, que Node no puede solo "despojar": se transpila.
const ts=(await import('typescript')).default;
registerHooks({load(url,context,next){
  if(!url.startsWith('file:')||!url.endsWith('.ts'))return next(url,context);
  return {format:'module',shortCircuit:true,source:ts.transpileModule(readFileSync(fileURLToPath(url),'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText};
},resolve(specifier,context,next){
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
const savedApi=await import('../app/api/ads/launch/saved/route.ts');
const copyServer=await import('../server/ad-copy.ts');
const checkApi=await import('../app/api/ads/launch/check/route.ts');

const now='2026-12-27T12:00:00.000Z',SCOPES='ads_read,business_management,ads_management,pages_show_list,pages_read_engagement';
const adset=(id,extra={})=>({id,name:`Conjunto ${id}`,status:'ACTIVE',account_id:'1',daily_budget:'500000',destination_type:'UNDEFINED',campaign:{name:'DEOS',status:'ACTIVE'},...extra});
const story={creative:{object_story_spec:{page_id:'700',instagram_user_id:'800'}}};
let winners,adsets,adsBy,writes,reads,fail,savedAds,videoReady,accountStatus;
const refusal=(code,extra={})=>Response.json({error:{message:'no',code,...extra}},{status:400});
globalThis.fetch=async(input,init={})=>{
  const url=new URL(String(input));
  if(url.hostname==='scontent.fbcdn.net')return new Response(new Uint8Array([0xff,0xd8,1]));
  assert.ok(['graph.facebook.com','graph-video.facebook.com'].includes(url.hostname));
  assert.ok(url.searchParams.get('appsecret_proof'));
  const path=url.pathname.replace(/^\/v\d+\.\d+\//,'');
  if(init.method==='POST'){
    const body=Object.fromEntries(init.body);writes.push([path,body]);
    const failure=typeof fail?.[path]==='function'?fail[path](body):fail?.[path];if(failure==='cut')throw new TypeError('fetch failed');if(failure)return refusal(...failure);
    if(path==='act_1/adimages')return Response.json({images:{x:{hash:'h1'}}});
    if(path==='act_1/adcreatives')return Response.json({id:String(500+writes.filter(([name])=>name===path).length-1)});
    if(path==='act_1/ads'&&body.creative.includes(':"c')){const id=String(900+Object.keys(savedAds).length);savedAds[id]={id,status:body.status,creative:{}};return Response.json({id});}
    if(path==='act_1/ads'){const id=String(900+Object.keys(savedAds).length);savedAds[id]={id,status:body.status,creative:{url_tags:writes.findLast(([name])=>name==='act_1/adcreatives')[1].url_tags}};return Response.json({id});}
    if(path==='act_1/advideos'){
      if(body.upload_phase==='start')return Response.json({upload_session_id:'33',video_id:'44',start_offset:'0',end_offset:body.file_size});
      if(body.upload_phase==='transfer')return Response.json({start_offset:String(Number(body.start_offset)+body.video_file_chunk.size),end_offset:'10'});
      return Response.json({success:true});
    }
  }
  reads.push(path);
  if(path===''){
    const rows=Object.fromEntries(url.searchParams.get('ids').split(',').map(id=>[id,savedAds[id]||winners[id]||adsets[id]&&{...adsets[id],ads:{data:adsBy[id]||[]}}]));
    return Object.values(rows).every(Boolean)?Response.json(rows):refusal(100);
  }
  if(path==='act_1')return Response.json({id:'act_1',account_status:accountStatus});
  if(path==='act_1/adsets')return Response.json({data:Object.values(adsets)});
  if(path.endsWith('/ads'))return Response.json({data:adsBy[path.split('/')[0]]||[]});
  if(path==='700')return Response.json({name:'Marca'});
  if(path==='44')return Response.json({status:{video_status:videoReady},thumbnails:{data:[{uri:'https://scontent.fbcdn.net/a.jpg'},{uri:'https://scontent.fbcdn.net/b.jpg',is_preferred:true}]}});
  return refusal(100);
};

async function seed(scopes=SCOPES) {
  const {pg,driver}=await createTestDatabase();setDatabase(driver);
  await pg.query("INSERT INTO accounts (user_id,email,owner_name,store_name,trial_started_at,created_at,updated_at) VALUES ('u','u@example.invalid','Owner','Store',$1,$1,$1)",[now]);
  const token=await encryptToken('synthetic',process.env.TOKEN_ENCRYPTION_KEY);
  await database.saveIntegration({userId:'u',provider:'meta',storeId:'m',encryptedToken:token.encryptedToken,iv:token.iv,scopes});
  await pg.query("INSERT INTO meta_ad_accounts (user_id,external_account_id,name,currency,account_status,selected,synced_at) VALUES ('u','act_1','Cuenta','ARS',1,1,$1)",[now]);
  adsets={11:adset('11'),12:adset('12',{is_dynamic_creative:true}),13:adset('13',{account_id:'2'}),14:adset('14',{campaign:{name:'Vieja',status:'PAUSED',daily_budget:'100'},daily_budget:undefined})};
  winners={71:{id:'71',account_id:'1',creative:{id:'c71',body:'Probalo hoy',url_tags:'utm_source=meta'}},72:{id:'72',account_id:'2',creative:{id:'c72',body:'Ajeno'}},73:{id:'73',account_id:'1',creative:{id:'c73',object_story_spec:{link_data:{message:'Otro texto'}}}}};
  adsBy={11:[{creative:{}},story],act_1:[]};writes=[];reads=[];fail=null;savedAds={};videoReady='ready';accountStatus=1;
  globalThis.testUser={id:'u',email:OWNER,role:'owner',name:'Santi'};
  return pg;
}
const uuid=n=>`00000000-0000-4000-8000-00000000000${n}`;
const draft={winner:'',format:'image',main:{id:'h1',cover:''},vertical:null,untouched:false,name:'Deo · Foto',message:'Hola',title:'Desodorante',link:'https://tienda.test/deo'};
const read=async response=>({...await response.json(),status:response.status});
const create=async(values={},targets=[['11',1]],origin='https://app.test')=>read(await api.POST(new Request('https://app.test/api/ads/launch',{method:'POST',headers:{origin},body:JSON.stringify({targets:targets.map(([adsetId,n])=>({adsetId,requestId:uuid(n)})),...draft,...values})})));
const media=async(query,body)=>read(await mediaApi.POST(new Request(`https://app.test/api/ads/launch/media?${query}`,{method:'POST',headers:{origin:'https://app.test'},body})));
const paths=()=>writes.map(([path])=>path);
const errors=result=>result.results.map(row=>row.error);

test('creates one ad, paused, in the chosen ad set, with the page of that ad set and the link tracking',async()=>{
  const pg=await seed();
  const made=await create();
  assert.deepEqual([made.status,made.accountId,made.results],[200,'act_1',[{adsetId:'11',adId:'900',error:'',meta:null,paused:true,tracked:true,vertical:true,untouched:true}]]);
  assert.deepEqual(paths(),['act_1/adcreatives','act_1/ads']);
  const [creative,ad]=writes.map(([,body])=>body);
  assert.deepEqual(JSON.parse(creative.object_story_spec),{page_id:'700',instagram_user_id:'800',link_data:{link:draft.link,message:'Hola',name:'Desodorante',image_hash:'h1',call_to_action:{type:'SHOP_NOW',value:{link:draft.link}}}});
  assert.match(creative.url_tags,/utm_campaign=\{\{campaign\.name\}\}/);
  assert.equal(creative.degrees_of_freedom_spec,undefined);
  assert.deepEqual(ad,{name:draft.name,adset_id:'11',creative:'{"creative_id":"500"}',status:'PAUSED'});
  // Tocar dos veces no crea otro anuncio.
  assert.equal((await create()).results[0].adId,'900');
  assert.equal(writes.length,2);
  const options=await read(await api.GET(new Request('https://app.test/api/ads/launch')));
  assert.deepEqual(options.launches.map(row=>[row.name,row.actor,row.adId]),[['Deo · Foto','Santi','900']]);
  assert.equal(Number((await pg.query('SELECT COUNT(*) AS n FROM ad_launches')).rows[0].n),1);
});

test('several ad sets share one creative and few requests; each one that does not fit says why, the rest go on',async()=>{
  await seed();adsBy.act_1=[story];
  const made=await create({},[['11',1],['12',2],['14',3],['13',4]]);
  assert.deepEqual(made.results.map(row=>[row.adsetId,row.adId,row.error]),[['11','900',''],['12','','adset_not_supported'],['14','901',''],['13','','unknown_adset']]);
  assert.deepEqual(paths(),['act_1/adcreatives','act_1/ads','act_1/ads']);
  assert.deepEqual(reads,['','act_1/ads','']);
  assert.ok(writes.filter(([path])=>path==='act_1/ads').every(([,body])=>body.status==='PAUSED'));
  // Con otra página, hace falta otro creativo.
  await seed();adsBy[14]=[{creative:{object_story_spec:{page_id:'701'}}}];
  await create({},[['11',1],['14',2]]);
  assert.deepEqual(writes.filter(([path])=>path==='act_1/adcreatives').map(([,body])=>JSON.parse(body.object_story_spec).page_id),['700','701']);
  assert.equal((await create({},[['11',5],['11',6]])).status,400);
});

test('the vertical version goes to stories and reels, and the retouches are turned off one by one',async()=>{
  await seed();
  const made=await create({format:'video',main:{id:'44',cover:'c1'},vertical:{id:'45',cover:'c2'},untouched:true});
  assert.deepEqual([made.results[0].vertical,made.results[0].untouched],[true,true]);
  const body=writes[0][1],feed=JSON.parse(body.asset_feed_spec);
  assert.deepEqual(JSON.parse(body.object_story_spec),{page_id:'700',instagram_user_id:'800'});
  assert.deepEqual(feed.videos,[{video_id:'44',thumbnail_hash:'c1',adlabels:[{name:'inicio'}]},{video_id:'45',thumbnail_hash:'c2',adlabels:[{name:'vertical'}]}]);
  assert.deepEqual([feed.ad_formats,feed.optimization_type,feed.bodies,feed.titles,feed.link_urls,feed.call_to_action_types],[['SINGLE_VIDEO'],'PLACEMENT',[{text:'Hola'}],[{text:'Desodorante'}],[{website_url:draft.link}],['SHOP_NOW']]);
  assert.deepEqual(feed.asset_customization_rules,[{customization_spec:{publisher_platforms:['facebook','instagram'],facebook_positions:['story','facebook_reels'],instagram_positions:['story','reels']},video_label:{name:'vertical'}},{customization_spec:{},video_label:{name:'inicio'}}]);
  const off=Object.values(JSON.parse(body.degrees_of_freedom_spec).creative_features_spec);
  assert.ok(off.length>10&&off.every(value=>value.enroll_status==='OPT_OUT'));
});

test('when Meta refuses the vertical version or the retouches, it goes without them and says so',async()=>{
  const both={vertical:{id:'h2',cover:''},untouched:true};
  await seed();adsBy[14]=[story];
  fail={'act_1/adcreatives':body=>body.asset_feed_spec?[100]:null};
  let made=await create(both,[['11',1],['14',2]]);
  assert.deepEqual(made.results.map(row=>[row.error,row.vertical,row.untouched]),[['',false,true],['',false,true]]);
  assert.equal(writes.filter(([path])=>path==='act_1/adcreatives').length,3);
  await seed();
  fail={'act_1/ads':()=>writes.findLast(([path])=>path==='act_1/adcreatives')[1].degrees_of_freedom_spec?[100]:null};
  made=await create(both);
  assert.deepEqual(made.results.map(row=>[row.error,row.vertical,row.untouched]),[['',true,false]]);
  // Si el problema era otro, vale el primer motivo y no se crea nada.
  await seed();let n=0;
  fail={'act_1/adcreatives':()=>[100,{error_user_msg:`motivo ${++n}`}]};
  made=await create(both);
  assert.deepEqual([errors(made),made.results[0].meta],[['meta_error'],{message:'motivo 1',code:'100'}]);
  assert.ok(!paths().includes('act_1/ads'));
});

test('refuses without touching Meta: missing data, other accounts, ad sets that do not fit and other people',async()=>{
  await seed();
  const invalid=async values=>{const result=await create(values);assert.deepEqual([result.status,result.error],[400,'invalid_ad']);};
  await invalid({message:' '});
  await invalid({link:'http://tienda.test'});
  await invalid({link:'javascript:alert(1)'});
  await invalid({format:'video'});
  await invalid({main:{id:'../x',cover:''}});
  await invalid({targets:[]});
  await invalid({targets:[{adsetId:'../me',requestId:uuid(1)}]});
  assert.deepEqual(errors(await create({},[['13',1]])),['unknown_adset']);
  assert.deepEqual(errors(await create({},[['12',1]])),['adset_not_supported']);
  adsBy={};assert.deepEqual(errors(await create()),['no_page']);
  assert.equal((await create({},[['11',1]],'https://malo.test')).status,403);
  const refused=async()=>{const result=await create();assert.deepEqual([result.status,result.error],[409,'meta_permission']);};
  globalThis.testUser={id:'u',email:'otra@example.invalid',role:'owner',name:'X'};await refused();
  globalThis.testUser={id:'u',email:OWNER,role:'member',name:'X'};assert.equal((await create()).status,403);
  await seed('ads_read,business_management,ads_management');await refused();
  assert.equal((await media('step=image',new Uint8Array([0xff,0xd8]))).error,'meta_permission');
  assert.deepEqual(writes,[]);
  const control=await server.getAdControl(globalThis.testUser);
  assert.deepEqual([control.state,control.launch],['ready','needs-permission']);
});

test('a clear refusal can be tried again; an unclear answer is never repeated blindly',async()=>{
  const pg=await seed();adsBy[14]=[story];
  fail={'act_1/ads':[200,{error_subcode:77,error_user_msg:'Tu cuenta está frenada'}]};
  const refused=await create({},[['11',1],['14',2]]);
  assert.deepEqual([errors(refused),refused.results[0].meta],[['meta_permission','meta_permission'],{message:'Tu cuenta está frenada',code:'200-77'}]);
  // Con la cuenta frenada no se insiste con los demás conjuntos.
  assert.equal(paths().filter(path=>path==='act_1/ads').length,1);
  assert.equal((await pg.query('SELECT state FROM ad_launches')).rows[0].state,'failed');
  // Si Meta pide esperar, lo que ya se creó queda y el resto se puede volver a pedir.
  let calls=0;fail={'act_1/ads':()=>++calls===2?[17]:null};
  const busy=await create({},[['11',1],['14',2]]);
  assert.deepEqual(busy.results.map(row=>[row.adId,row.error]),[['900',''],['','meta_busy']]);
  fail=null;assert.deepEqual((await create({},[['14',2]])).results.map(row=>row.adId),['901']);
  const one=async n=>errors(await create({},[['11',n]]))[0];
  writes=[];fail={'act_1/ads':'cut'};assert.equal(await one(3),'not_confirmed');
  fail=null;writes=[];assert.equal(await one(3),'not_confirmed');assert.deepEqual(writes,[]);
  // Un error del lado de Meta tampoco dice si lo creó.
  fail={'act_1/ads':[2]};assert.equal(await one(4),'not_confirmed');
  // Si falla antes de llegar al anuncio, seguro que no se creó.
  fail={'act_1/adcreatives':'cut'};assert.equal(await one(5),'meta_error');
  fail=null;assert.equal(await one(5),'');
});

test('does not add tracking twice',async()=>{
  await seed();
  assert.equal((await create({link:'https://tienda.test/deo?utm_source=ig'})).results[0].tracked,true);
  assert.equal(writes[0][1].url_tags,undefined);
});

test('the review asks Meta about the account and opens the link, never an internal address',async()=>{
  await seed();accountStatus=3;
  const check=async link=>read(await checkApi.POST(new Request('https://app.test/api/ads/launch/check',{method:'POST',headers:{origin:'https://app.test'},body:JSON.stringify({link})})));
  assert.deepEqual(await check('https://127.0.0.1/x'),{account:3,link:'unknown',status:200});
  // Al relanzar un ganador no hay link nuevo.
  assert.deepEqual(await check(''),{account:3,link:'unknown',status:200});
  assert.equal((await check('http://tienda.test')).status,400);
  assert.equal((await check(5)).status,400);
});

test('a winner is relaunched with its own creative, paused, only if it belongs to the account',async()=>{
  await seed();adsBy={};
  const relaunch=winner=>create({winner,main:null,message:'',title:'',link:''},[['11',1],['14',2]]);
  const made=await relaunch('71');
  assert.deepEqual(made.results.map(row=>[row.adId,row.error,row.paused,row.tracked]),[['900','',true,true],['901','',true,true]]);
  assert.deepEqual(writes.map(([path,body])=>[path,body.adset_id,body.creative,body.status]),[['act_1/ads','11','{"creative_id":"c71"}','PAUSED'],['act_1/ads','14','{"creative_id":"c71"}','PAUSED']]);
  await seed();
  for(const id of ['72','99']){const refused=await relaunch(id);assert.deepEqual([refused.status,refused.error],[409,'unknown_winner']);}
  assert.equal((await relaunch('../x')).status,400);
  assert.deepEqual(writes,[]);
  // Sin seguimiento propio, avisa.
  assert.deepEqual((await relaunch('73')).results.map(row=>row.tracked),[false,false]);
});

const saved=async(method,body,query='')=>read(await savedApi[method](new Request(`https://app.test/api/ads/launch/saved${query}`,{method,headers:{origin:'https://app.test'},...(body?{body:JSON.stringify(body)}:{})})));
const template={versions:[{label:'Beneficio',message:'Hola'}],title:'Deo',link:'https://tienda.test/deo',productKey:'tiendanube:1',untouched:true,adsets:['11']};
test('one draft per person and templates shared by the store',async()=>{
  const pg=await seed(),data={...template,winners:['71'],pieces:[{name:'Foto',feed:{name:'a.jpg',kind:'image',width:1080,media:{id:'h1',cover:''}},vertical:null}]};
  assert.deepEqual(await saved('GET'),{draft:null,templates:[],status:200});
  await saved('PUT',{kind:'draft',data});await saved('PUT',{kind:'draft',data:{...data,title:'Otro'}});
  const {id}=await saved('PUT',{kind:'template',name:'Deo',data:template});
  assert.equal((await saved('PUT',{kind:'template',name:'Deo',data:{...template,title:'Nuevo'}})).id,id);
  let all=await saved('GET');
  assert.deepEqual([all.draft.data.title,all.draft.data.pieces,all.templates.map(row=>[row.id,row.name,row.data.title])],['Otro',data.pieces,[[id,'Deo','Nuevo']]]);
  globalThis.testUser={...globalThis.testUser,clerkUserId:'otra'};
  all=await saved('GET');assert.deepEqual([all.draft,all.templates.length],[null,1]);
  await saved('DELETE');
  globalThis.testUser={...globalThis.testUser,clerkUserId:null};
  assert.ok((await saved('GET')).draft);
  await saved('DELETE');await saved('DELETE',null,`?template=${id}`);
  assert.deepEqual(await saved('GET'),{draft:null,templates:[],status:200});
  assert.equal((await saved('PUT',{kind:'draft',data:{...data,adsets:['x']}})).error,'invalid_saved');
  assert.equal((await saved('DELETE',null,'?template=x')).status,400);
  // Lo guardado que ya no sirve se ignora; quien no puede crear anuncios no lo ve.
  await pg.query("INSERT INTO ad_saved (user_id,kind,person_key,name,data,updated_at) VALUES ('u','template','','rota','{}','x')");
  assert.deepEqual((await saved('GET')).templates,[]);
  // El borrador que nadie tocó en 90 días se borra solo; las plantillas quedan.
  const {pruneAdDrafts}=await import('../db/retention.ts');
  await saved('PUT',{kind:'draft',data});assert.equal(await pruneAdDrafts(),0);assert.equal(await pruneAdDrafts(Date.now()+91*864e5),1);
  assert.equal((await pg.query('SELECT kind FROM ad_saved')).rows.length,1);
  globalThis.testUser={...globalThis.testUser,email:'otra@example.invalid'};assert.equal((await saved('GET')).status,409);
});

test('Renti writes with the store data, never keeps an invented promise, and only charges what it delivers',async()=>{
  const pg=await seed(),env={ANTHROPIC_API_KEY:'x',RENTIA_AI_PUBLIC:'1'},input={product:{provider:'shopify',id:'1',name:'Desodorante'},note:'Tenemos 3 cuotas',winners:['71','72']};
  const used=async()=>Number((await pg.query('SELECT COALESCE(SUM(questions),0) AS n FROM ai_usage')).rows[0].n);
  const reset=()=>pg.query('DELETE FROM rate_limits').catch(()=>undefined);
  let asked='';const claude=value=>async({data})=>{asked=data;return {value,usage:{input_tokens:100,output_tokens:10}};};
  const row=(label,message)=>({label,message});
  const copy=await copyServer.writeAdCopy(globalThis.testUser,input,{env,claude:claude({title:'Desodorante natural',versions:[row('A','Llevalo con 50% de descuento'),row('B','Pagalo en 3 cuotas'),row('C','Hoy a $ 100'),row('B','Te acompaña todo el día'),row('D','Fresco'),row('E','Suave')]})});
  assert.deepEqual([copy.title,copy.versions.map(item=>[item.label,item.message])],['Desodorante natural',[['B','Pagalo en 3 cuotas'],['B 2','Te acompaña todo el día'],['D','Fresco']]]);
  assert.match(asked,/Probalo hoy/);assert.doesNotMatch(asked,/Ajeno/);assert.match(asked,/Precio: no lo tenemos/);
  assert.equal(await used(),1);
  const refused=async(options,code)=>{await reset();await assert.rejects(copyServer.writeAdCopy(globalThis.testUser,input,{env,...options}),error=>error.message===code);};
  await refused({claude:claude({versions:[row('A','Envío gratis')]})},'renti_failed');
  await refused({claude:async()=>{throw new Error('x');}},'renti_failed');
  assert.equal(await used(),1);
  await refused({env:{}},'renti_off');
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
  // La portada recién cuando Meta terminó de preparar el video, y la que Meta prefiere.
  videoReady='processing';writes=[];assert.deepEqual(await media('step=cover&video=44'),{status:200,cover:''});assert.deepEqual(writes,[]);
  videoReady='ready';assert.equal((await media('step=cover&video=44')).cover,'h1');assert.deepEqual(paths(),['act_1/adimages']);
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
