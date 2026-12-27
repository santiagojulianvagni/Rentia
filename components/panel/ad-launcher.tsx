'use client';

import { useEffect, useRef, useState } from 'react';
import { Check, ExternalLink, Image as ImageIcon, Images, Play, ShieldCheck, Upload } from 'lucide-react';
import type { AdRefusal } from '../../lib/ad-control';
import { adLaunchError, adsManagerAdUrl, draftProblems, fileProblem, launchProducts, LIMITS, nextChunk, PROBLEM_TEXT, suggestedAdName, type AdFormat, type DraftProblem, type LaunchDraft, type LaunchIdentity, type LaunchOptions, type LaunchProduct, type LibraryItem, type ProductSalesRow } from '../../lib/ad-launch';
import { argentinaDay, dateTimeLabel } from '../../lib/local-date';
import RpSelect from './rp-select';
import '../../app/panel/area-lanzador.css';

const DAYS=60,DAY=86_400_000;
const api='/api/ads/launch';
type Failure={text:string;meta:AdRefusal|null;code:string};
type Media={state:'none'|'busy'|'ready';label:string;name:string;preview:string;playable:boolean};
type Result={adId:string;accountId:string;paused:boolean|null;tracked:boolean|null};
const NO_MEDIA:Media={state:'none',label:'',name:'',preview:'',playable:false};
const emptyDraft=():LaunchDraft=>({adsetId:'',format:'image',imageHash:'',videoId:'',name:'',message:'',title:'',link:''});
class LaunchFailure extends Error { failure:Failure;constructor(failure:Failure){super(failure.text);this.failure=failure;} }
const failureOf=(error:unknown):Failure=>error instanceof LaunchFailure?error.failure:{text:'Se cortó la conexión. Probá de nuevo.',meta:null,code:''};

async function call<T>(url:string,init?:RequestInit):Promise<T> {
  const response=await fetch(url,{cache:'no-store',...init});
  const result=await response.json().catch(()=>({})) as T&{error?:string;meta?:AdRefusal};
  if(!response.ok)throw new LaunchFailure({text:adLaunchError(result.error),meta:result.meta||null,code:result.error||''});
  return result;
}
const wait=(ms:number)=>new Promise(resolve=>setTimeout(resolve,ms));

// Una foto muy pesada se achica en el navegador antes de subirla.
async function lighter(file:File):Promise<Blob> {
  if(file.size<=LIMITS.imageBytes)return file;
  const bitmap=await createImageBitmap(file),scale=Math.min(1,2048/Math.max(bitmap.width,bitmap.height));
  const canvas=document.createElement('canvas');canvas.width=Math.round(bitmap.width*scale);canvas.height=Math.round(bitmap.height*scale);
  canvas.getContext('2d')!.drawImage(bitmap,0,0,canvas.width,canvas.height);
  return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(new Error('image')),'image/jpeg',.9));
}

function Refusal({failure}:{failure:Failure|null}) {
  if(!failure)return null;
  return <div className="p-note p-warn p-lz-fail" role="alert"><b>{failure.text}</b>{failure.meta&&(failure.meta.message||failure.meta.code)&&<small>{failure.meta.message&&<><span>Respuesta de Meta:</span> <span>{failure.meta.message}</span> </>}{failure.meta.code&&<span>Código {failure.meta.code}</span>}</small>}</div>;
}

