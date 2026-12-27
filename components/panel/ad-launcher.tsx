'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, CircleAlert, CircleHelp, ExternalLink, FilePenLine, ShieldCheck } from 'lucide-react';
import { adLaunchError, adsManagerAdUrl, draftProblems, launchProducts, LIMITS, PROBLEM_TEXT, relaunchName, stopsLaunch, waitAndRetry, type DraftProblem, type LaunchDraft, type LaunchIdentity, type LaunchOptions, type LibraryItem, type LaunchProduct, type LaunchResult, type ProductSalesRow } from '../../lib/ad-launch';
import { launchChecks, type LaunchCheck, type LinkState } from '../../lib/ad-launch-checks';
import { draftIsEmpty, versionNames, type DraftData, type SavedDraft, type SavedTemplate, type TemplateData } from '../../lib/ad-texts';
import { bestAds } from '../../lib/best-ads';
import type { CreativeRow } from '../../lib/creative-analysis';
import { argentinaDay, dateTimeLabel } from '../../lib/local-date';
import { call, failureOf, LAUNCH_API, wait, type Failure } from './ad-launcher-api';
import AdLauncherMedia from './ad-launcher-media';
import AdPreview, { Refusal } from './ad-launcher-preview';
import AdLauncherTexts, { newVersion, type Texts, type Version } from './ad-launcher-texts';
import AdLauncherWinners, { WINNER_DAYS } from './ad-launcher-winners';
import { useAdPieces, type Piece } from './use-ad-pieces';
import '../../app/panel/area-lanzador.css';

const DAYS=60,DAY=86_400_000;
const STEPS=['Fotos y videos','Textos','Dónde salen','Revisar y crear'];
type Row={key:string;requestId:string;adsetId:string;name:string;adset:string;state:'waiting'|'creating'|'paused'|'done'|'failed';result:LaunchResult|null;failure:Failure|null};
type Job={draft:LaunchDraft;rows:Row[]};
const noTexts=():Texts=>({versions:[newVersion('Texto 1')],title:'',link:''});
const JSON_TYPE={'content-type':'application/json'};
const ROW_STATE:Record<Row['state'],string>={waiting:'En espera',creating:'Creando…',paused:'Pausado',done:'Creado',failed:'No se creó'};
const ICONS={ok:Check,warn:CircleAlert,bad:CircleAlert,unknown:CircleHelp};