// Crear un anuncio de Meta dentro de un conjunto que ya existe. Siempre queda pausado.
export default function AdLauncher({money}:{money:(value:number)=>string}) {
  const [options,setOptions]=useState<LaunchOptions|null>(null);
  const [loadFailure,setLoadFailure]=useState<Failure|null>(null);
  const [products,setProducts]=useState<LaunchProduct[]>([]);
  const [productKey,setProductKey]=useState('');
  const [draft,setDraft]=useState(emptyDraft);
  const [touched,setTouched]=useState({title:false,name:false});
  const [identity,setIdentity]=useState<LaunchIdentity|null>(null);
  const [media,setMedia]=useState<Media>(NO_MEDIA);
  const [library,setLibrary]=useState<LibraryItem[]|'loading'|null>(null);
  const [problems,setProblems]=useState<DraftProblem[]>([]);
  const [failure,setFailure]=useState<Failure|null>(null);
  const [mediaFailure,setMediaFailure]=useState<Failure|null>(null);
  const [creating,setCreating]=useState(false);
  const [result,setResult]=useState<Result|null>(null);
  const [requestId,setRequestId]=useState(()=>crypto.randomUUID());
  const [reload,setReload]=useState(0);
  const run=useRef(0),picker=useRef<HTMLInputElement>(null);

  useEffect(()=>{
    let alive=true;
    call<LaunchOptions>(api).then(data=>{if(alive){setOptions(data);setLoadFailure(null);}}).catch(error=>{if(alive)setLoadFailure(failureOf(error));});
    return ()=>{alive=false;};
  },[reload]);
  useEffect(()=>{
    let alive=true;
    const today=Date.parse(`${argentinaDay(new Date().toISOString())}T00:00:00Z`),iso=(value:number)=>new Date(value).toISOString().slice(0,10);
    fetch(`/api/products/analytics?start=${iso(today-DAYS*DAY)}&end=${iso(today-DAY)}`,{cache:'no-store'}).then(response=>response.ok?response.json():null)
      .then((data:{products?:ProductSalesRow[]}|null)=>{if(alive)setProducts(launchProducts(data?.products||[],DAYS).slice(0,100));}).catch(()=>undefined);
    return ()=>{alive=false;};
  },[]);
  // La página con la que se publica depende del conjunto elegido.
  useEffect(()=>{
    let alive=true;
    if(draft.adsetId)call<LaunchIdentity>(`${api}?adset=${draft.adsetId}`).then(data=>{if(alive)setIdentity(data);}).catch(error=>{if(alive){setIdentity(null);setFailure(failureOf(error));}});
    return ()=>{alive=false;};
  },[draft.adsetId]);
  useEffect(()=>()=>{run.current++;},[]);
  useEffect(()=>()=>{if(media.preview.startsWith('blob:'))URL.revokeObjectURL(media.preview);},[media.preview]);

  const product=products.find(item=>item.key===productKey)||null;
  const today=argentinaDay(new Date().toISOString());
  const change=(values:Partial<LaunchDraft>)=>{
    setProblems([]);setFailure(null);
    setDraft(current=>{const next={...current,...values};return touched.name||'name' in values?next:{...next,name:next.title?suggestedAdName(product?.name||next.title,next.format,today):''};});
  };
  async function pickProduct(key:string) {
    setProductKey(key);
    const next=products.find(item=>item.key===key);
    if(!next)return;
    change({link:'',...(touched.title?{}:{title:next.name.slice(0,LIMITS.title)}),...(touched.name?{}:{name:suggestedAdName(next.name,draft.format,today)})});
    if(next.provider!=='tiendanube')return;
    const found=await call<{link:string}>(`${api}/link?product=${encodeURIComponent(next.id)}`).catch(()=>({link:''}));
    // Si mientras tanto escribió un link, vale el suyo.
    if(found.link)setDraft(current=>current.link?current:{...current,link:found.link});
  }

  async function upload(file:File|undefined) {
    if(!file)return;
    const mine=++run.current,current=()=>run.current===mine;
    setLibrary(null);setMediaFailure(null);
    const problem=fileProblem(file.type,file.size);
    if(problem){setMediaFailure({text:problem,meta:null,code:''});return;}
    const format:AdFormat=file.type.startsWith('video/')?'video':'image';
    const step=(label:string)=>{if(current())setMedia(value=>({...value,label}));};
    change({format,imageHash:'',videoId:''});
    setMedia({state:'busy',label:'Subiendo…',name:file.name,preview:URL.createObjectURL(file),playable:true});
    try {
      if(format==='image'){
        const {hash}=await call<{hash:string}>(`${api}/media?step=image`,{method:'POST',body:await lighter(file)});
        if(!current())return;
        change({imageHash:hash});
      } else {
        const started=await call<{session:string;videoId:string;start:number;end:number}>(`${api}/media?step=start&size=${file.size}`,{method:'POST'});
        let {start,end}=started;
        for(let chunk=nextChunk(start,end,file.size);chunk;chunk=nextChunk(start,end,file.size)){
          if(!current())return;
          const sent=await call<{start:number;end:number}>(`${api}/media?step=chunk&session=${started.session}&start=${chunk.start}`,{method:'POST',body:file.slice(chunk.start,chunk.end)});
          if(!(sent.start>start))throw new LaunchFailure({text:'Meta no recibió bien el video. Subilo en Meta y elegilo desde tu biblioteca.',meta:null,code:''});
          ({start,end}=sent);
          step(`Subiendo… ${Math.min(100,Math.round(start/file.size*100))} %`);
        }
        await call(`${api}/media?step=finish&session=${started.session}&title=${encodeURIComponent(file.name.slice(0,100))}`,{method:'POST'});
        step('Meta está preparando el video…');
        for(let tries=0;;tries++){
          const {status}=await call<{status:string}>(`${api}/media?video=${started.videoId}`);
          if(!current())return;
          if(status==='ready')break;
          if(status==='error')throw new LaunchFailure({text:adLaunchError('video_failed'),meta:null,code:''});
          if(tries>=75)throw new LaunchFailure({text:'Meta sigue preparando el video. En unos minutos lo vas a encontrar en tu biblioteca.',meta:null,code:''});
          await wait(4000);
        }
        change({videoId:started.videoId});
      }
      setMedia(value=>({...value,state:'ready',label:''}));
    } catch(error) { if(current()){setMedia(NO_MEDIA);setMediaFailure(failureOf(error));} }
  }
  async function openLibrary() {
    if(library){setLibrary(null);return;}
    setLibrary('loading');setMediaFailure(null);
    try { setLibrary((await call<{items:LibraryItem[]}>(`${api}/media`)).items); }
    catch(error) { setLibrary(null);setMediaFailure(failureOf(error)); }
  }
  function choose(item:LibraryItem) {
    run.current++;
    setLibrary(null);
    setMedia({state:'ready',label:'',name:item.name,preview:item.picture,playable:false});
    change({format:item.kind,imageHash:item.kind==='image'?item.id:'',videoId:item.kind==='video'?item.id:''});
  }

  async function create() {
    if(creating)return;
    const missing=draftProblems(draft);
    setProblems(missing);setFailure(null);
    if(missing.length)return;
    setCreating(true);
    try { setResult(await call<Result>(api,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({requestId,...draft})}));setReload(value=>value+1); }
    catch(error) { setFailure(error instanceof LaunchFailure?error.failure:{text:adLaunchError('not_confirmed'),meta:null,code:'not_confirmed'}); }
    setCreating(false);
  }
  function another() {
    run.current++;
    setRequestId(crypto.randomUUID());setResult(null);setFailure(null);setMediaFailure(null);setMedia(NO_MEDIA);setProductKey('');setTouched({title:false,name:false});
    setDraft({...emptyDraft(),adsetId:draft.adsetId});
  }

  const head=<div className="p-head"><div><div className="p-eyebrow">META ADS</div><h1 data-i18n-group="">Crear un <em>anuncio</em></h1><p>Se suma a una campaña que ya tenés y queda pausado: no gasta nada hasta que lo actives.</p></div></div>;
  if(loadFailure)return <>{head}<Refusal failure={loadFailure}/>{loadFailure.code==='meta_reconnect'?<a className="p-btn p-primary p-small" href="/api/integrations/meta/start?control=launch">Dar permiso en Meta</a>:<button type="button" className="p-btn p-small" onClick={()=>{setLoadFailure(null);setReload(value=>value+1);}}>Probar de nuevo</button>}</>;
  if(!options)return <>{head}<div className="p-card p-empty">Buscando tus campañas en Meta…</div></>;
  if(options.state!=='ready')return <>{head}<div className="p-notice p-pg-permission"><ShieldCheck aria-hidden="true"/><div><b>Falta un permiso de Meta</b><p>Meta te va a pedir permiso para crear anuncios y para ver tus páginas. Rentia no publica nada sola: cada anuncio lo creás vos.</p></div><a className="p-btn p-small p-primary" href="/api/integrations/meta/start?control=launch">Dar permiso en Meta</a></div></>;

  const history=options.launches.length>0&&<div className="p-card p-reveal p-lz-history"><span className="p-eyebrowS">ANUNCIOS CREADOS DESDE RENTIA</span><ul>{options.launches.map(item=><li key={item.id}><span><b>{item.name}</b><small className="p-sub">{item.actor} · {dateTimeLabel(item.at)}</small></span><a className="p-btn p-small" href={adsManagerAdUrl(item.accountId,item.adId)} target="_blank" rel="noreferrer">Ver en Meta<ExternalLink aria-hidden="true"/></a></li>)}</ul></div>;
  if(result)return <>{head}<div className="p-card p-reveal p-lz-done" role="status">
    <Check aria-hidden="true"/>
    <div><h3>{result.paused===true?'Listo: tu anuncio quedó pausado en Meta':'Tu anuncio se creó en Meta'}</h3>
      <p>{result.paused===true?'Meta lo va a revisar igual. Miralo ahí y activalo cuando quieras que empiece a mostrarse.':'No pudimos confirmar que haya quedado pausado. Fijate ahora en Meta para que no gaste sin querer.'}</p>
      {result.tracked===false&&<p className="p-warnText">Meta no guardó el seguimiento del link. Agregalo en Meta con el texto de la pestaña «UTMs y nombres».</p>}
      <div className="p-lz-actions"><a className="p-btn p-primary p-small" href={adsManagerAdUrl(result.accountId,result.adId)} target="_blank" rel="noreferrer">Verlo en Meta<ExternalLink aria-hidden="true"/></a><button type="button" className="p-btn p-small" onClick={another}>Crear otro</button></div>
    </div></div>{history}</>;
  if(!options.adsets.length)return <>{head}<div className="p-card p-empty">No encontramos campañas donde sumar un anuncio que lleve a tu tienda. Creá una en Meta y volvé.</div></>;

  const adset=options.adsets.find(item=>item.id===draft.adsetId);
  const wrong=(key:DraftProblem)=>problems.includes(key)&&<small className="p-neg" role="alert">{PROBLEM_TEXT[key]}</small>;
  const unsure=failure?.code==='not_confirmed';
  return <>
    {head}
    <div className="p-lz-grid">
      <div className="p-lz-col">
        <section className="p-card p-reveal"><h3><span className="p-lz-n">1</span>Dónde va</h3>
          <div className="p-field"><span className="p-fieldLabel">Campaña y conjunto</span><span className="p-input"><RpSelect value={draft.adsetId} aria-label="Campaña y conjunto" onChange={event=>{setIdentity(null);change({adsetId:event.target.value});}}><option value="">Elegí uno</option>{options.adsets.map(item=><option key={item.id} value={item.id}>{`${item.campaign} · ${item.name}${item.active?'':' (pausado)'}`}</option>)}</RpSelect></span>{wrong('adset')}
            {adset&&<small className="p-sub">{adset.active?'Usa el público y el presupuesto que ya tiene':'Está pausado: para que el anuncio se muestre vas a tener que activar también la campaña o el conjunto'}{adset.active&&adset.dailyBudget?` (${money(adset.dailyBudget)} por día)`:''}.</small>}
            {options.hidden>0&&<small className="p-sub">Conjuntos que no mostramos porque no aceptan un anuncio común: {options.hidden}.</small>}
          </div>
        </section>
        <section className="p-card p-reveal"><h3><span className="p-lz-n">2</span>Foto o video</h3>
          <input ref={picker} type="file" accept="image/jpeg,image/png,video/mp4,video/quicktime" hidden onChange={event=>{const file=event.target.files?.[0];event.target.value='';void upload(file);}}/>
          <div className="p-lz-drop" onDragOver={event=>event.preventDefault()} onDrop={event=>{event.preventDefault();void upload(event.dataTransfer.files[0]);}}>
            {media.state==='none'?<p className="p-sub">Foto JPG o PNG, o video MP4 o MOV de hasta 300 MB.</p>:<p><b>{media.name}</b><small className={media.state==='ready'?'p-pos':'p-sub'} role="status">{media.state==='ready'?'Listo':media.label}</small></p>}
            <div className="p-lz-actions"><button type="button" className="p-btn p-small" onClick={()=>picker.current?.click()}><Upload aria-hidden="true"/>{media.state==='none'?'Subir':'Cambiar'}</button><button type="button" className="p-btn p-small" aria-expanded={Boolean(library)} onClick={()=>void openLibrary()}><Images aria-hidden="true"/>Elegir de Meta</button></div>
          </div>
          {wrong('media')}<Refusal failure={mediaFailure}/>
          {library==='loading'?<p className="p-sub">Buscando tus fotos y videos…</p>:library&&(library.length?<ul className="p-lz-library">{library.map(item=><li key={`${item.kind}:${item.id}`}><button type="button" onClick={()=>choose(item)} title={item.name}><span className="p-lz-thumb">{item.picture?<img src={item.picture} alt="" loading="lazy" referrerPolicy="no-referrer"/>:<ImageIcon aria-hidden="true"/>}{item.kind==='video'&&<Play aria-hidden="true"/>}</span><small>{item.name}</small></button></li>)}</ul>:<p className="p-sub">Todavía no hay fotos ni videos en tu cuenta de Meta.</p>)}
        </section>
        <section className="p-card p-reveal"><h3><span className="p-lz-n">3</span>Producto y textos</h3>
          {products.length>0&&<div className="p-field"><span className="p-fieldLabel">Producto de tu tienda</span><span className="p-input"><RpSelect value={productKey} aria-label="Producto de tu tienda" onChange={event=>void pickProduct(event.target.value)}><option value="">Otro (pego el link)</option>{products.map(item=><option key={item.key} value={item.key}>{item.name}</option>)}</RpSelect></span></div>}
          <label className="p-field"><span className="p-fieldLabel">Texto principal</span><textarea className="p-lz-text" rows={4} maxLength={LIMITS.message} value={draft.message} onChange={event=>change({message:event.target.value})}/>{wrong('message')}</label>
          <label className="p-field"><span className="p-fieldLabel">Título</span><span className="p-input"><input value={draft.title} maxLength={LIMITS.title} onChange={event=>{setTouched(value=>({...value,title:true}));change({title:event.target.value});}}/></span>{wrong('title')}</label>
          <label className="p-field"><span className="p-fieldLabel">Link al que lleva</span><span className="p-input"><input type="url" inputMode="url" value={draft.link} maxLength={LIMITS.link} placeholder="https://" onChange={event=>change({link:event.target.value})}/></span>{wrong('link')||<small className="p-sub">Le sumamos el seguimiento para que sepas qué ventas trae.</small>}</label>
          <label className="p-field"><span className="p-fieldLabel">Nombre del anuncio</span><span className="p-input"><input value={draft.name} maxLength={LIMITS.name} onChange={event=>{setTouched(value=>({...value,name:true}));change({name:event.target.value});}}/></span>{wrong('name')||<small className="p-sub">Solo lo ves vos.</small>}</label>
        </section>
      </div>
      <div className="p-lz-col p-lz-side">
        <section className="p-card p-reveal"><h3>Así se va a ver</h3>
          <div className="p-lz-ad"><p className="p-lz-page"><b translate={identity?.pageName?'no':undefined}>{identity?.pageName||'Tu página'}</b><small>Publicidad</small></p><p className="p-lz-copy" translate={draft.message?'no':undefined}>{draft.message||'Tu texto principal va acá.'}</p>
            <div className="p-lz-media">{media.preview?(draft.format==='video'&&media.playable?<video src={media.preview} controls muted playsInline/>:<img src={media.preview} alt="" referrerPolicy="no-referrer"/>):<ImageIcon aria-hidden="true"/>}</div>
            <p className="p-lz-foot"><b translate={draft.title?'no':undefined}>{draft.title||'Título'}</b><span>Comprar</span></p></div>
          <small className="p-sub"><span>Es una idea aproximada.</span> {identity&&<span>{identity.instagram?'Sale con tu página de Facebook y tu Instagram.':'Sale con tu página de Facebook.'}</span>}</small>
        </section>
        <section className="p-card p-reveal"><h3><span className="p-lz-n">4</span>Antes de crearlo</h3>
          <dl className="p-lz-facts">
            <div><dt>Podés pagar por venta hasta</dt><dd className={product?.maxPerSale===0?'p-neg':''}>{!product?'Elegí un producto':product.maxPerSale===null?(product.missingCost?'Falta cargar su costo':`Sin ventas en ${DAYS} días`):product.maxPerSale===0?'No deja margen':money(product.maxPerSale)}</dd></div>
            {product?.minRoas&&<div><dt>ROAS mínimo para no perder</dt><dd>{product.minRoas.toFixed(2).replace('.',',')}x</dd></div>}
            {product&&<div><dt>Stock</dt><dd className={product.stock===0?'p-neg':product.stockDays!==null&&product.stockDays<15?'p-warnText':''}>{product.stock===null?'Sin control de stock':product.stock===0?'Sin stock':product.stockDays===null?`${product.stock} unidades`:`Alcanza para ${product.stockDays} días`}</dd></div>}
            <div><dt>Cómo se crea</dt><dd className="p-warnText">Pausado, sin gastar</dd></div>
          </dl>
          {product&&product.maxPerSale!==null&&<small className="p-sub">Con tus ventas de los últimos {DAYS} días y una unidad por venta.</small>}
          <Refusal failure={failure}/>
          {problems.length>0&&<p className="p-neg p-lz-missing" role="alert"><span>Falta completar algo.</span> <span>{PROBLEM_TEXT[problems[0]]}</span></p>}
          {unsure?<button type="button" className="p-btn" onClick={another}>Empezar otro anuncio</button>:<button type="button" className="p-btn p-primary p-lz-create" disabled={creating||media.state==='busy'} onClick={()=>void create()}>{creating?'Creando en Meta…':media.state==='busy'?'Esperando el archivo…':'Crear anuncio pausado'}</button>}
        </section>
      </div>
    </div>
    {history}
  </>;
}