// Crear varios anuncios de Meta juntos, en conjuntos que ya existen. Siempre quedan pausados.
export default function AdLauncher({money,margin,averageTicket,results,period}:{money:(value:number)=>string;margin:number|null;averageTicket:number|null;results:Record<string,number|null>;period:string}) {
  const today=argentinaDay(new Date().toISOString());
  const pieces=useAdPieces(today);
  const [options,setOptions]=useState<LaunchOptions|null>(null),[loadFailure,setLoadFailure]=useState<Failure|null>(null),[reload,setReload]=useState(0);
  const [products,setProducts]=useState<LaunchProduct[]>([]),[productKey,setProductKey]=useState(''),[prices,setPrices]=useState<number[]>([]);
  const [step,setStep]=useState(0),[tried,setTried]=useState(false);
  const [texts,setTexts]=useState(noTexts),[titleTouched,setTitleTouched]=useState(false),[seen,setSeen]=useState('');
  const [source,setSource]=useState<'upload'|'winners'>('upload'),[creatives,setCreatives]=useState<CreativeRow[]|'loading'|'failed'>('loading'),[chosenWinners,setChosenWinners]=useState<string[]>([]);
  // saved: el borrador que quedó de otra vez (hasta que se retoma o se empieza otro) y las plantillas.
  const [saved,setSaved]=useState<{draft:SavedDraft|null;templates:SavedTemplate[]}|null>(null),[savedJson,setSavedJson]=useState(''),[resuming,setResuming]=useState(false);
  const [adsets,setAdsets]=useState<string[]>([]),[search,setSearch]=useState('');
  const [identity,setIdentity]=useState<LaunchIdentity|null>(null),[identityFailure,setIdentityFailure]=useState<Failure|null>(null);
  const [untouched,setUntouched]=useState(true);
  const [checked,setChecked]=useState<{link:string;account:number|null;state:LinkState}|null>(null);
  const [rows,setRows]=useState<Row[]|null>(null),[running,setRunning]=useState(false),[pause,setPause]=useState(false);
  const alive=useRef(true),requests=useRef(new Map<string,string>()),top=useRef<HTMLDivElement>(null),picked=useRef(''),asked=useRef(false);

  useEffect(()=>{alive.current=true;return ()=>{alive.current=false;};},[]);
  useEffect(()=>{
    let mine=true;
    call<LaunchOptions>(LAUNCH_API).then(data=>{if(mine){setOptions(data);setLoadFailure(null);}}).catch(error=>{if(mine)setLoadFailure(failureOf(error));});
    return ()=>{mine=false;};
  },[reload]);
  useEffect(()=>{
    let mine=true;
    const now=Date.parse(`${argentinaDay(new Date().toISOString())}T00:00:00Z`),iso=(value:number)=>new Date(value).toISOString().slice(0,10);
    fetch(`/api/products/analytics?start=${iso(now-DAYS*DAY)}&end=${iso(now-DAY)}`,{cache:'no-store'}).then(response=>response.ok?response.json():null)
      .then((data:{products?:ProductSalesRow[]}|null)=>{if(mine)setProducts(launchProducts(data?.products||[],DAYS).slice(0,100));}).catch(()=>undefined);
    return ()=>{mine=false;};
  },[]);
  const ready=options?.state==='ready';
  useEffect(()=>{
    let mine=true;
    if(ready)call<{draft:SavedDraft|null;templates:SavedTemplate[]}>(`${LAUNCH_API}/saved`).then(data=>{if(mine)setSaved(current=>current||data);}).catch(()=>undefined);
    return ()=>{mine=false;};
  },[ready]);
  // La página con la que se publica es la que ya usan los anuncios del primer conjunto elegido.
  const first=adsets[0]||options?.adsets[0]?.id||'';
  useEffect(()=>{
    let mine=true;
    if(first)call<LaunchIdentity>(`${LAUNCH_API}?adset=${first}`).then(data=>{if(mine){setIdentity(data);setIdentityFailure(null);}}).catch(error=>{if(mine){setIdentity(null);setIdentityFailure(failureOf(error));}});
    return ()=>{mine=false;};
  },[first]);
  const winners=useMemo(()=>Array.isArray(creatives)?bestAds(creatives,{margin,averageTicket},12):[],[creatives,margin,averageTicket]);
  const relaunched=winners.filter(ad=>chosenWinners.includes(ad.adId)),fresh=pieces.pieces.length>0;
  // Los textos vacíos no cuentan. Si solo se relanzan ganadores, no hacen falta textos ni link.
  const filled=texts.versions.filter(item=>item.message.trim()),message=filled[0]?.message||'';
  const link=fresh?texts.link.trim():'',checking=step===3&&checked?.link!==link;
  useEffect(()=>{
    if(!checking)return;
    let mine=true;
    call<{account:number|null;link:LinkState}>(`${LAUNCH_API}/check`,{method:'POST',headers:JSON_TYPE,body:JSON.stringify({link})})
      .then(data=>{if(mine)setChecked({link,account:data.account,state:data.link});}).catch(()=>{if(mine)setChecked({link,account:null,state:'unknown'});});
    return ()=>{mine=false;};
  },[checking,link]);
  const uploading=Object.values(pieces.assets).some(asset=>asset.state==='busy');
  useEffect(()=>{
    if(!uploading&&!running)return;
    const warn=(event:BeforeUnloadEvent)=>event.preventDefault();
    window.addEventListener('beforeunload',warn);
    return ()=>window.removeEventListener('beforeunload',warn);
  },[uploading,running]);

  const template=():TemplateData=>({versions:texts.versions.map(({label,message})=>({label,message})),title:texts.title,link:texts.link.trim(),productKey,untouched,adsets});
  const work:DraftData={...template(),pieces:pieces.saved(),winners:chosenWinners},workJson=JSON.stringify(work),empty=draftIsEmpty(work);
  // El borrador se guarda solo, un momento después del último cambio.
  const saving=Boolean(saved)&&!rows&&!empty&&!resuming&&workJson!==savedJson;
  useEffect(()=>{
    if(!saving)return;
    const timer=setTimeout(()=>{call(`${LAUNCH_API}/saved`,{method:'PUT',headers:JSON_TYPE,body:JSON.stringify({kind:'draft',data:JSON.parse(workJson)})}).then(()=>{if(alive.current){setSavedJson(workJson);setSaved(current=>current&&{...current,draft:null});}}).catch(()=>undefined);},1500);
    return ()=>clearTimeout(timer);
  },[saving,workJson]);
  const forgetDraft=()=>{setSavedJson('');setSaved(current=>current&&{...current,draft:null});call(`${LAUNCH_API}/saved`,{method:'DELETE'}).catch(()=>undefined);};

  // Se piden una sola vez: al abrir los ganadores o al pasar a los textos (Renti aprende de los que más vendieron).
  function loadWinners(again=false) {
    if(asked.current&&!again)return;
    asked.current=true;setCreatives('loading');
    fetch(`/api/ads/creatives?days=${WINNER_DAYS}`,{cache:'no-store'}).then(response=>response.ok?response.json():Promise.reject(new Error())).then((data:{ads:CreativeRow[]})=>{if(alive.current)setCreatives(data.ads);}).catch(()=>{if(alive.current)setCreatives('failed');});
  }
  function fill(data:TemplateData) {
    setTexts({versions:(data.versions.length?data.versions:[{label:'Texto 1',message:''}]).map(item=>newVersion(item.label,item.message)),title:data.title,link:data.link});
    setTitleTouched(true);setUntouched(data.untouched);setProductKey(data.productKey);setPrices([]);picked.current=data.productKey;
    setAdsets(data.adsets.filter(id=>options!.adsets.some(item=>item.id===id)));
    void productDetails(data.productKey).then(found=>{if(picked.current===data.productKey)setPrices(found.prices);});
  }
  async function resume(draft:DraftData) {
    setResuming(true);
    const library=draft.pieces.length?await call<{items:LibraryItem[]}>(`${LAUNCH_API}/media`).then(data=>data.items).catch(()=>[]):[];
    if(!alive.current)return;
    pieces.restore(draft.pieces,library);fill(draft);setChosenWinners(draft.winners);
    if(draft.winners.length){loadWinners();if(!draft.pieces.length)setSource('winners');}
    setSaved(current=>current&&{...current,draft:null});setResuming(false);
  }
  async function saveTemplate(name:string) {
    const data=template(),{id}=await call<{id:number}>(`${LAUNCH_API}/saved`,{method:'PUT',headers:JSON_TYPE,body:JSON.stringify({kind:'template',name,data})});
    setSaved(current=>current&&{...current,templates:[...current.templates.filter(item=>item.name!==name),{id,name,data}].sort((a,b)=>a.name.localeCompare(b.name,'es'))});
  }

  const product=products.find(item=>item.key===productKey)||null;
  const productDetails=async(key:string):Promise<{link:string;prices:number[]}>=>{
    const [provider,...id]=key.split(':');
    return provider==='tiendanube'?call<{link:string;prices:number[]}>(`${LAUNCH_API}/link?product=${encodeURIComponent(id.join(':'))}`).catch(()=>({link:'',prices:[]})):{link:'',prices:[]};
  };
  async function pickProduct(key:string) {
    setProductKey(key);setPrices([]);picked.current=key;
    const next=products.find(item=>item.key===key);
    if(!next)return;
    setTexts(current=>({...current,link:'',...(titleTouched?{}:{title:next.name.slice(0,LIMITS.title)})}));
    const found=await productDetails(key);
    if(picked.current!==key)return;
    setPrices(found.prices);
    // Si mientras tanto escribió un link, vale el suyo.
    if(found.link)setTexts(current=>current.link?current:{...current,link:found.link});
  }

  const draftOf=(piece:Piece,version:Version,name:string):LaunchDraft=>{
    const feed=piece.feed?pieces.assets[piece.feed]:null,vertical=piece.vertical?pieces.assets[piece.vertical]:null,main=feed||vertical;
    return {winner:'',format:main?.kind||'image',main:main?.media||null,vertical:feed&&vertical?vertical.media:null,name,message:version.message.trim(),title:texts.title.trim(),link,untouched};
  };
  const textProblems=fresh?draftProblems({winner:'',format:'image',main:{id:'x',cover:''},vertical:null,name:'x',message,title:texts.title,link:texts.link,untouched}):[];
  const failedUpload=Object.values(pieces.assets).some(asset=>asset.state==='error');
  const perSet=pieces.pieces.length*Math.max(1,filled.length)+relaunched.length,total=perSet*adsets.length,many=`Son muchos anuncios juntos: ${perSet}. Hasta 20 por vez.`;
  // Por qué no se puede seguir en cada paso. Subir puede seguir mientras se escriben los textos.
  const blocked=[
    !fresh&&!relaunched.length?(source==='winners'?'Elegí al menos un ganador, o subí algo nuevo.':'Subí al menos una foto o un video.'):pieces.pieces.length+relaunched.length>LIMITS.ads?many:pieces.pieces.some(piece=>!piece.name.trim())?PROBLEM_TEXT.name:failedUpload?'Un archivo no se pudo subir. Probá de nuevo o quitalo.':'',
    textProblems.length?PROBLEM_TEXT[textProblems[0]]:perSet>LIMITS.ads?many:'',
    !adsets.length?'Elegí al menos un conjunto.':'',
    '',
  ];
  function go(target:number) {
    const stop=blocked.findIndex((reason,index)=>index<target&&reason);
    setTried(stop>=0);setStep(stop>=0?stop:target);if(target>0)loadWinners();
    top.current?.scrollIntoView({block:'start',behavior:'smooth'});
  }

  const update=(keys:string[],values:(row:Row)=>Partial<Row>)=>setRows(current=>current?.map(row=>keys.includes(row.key)?{...row,...values(row)}:row)||null);
  async function send(jobs:Job[]) {
    setRunning(true);
    // Si Meta no deja crear nada (falta un permiso o la cuenta está frenada), no se insiste con los demás.
    let blockedBy:Failure|null=null,made=false;
    for(const job of jobs){
      if(blockedBy){const reason=blockedBy;update(job.rows.map(row=>row.key),()=>({state:'failed',failure:reason}));continue;}
      let targets=job.rows;
      for(let tries=0;targets.length&&alive.current;tries++){
        const keys=targets.map(row=>row.key);
        update(keys,()=>({state:'creating',failure:null}));
        let answer:LaunchResult[]|null=null,failure:Failure|null=null;
        try {
          answer=(await call<{results:LaunchResult[]}>(LAUNCH_API,{method:'POST',headers:JSON_TYPE,body:JSON.stringify({targets:targets.map(({requestId,adsetId})=>({requestId,adsetId})),...job.draft})})).results;
        } catch(error) {
          // Si se cortó, volver a pedirlo con el mismo número no repite ningún anuncio.
          failure=failureOf(error);
        }
        made||=Boolean(answer?.some(item=>item.adId));
        if(!alive.current)return;
        const failureFor=(row:Row):Failure|null=>{const result=answer?.find(item=>item.adsetId===row.adsetId);return answer?(!result||result.error?{text:adLaunchError(result?.error),meta:result?.meta||null,code:result?.error||''}:null):failure;};
        const again=tries<10?targets.filter(row=>waitAndRetry(failureFor(row)?.code||'')):[];
        update(keys,row=>{
          const result=answer?.find(item=>item.adsetId===row.adsetId)||null,failed=failureFor(row);
          return again.some(item=>item.key===row.key)?{state:'waiting'}:failed?{state:'failed',failure:failed}:{state:result!.paused===true?'paused':'done',result,failure:null};
        });
        const failures=targets.map(failureFor);
        if(failures.every(item=>item&&stopsLaunch(item.code)&&!waitAndRetry(item.code)))blockedBy=failures[0];
        targets=again;
        if(targets.length){setPause(true);await wait(60_000);if(!alive.current)return;setPause(false);}
      }
    }
    // Lo que ya salió no puede volver como borrador: se crearía dos veces.
    if(made)forgetDraft();
    if(alive.current){setRunning(false);setReload(value=>value+1);}
  }
  const requestFor=(key:string)=>{const known=requests.current.get(key)||crypto.randomUUID();requests.current.set(key,known);return known;};
  const jobsFor=(keep:(key:string)=>boolean):Job[]=>[
    ...pieces.pieces.flatMap(piece=>{const names=versionNames(piece.name,filled.map(item=>item.label));return filled.map((version,index)=>({key:`${piece.key}:${version.key}`,draft:draftOf(piece,version,names[index])}));}),
    ...relaunched.map(ad=>({key:`ganador:${ad.adId}`,draft:{winner:ad.adId,format:ad.kind==='video'?'video':'image',main:null,vertical:null,name:relaunchName(ad.name,today),message:'',title:'',link:'',untouched} satisfies LaunchDraft})),
  ].map(job=>({draft:job.draft,rows:adsets.map((adsetId):Row=>{
    const adset=options!.adsets.find(item=>item.id===adsetId),key=`${job.key}:${adsetId}`;
    return {key,requestId:requestFor(key),adsetId,name:job.draft.name,adset:adset?`${adset.campaign} · ${adset.name}`:'',state:'waiting',result:null,failure:null};
  }).filter(row=>keep(row.key))})).filter(job=>job.rows.length);
  function create() {
    if(running||uploading)return;
    const jobs=jobsFor(()=>true);
    setRows(jobs.flatMap(job=>job.rows));top.current?.scrollIntoView({block:'start',behavior:'smooth'});
    void send(jobs);
  }
  // Los que Meta no confirmó no se repiten: podrían quedar dos veces.
  const retryable=rows?.filter(row=>row.state==='failed'&&row.failure?.code!=='not_confirmed').map(row=>row.key)||[];
  function another() {
    pieces.clear();requests.current.clear();setRows(null);setTexts(noTexts());setChosenWinners([]);setSource('upload');setTitleTouched(false);setProductKey('');setPrices([]);setChecked(null);setTried(false);setStep(0);
  }

  const head=<div className="p-head" ref={top}><div><div className="p-eyebrow">META ADS</div><h1 data-i18n-group="">Crear <em>anuncios</em></h1><p>Subís todo junto, revisás una vez y salen todos. Quedan pausados: no gastan hasta que los actives.</p></div></div>;
  if(loadFailure&&!options)return <>{head}<Refusal failure={loadFailure}/>{loadFailure.code==='meta_reconnect'?<a className="p-btn p-primary p-small" href="/api/integrations/meta/start?control=launch">Dar permiso en Meta</a>:<button type="button" className="p-btn p-small" onClick={()=>{setLoadFailure(null);setReload(value=>value+1);}}>Probar de nuevo</button>}</>;
  if(!options)return <>{head}<div className="p-card p-empty">Buscando tus campañas en Meta…</div></>;
  if(options.state!=='ready')return <>{head}<div className="p-notice p-pg-permission"><ShieldCheck aria-hidden="true"/><div><b>Falta un permiso de Meta</b><p>Meta te va a pedir permiso para crear anuncios y para ver tus páginas. Rentia no publica nada sola: cada anuncio lo creás vos.</p></div><a className="p-btn p-small p-primary" href="/api/integrations/meta/start?control=launch">Dar permiso en Meta</a></div></>;
  if(!options.adsets.length)return <>{head}<div className="p-card p-empty">No encontramos campañas donde sumar un anuncio que lleve a tu tienda. Creá una en Meta y volvé.</div></>;

  const history=options.launches.length>0&&<div className="p-card p-reveal p-lz-history"><span className="p-eyebrowS">ANUNCIOS CREADOS DESDE RENTIA</span><ul>{options.launches.map(item=><li key={item.id}><span><b>{item.name}</b><small className="p-sub">{item.actor} · {dateTimeLabel(item.at)}</small></span><a className="p-btn p-small" href={adsManagerAdUrl(item.accountId,item.adId)} target="_blank" rel="noreferrer">Ver en Meta<ExternalLink aria-hidden="true"/></a></li>)}</ul></div>;

  if(rows){
    const ended=rows.filter(row=>row.state==='paused'||row.state==='done'||row.state==='failed').length,made=rows.filter(row=>row.result),failed=rows.filter(row=>row.state==='failed').length;
    const count=(test:(result:LaunchResult)=>boolean)=>made.filter(row=>test(row.result!)).length;
    const active=count(result=>result.paused!==true),untracked=count(result=>result.tracked===false),noVertical=count(result=>!result.vertical),touched=count(result=>!result.untouched);
    return <>{head}<div className="p-card p-reveal p-lz-run">
      <h3 role="status">{running?(pause?'Meta pidió una pausa, seguimos en un minuto':'Creando en Meta… No cierres esta pantalla.'):failed===0?`Listo. Anuncios creados: ${made.length}`:made.length?`Anuncios creados: ${made.length}. Fallaron: ${failed}`:'No se creó ningún anuncio'}</h3>
      <div className="p-lz-bar" role="progressbar" aria-label="Anuncios creados" aria-valuemin={0} aria-valuemax={rows.length} aria-valuenow={ended}><i style={{width:`${ended/rows.length*100}%`}}/></div>
      <ul className="p-lz-rows">{rows.map(row=><li key={row.key}><span><b>{row.name}</b><small className="p-sub">{row.adset}</small>{row.failure&&<small className="p-warnText" role="alert"><span>{row.failure.text}</span>{row.failure.meta?.message&&<> <span>Respuesta de Meta:</span> <span>{row.failure.meta.message}</span></>}{row.failure.meta?.code&&<> <span>Código {row.failure.meta.code}</span></>}</small>}</span>
        {row.result?<a className="p-btn p-small" href={adsManagerAdUrl(options.account!.id,row.result.adId)} target="_blank" rel="noreferrer">Ver en Meta<ExternalLink aria-hidden="true"/></a>:null}
        <em className={row.state==='paused'?'p-pos':row.state==='failed'||row.state==='done'?'p-warnText':'p-sub'}>{row.failure?.code==='not_confirmed'?'Sin confirmar':ROW_STATE[row.state]}</em></li>)}</ul>
      {!running&&<>
        {made.length>0&&active===0&&<p className="p-sub">Meta los va a revisar igual. Activalos en Meta cuando quieras que empiecen a mostrarse.</p>}
        {active>0&&<p className="p-warnText" role="alert">No pudimos confirmar que hayan quedado pausados: {active}. Fijate ahora en Meta para que no gasten sin querer.</p>}
        {untracked>0&&<p className="p-warnText">Sin el seguimiento del link: {untracked}. Agregalo en Meta con el texto de la pestaña «UTMs y nombres».</p>}
        {noVertical>0&&<p className="p-warnText">Meta no aceptó la versión vertical: {noVertical}. Salieron solo con la del inicio.</p>}
        {touched>0&&<p className="p-warnText">Meta no dejó apagar sus retoques: {touched}. Podés apagarlos en Meta, dentro de cada anuncio.</p>}
        <div className="p-lz-actions">{retryable.length>0&&<button type="button" className="p-btn p-primary p-small" onClick={()=>void send(jobsFor(key=>retryable.includes(key)))}>Probar de nuevo los que fallaron</button>}{made.length===0&&<button type="button" className="p-btn p-small" onClick={()=>setRows(null)}>Volver a revisar</button>}<button type="button" className="p-btn p-small" onClick={another}>Crear más</button></div>
      </>}
    </div>{history}</>;
  }

  const wrong=(key:DraftProblem)=>tried&&textProblems.includes(key)&&<small className="p-neg" role="alert">{PROBLEM_TEXT[key]}</small>;
  const preview=<div className="p-lz-col p-lz-side"><AdPreview pieces={pieces} message={(texts.versions.find(item=>item.key===seen)||filled[0])?.message||''} title={texts.title} identity={identity}/></div>;
  const chosen=options.adsets.filter(item=>adsets.includes(item.id));
  const words=search.trim().toLowerCase(),shown=options.adsets.filter(item=>!words||`${item.campaign} ${item.name}`.toLowerCase().includes(words));
  const checks:LaunchCheck[]=step===3&&!checking&&checked?launchChecks({account:{id:options.account!.id,name:options.account!.name,status:checked.account},link:checked.state,ownTracking:/[?&]utm_/i.test(link),messages:filled.map(item=>item.message),title:texts.title,prices,product:fresh?product:null,repeated:relaunched.filter(ad=>chosen.some(item=>item.campaign===ad.campaign&&item.name===ad.adset)).length,adsets:chosen,money,
    ads:pieces.pieces.map(piece=>({feed:Boolean(piece.feed),vertical:Boolean(piece.vertical),small:[piece.feed,piece.vertical].some(key=>key&&pieces.assets[key].width>0&&pieces.assets[key].width<600)}))}):[];
  const hints=[fresh||relaunched.length?`Anuncios: ${perSet}`:'Arrastrá todo junto',fresh&&!textProblems.length?(filled.length>1?`Textos: ${filled.length}`:'Listo'):!fresh&&relaunched.length?'No hacen falta':'Los escribe Renti',adsets.length?`Conjuntos: ${adsets.length}`:'Tus campañas','Quedan pausados'];
  return <>
    {head}
    <ol className="p-lz-steps">{STEPS.map((name,index)=><li key={name}><button type="button" aria-current={step===index?'step':undefined} onClick={()=>go(index)}><b>{index<step&&!blocked[index]?<Check aria-hidden="true"/>:<i>{index+1}</i>}<span>{name}</span></b><small>{hints[index]}</small></button></li>)}</ol>
    {step===0&&<>
      {saved?.draft&&empty&&<div className="p-notice p-lz-draft"><FilePenLine aria-hidden="true"/><div><b>Tenés un borrador sin terminar</b><p>{`Guardado el ${dateTimeLabel(saved.draft.at)}`}</p></div><button type="button" className="p-btn p-small" onClick={forgetDraft}>Descartar</button><button type="button" className="p-btn p-small p-primary" disabled={resuming} onClick={()=>void resume(saved.draft!.data)}>{resuming?'Abriendo…':'Seguir con el borrador'}</button></div>}
      <div className="p-seg p-lz-source" role="group" aria-label="De dónde salen los anuncios">{([['upload','Subir nuevos'],['winners','Relanzar ganadores']] as const).map(([value,label])=><button key={value} type="button" aria-pressed={source===value} className={source===value?'p-on':''} onClick={()=>{setSource(value);if(value==='winners')loadWinners();}}>{label}{value==='winners'&&relaunched.length>0&&<i>{relaunched.length}</i>}{value==='upload'&&fresh&&<i>{pieces.pieces.length}</i>}</button>)}</div>
      {source==='upload'?<AdLauncherMedia pieces={pieces}/>:<section className="p-card p-reveal"><AdLauncherWinners winners={{state:Array.isArray(creatives)?'ready':creatives,ads:winners}} chosen={chosenWinners} full={pieces.pieces.length+relaunched.length>=LIMITS.ads} money={money} hasMargin={Boolean(margin&&margin>0)} onToggle={id=>setChosenWinners(current=>current.includes(id)?current.filter(item=>item!==id):[...current,id])} onRetry={()=>loadWinners(true)}/></section>}
    </>}
    {step===1&&(fresh?<div className="p-lz-grid"><AdLauncherTexts texts={texts} onTexts={setTexts} onTitle={()=>setTitleTouched(true)} products={products} productKey={productKey} onProduct={key=>void pickProduct(key)} winners={winners.map(ad=>ad.adId)}
      templates={saved?.templates||[]} onTemplates={templates=>setSaved(current=>current&&{...current,templates})} onUse={item=>fill(item.data)} onSave={saveTemplate} onSee={setSeen} wrong={wrong}/>{preview}</div>
      :<section className="p-card p-reveal"><h3>No hay nada que escribir</h3><p className="p-sub p-lz-lead">Los ganadores salen con su texto y su link originales.</p></section>)}
    {step===2&&<section className="p-card p-reveal"><h3>¿En qué campañas los sumamos?</h3><p className="p-sub p-lz-lead">Podés elegir varias. Usan el público y el presupuesto que ya tienen.</p>
      {options.adsets.length>8&&<span className="p-input p-lz-search"><input type="search" aria-label="Buscar campaña" placeholder="Buscar campaña" value={search} onChange={event=>setSearch(event.target.value)}/></span>}
      <ul className="p-lz-sets">{shown.map(item=>{const on=adsets.includes(item.id),profit=results[item.campaignId];return <li key={item.id}><label><input type="checkbox" checked={on} disabled={!on&&adsets.length>=LIMITS.adsets} onChange={()=>setAdsets(on?adsets.filter(id=>id!==item.id):[...adsets,item.id])}/>
        <span><b>{item.campaign}</b><small className="p-sub"><span>{item.name}</span>{item.dailyBudget?<> · <span>{money(item.dailyBudget)} por día</span></>:null}{!item.active&&<> · <span className="p-warnText">Pausado</span></>}</small></span>
        {profit!==undefined&&profit!==null&&<strong className={profit<0?'p-neg':'p-pos'}><small>{profit<0?'Pierde':'Deja'}</small> {money(Math.abs(profit))}</strong>}</label></li>;})}</ul>
      {!shown.length&&<p className="p-sub">No hay campañas con ese nombre.</p>}
      {Object.keys(results).length>0&&<small className="p-sub"><span>Ganancia estimada de toda la campaña en el período elegido arriba:</span> <span>{period}</span></small>}
      {options.hidden>0&&<small className="p-sub p-lz-lead">Conjuntos que no mostramos porque no aceptan un anuncio común: {options.hidden}.</small>}
    </section>}
    {step===3&&<div className="p-lz-grid"><div className="p-lz-col">
      <section className="p-card p-reveal"><h3>Revisión antes de crear</h3><p className="p-sub p-lz-lead">Lo que suele salir mal, visto antes de gastar.</p>
        {checking?<p className="p-sub" role="status">Revisando la cuenta y el link…</p>:<ul className="p-lz-checks">{checks.map(item=>{const Icon=ICONS[item.level];return <li key={item.key} className={`p-lz-${item.level}`}><Icon aria-hidden="true"/><span><b>{item.title}</b><small className="p-sub">{item.detail}</small></span>{item.step!==null&&item.level!=='ok'&&<button type="button" className="p-btn p-small" onClick={()=>go(item.step!)}>Cambiar</button>}</li>;})}</ul>}
      </section>
      {fresh&&<section className="p-card p-reveal p-lz-toggle"><span><b id="p-lz-retouch">Dejar que Meta retoque tus anuncios</b><small className="p-sub">{untouched?'Apagado: le pedimos a Meta que no les agregue música, textos ni fondos.':'Prendido: Meta puede agregarles música, textos o fondos.'}</small></span><button type="button" role="switch" aria-checked={!untouched} aria-labelledby="p-lz-retouch" className={`p-switch${untouched?'':' p-on'}`} onClick={()=>setUntouched(value=>!value)}/></section>}
    </div><div className="p-lz-col p-lz-side"><section className="p-card p-reveal"><h3>Tus números</h3>
      <dl className="p-lz-facts">
        {fresh&&<div><dt>Podés pagar por venta hasta</dt><dd className={product?.maxPerSale===0?'p-neg':''}>{!product?'Elegí un producto':product.maxPerSale===null?(product.missingCost?'Falta cargar su costo':`Sin ventas en ${DAYS} días`):product.maxPerSale===0?'No deja margen':money(product.maxPerSale)}</dd></div>}
        {fresh&&product?.minRoas&&<div><dt>ROAS mínimo para no perder</dt><dd>{product.minRoas.toFixed(2).replace('.',',')}x</dd></div>}
        <div><dt>Anuncios por conjunto</dt><dd>{perSet}</dd></div>
        <div><dt>Conjuntos</dt><dd>{adsets.length}</dd></div>
        <div><dt>Cómo se crean</dt><dd className="p-warnText">Pausados, sin gastar</dd></div>
      </dl>
      {fresh&&product&&product.maxPerSale!==null&&<small className="p-sub">Con tus ventas de los últimos {DAYS} días y una unidad por venta.</small>}
      <Refusal failure={identityFailure}/>
      <button type="button" className="p-btn p-primary p-lz-create" disabled={uploading||failedUpload||Boolean(identityFailure)} onClick={create}>{uploading?'Esperando los archivos…':total===1?'Crear 1 anuncio pausado':`Crear ${total} anuncios pausados`}</button>
      {failedUpload&&<p className="p-neg p-lz-notice" role="alert">Un archivo no se pudo subir. Probá de nuevo o quitalo.</p>}
    </section></div></div>}
    {step<3&&<div className="p-lz-next">{step>0&&<button type="button" className="p-btn" onClick={()=>go(step-1)}>Volver</button>}<p className={tried&&blocked[step]?'p-neg':'p-sub'} role={tried&&blocked[step]?'alert':undefined}>{tried&&blocked[step]?blocked[step]:uploading?'Podés seguir mientras se suben los archivos.':!empty&&savedJson===workJson?'Borrador guardado':''}</p><button type="button" className="p-btn p-primary" onClick={()=>go(step+1)}>Seguir</button></div>}
    {step===3&&<div className="p-lz-next"><button type="button" className="p-btn" onClick={()=>go(2)}>Volver</button><p/></div>}
    {step===0&&history}
  </>;
}
