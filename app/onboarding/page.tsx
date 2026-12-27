'use client';

import { useAuth, useClerk, useUser } from '@clerk/nextjs';
import { FormEvent, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, BadgeCheck, CalendarDays, Check, Cpu, Dumbbell, Home, Loader2, Lock, Megaphone, Package, Shirt, ShieldCheck, Sparkles, Store, Wallet, Zap, type LucideIcon } from 'lucide-react';
import { onboardingRequest, OnboardingRequestError } from '../../lib/onboarding-request';
import { BUSINESS_CATEGORIES, GOAL_SECTION, MAIN_GOALS, MONTHLY_ORDERS, missingStoreFields, SUGGESTED_PLAN, TAX_CONDITIONS, validCuitDigits } from '../../lib/business-profile';
import SignedOutCard, { StatusCard } from '../../components/signed-out-card';
import { Mascot } from '../../components/panel/mascot';
import { NEXT_KEY } from '../../lib/after-onboarding';

type Step='checking'|'store'|'channels'|'connections'|'done'|'install';
type Channel='tiendanube'|'shopify'|'mercadolibre';
type Ad='meta'|'google'|'tiktok';
type BootstrapResult={organizationId:string;needsChannels?:boolean;error?:string};
type CuitState={status:'idle'|'checking'|'invalid'|'not_found'|'unavailable'|'off'}|{status:'ok';name:string;condition:string|null};

const CATEGORY_ICONS:Record<string,LucideIcon>={indumentaria:Shirt,cosmetica:Sparkles,suplementos:Dumbbell,hogar:Home,electronica:Cpu,otro:Package};
const GOAL_ICONS:Record<string,LucideIcon>={ganancia:Wallet,publicidad:Megaphone,costos:Package,planificar:CalendarDays};
const CHANNELS:{id:Channel;label:string;logo:string;text:string}[]=[
  {id:'tiendanube',label:'Tiendanube',logo:'/brands/tiendanube-icon.png',text:'Ventas, productos y stock'},
  {id:'shopify',label:'Shopify',logo:'/brands/shopify.svg',text:'Ventas, productos y costos'},
  {id:'mercadolibre',label:'Mercado Libre',logo:'/brands/mercado-libre-icon.png',text:'Ventas, cargos y publicidad'},
];
const ADS:{id:Ad;label:string;logo:string}[]=[
  {id:'meta',label:'Meta Ads',logo:'/brands/meta.png'},
  {id:'google',label:'Google Ads',logo:'/brands/google-ads.png'},
  {id:'tiktok',label:'TikTok Ads',logo:'/brands/tiktok.png'},
];
const RAIL:[Exclude<Step,'checking'|'install'>,string,string][]=[['store','Tu negocio','Rubro y tamaño'],['channels','Tus canales','Dónde vendés'],['connections','Conectá','En 1 minuto'],['done','Listo','Tu panel, armado']];
const formatCuit=(digits:string)=>digits.length>10?`${digits.slice(0,2)}-${digits.slice(2,10)}-${digits.slice(10)}`:digits;
const conditionLabel=(id:string|null)=>TAX_CONDITIONS.find(([value])=>value===id)?.[1]||'';

// Pedidos que el servidor rechaza a propósito: se explican en vez de mostrar un error genérico.
function bootstrapProblem(reason:unknown) {
  if (!(reason instanceof OnboardingRequestError)) return null;
  if (reason.code==='store_already_linked') return 'Tu email ya es de una tienda en Rentia. Pedile a quien la administra que te invite, o escribinos a hola@rentiaapp.com.';
  if (reason.code==='too_many_requests') return 'Hiciste muchos intentos seguidos. Esperá unos minutos y volvé a intentarlo.';
  if (reason.code==='terms_required') return 'Para seguir, aceptá los Términos y condiciones y la Política de privacidad.';
  return null;
}

export default function Onboarding() {
  // A new account's session can be pending until it has an organization;
  // onboarding is where that organization is created, so it counts as signed in.
  const {isLoaded,isSignedIn}=useAuth({treatPendingAsSignedOut:false});
  const {setActive}=useClerk();
  const {user}=useUser();
  const [step,setStep]=useState<Step>('checking');
  const [name,setName]=useState('');
  const [store,setStore]=useState('');
  const [phone,setPhone]=useState('');
  const [category,setCategory]=useState('');
  const [categoryDetail,setCategoryDetail]=useState('');
  // La barra arranca en "Hasta 100" y ese valor ya cuenta como elegido.
  const [monthlyOrders,setMonthlyOrders]=useState<string>(MONTHLY_ORDERS[0][0]);
  // Lo que falta completar, uno por uno, para que "Continuar" siempre diga qué hacer.
  const [missing,setMissing]=useState<string[]>([]);
  const [taxCondition,setTaxCondition]=useState('');
  const [goal,setGoal]=useState('');
  const [acceptTerms,setAcceptTerms]=useState(false);
  const [cuit,setCuit]=useState('');
  const [cuitState,setCuitState]=useState<CuitState>({status:'idle'});
  const cuitRequest=useRef(0);
  // El panel abre en lo que la persona dijo que más le importa.
  // Después del ingreso directo desde Shopify, sigue a la pantalla que se pidió (por ejemplo, Integraciones).
  const landing=()=>{ const next=window.sessionStorage.getItem(NEXT_KEY); if(next){ window.sessionStorage.removeItem(NEXT_KEY); if(/^\/panel(\?|$)/.test(next)) return next; } return `/panel?section=${GOAL_SECTION[goal]||'resumen'}`; };
  const [channels,setChannels]=useState<Channel[]>(['tiendanube']);
  const [ads,setAds]=useState<Ad[]>([]);
  const [saving,setSaving]=useState(false);
  const [error,setError]=useState('');
  const [attempt,setAttempt]=useState(0);
  const [signedOut,setSignedOut]=useState(false);
  const bootstrap=useRef<{attempt:number;promise:Promise<BootstrapResult>}|null>(null);
  // Mercado Libre can be connected once its app credentials are configured.
  const [meliAvailable,setMeliAvailable]=useState(false);
  const [shopifyInstallUrl,setShopifyInstallUrl]=useState<string|null>(null);
  // Google Ads y TikTok Ads se muestran solo si ya están abiertos para esta tienda.
  const [adsOpen,setAdsOpen]=useState<Record<Ad,boolean>>({meta:true,google:false,tiktok:false});
  useEffect(()=>{
    if(step!=='channels'&&step!=='connections')return;
    const status=(path:string)=>fetch(path,{cache:'no-store'}).then(response=>response.ok?response.json() as Promise<{available?:boolean}>:null).then(data=>Boolean(data?.available)).catch(()=>false);
    void Promise.all([status('/api/integrations/google/status'),status('/api/integrations/tiktok/status')]).then(([google,tiktok])=>setAdsOpen({meta:true,google,tiktok}));
    if(step!=='connections')return;
    if(channels.includes('shopify'))fetch('/api/integrations/shopify/status',{cache:'no-store'}).then(response=>response.ok?response.json() as Promise<{installUrl?:string|null}>:null).then(data=>setShopifyInstallUrl(data?.installUrl||null)).catch(()=>undefined);
    if(channels.includes('mercadolibre'))void status('/api/sync/mercadolibre').then(setMeliAvailable);
  },[step,channels]);

  // Si instaló Rentia desde la tienda de apps de Tiendanube o Shopify, el nombre de esa tienda completa el formulario.
  const [installStore,setInstallStore]=useState<string|null>(null);
  const [installProvider,setInstallProvider]=useState<'tiendanube'|'shopify'>('tiendanube');
  const installLabel=installProvider==='shopify'?'Shopify':'Tiendanube';
  useEffect(()=>{
    fetch('/api/integrations/tiendanube/claim',{cache:'no-store'}).then(response=>response.ok?response.json() as Promise<{pending?:boolean;storeName?:string|null;provider?:string}>:null)
      .then(data=>{ if(data?.pending){ setInstallStore(data.storeName||''); if(data.provider==='shopify') setInstallProvider('shopify'); if(data.storeName) setStore(current=>current||(data.storeName!.charAt(0).toLocaleUpperCase('es-AR')+data.storeName!.slice(1))); } }).catch(()=>undefined);
  },[]);

  // Una tienda que quedó en espera nunca se conecta sola: la persona ve cuál es y confirma con un
  // botón (alguien podría haber dejado su tienda en espera en este navegador con un link).
  // Devuelve true si se muestra la confirmación.
  const [installChoice,setInstallChoice]=useState<{needsChannels?:boolean;storeName:string;provider:'tiendanube'|'shopify'}|null>(null);
  const [installError,setInstallError]=useState('');
  async function finishInstall(needsChannels?:boolean) {
    const pending=await fetch('/api/integrations/tiendanube/claim',{cache:'no-store'}).then(response=>response.ok?response.json() as Promise<{pending?:boolean;storeName?:string|null;provider?:string}>:null).catch(()=>null);
    if (!pending?.pending) return false;
    setInstallChoice({needsChannels,storeName:pending.storeName||'',provider:pending.provider==='shopify'?'shopify':'tiendanube'});
    setStep('install');
    return true;
  }
  async function confirmInstall() {
    if (saving||!installChoice) return;setSaving(true);setInstallError('');
    try {
      const result=await onboardingRequest<{claimed:boolean;automatic?:boolean;reason?:string;provider?:string}>('/api/integrations/tiendanube/claim',{});
      if (result.claimed) {
        const provider=result.provider==='shopify'?'shopify':'tiendanube';
        if (installChoice.needsChannels&&provider==='tiendanube') await onboardingRequest('/api/settings',{type:'channels',channels:['tiendanube']}).catch(()=>undefined);
        window.location.assign(`/panel?section=integraciones&connected=${provider}${result.automatic?'':'&automation=pending'}`);
        return;
      }
      if (result.reason==='store_already_connected') { window.location.assign('/panel?section=integraciones&error=store_already_connected'); return; }
      continueWithoutInstall();
    } catch { setInstallError('No pudimos conectar la tienda. Revisá tu conexión y volvé a intentarlo.'); }
    finally { setSaving(false); }
  }
  // "Ahora no": se descarta la tienda en espera y sigue el onboarding normal.
  async function skipInstall() {
    if (saving) return;setSaving(true);
    await fetch('/api/integrations/tiendanube/claim',{method:'DELETE'}).catch(()=>undefined);
    setSaving(false);
    continueWithoutInstall();
  }
  function continueWithoutInstall() {
    setInstallStore(null);
    if (installChoice?.needsChannels) { setInstallChoice(null); setStep('channels'); return; }
    window.location.assign(landing());
  }

  async function activateStore(data:BootstrapResult) {
    if (!data.organizationId) throw new Error('missing_organization');
    await setActive({organization:data.organizationId});
  }

  useEffect(()=>{
    if (!isLoaded) return;
    // Después de volver de Google la sesión puede tardar un instante en activarse: esperamos
    // antes de dar por cerrada la sesión, y no redirigimos solos para no rebotar entre páginas.
    if (!isSignedIn) { const timer=window.setTimeout(()=>setSignedOut(true),3000); return ()=>window.clearTimeout(timer); }
    let cancelled=false;
    queueMicrotask(()=>{ if(!cancelled) setError(''); });
    // Reuse the first request across effect replays instead of creating a
    // second organization during registration or legacy-account migration.
    if (!bootstrap.current||bootstrap.current.attempt!==attempt) bootstrap.current={attempt,promise:onboardingRequest<BootstrapResult>('/api/account/bootstrap',{})};
    bootstrap.current.promise.then(async data=>{
      if (cancelled) return;
      if (!data.organizationId) throw new Error('missing_organization');
      await setActive({organization:data.organizationId});
      if (cancelled) return;
      if (await finishInstall(data.needsChannels)) return;
      if (data.needsChannels) {setStep('channels');return;}
      window.location.assign(landing());
    }).catch(reason=>{
      if (cancelled) return;
      if (reason instanceof OnboardingRequestError&&reason.status===409&&reason.code==='store_required') {setName(current=>current||user?.fullName||'');setStep('store');return;}
      if (reason instanceof OnboardingRequestError&&reason.status===401) {setError('Tu sesión todavía no está lista. Tocá Reintentar o volvé a ingresar.');return;}
      setError(bootstrapProblem(reason)||'Hubo un problema al crear tu espacio de trabajo.');
    });
    return ()=>{cancelled=true;};
  },[isLoaded,isSignedIn,setActive,user?.fullName,attempt]);

  // El CUIT es opcional. Con los 11 números se consulta en ARCA y, si responde, completa la condición fiscal.
  function typeCuit(value:string) {
    const digits=value.replace(/\D/g,'').slice(0,11);
    if (digits===cuit) return;
    // La condición que trajo ARCA era de otro CUIT: se vuelve a elegir.
    if (cuitState.status==='ok'&&cuitState.condition) setTaxCondition('');
    setCuit(digits);
    const request=++cuitRequest.current;
    if (digits.length<11) { setCuitState({status:'idle'}); return; }
    if (!validCuitDigits(digits)) { setCuitState({status:'invalid'}); return; }
    setCuitState({status:'checking'});
    onboardingRequest<{status:string;name?:string;condition?:string|null}>('/api/account/cuit',{cuit:digits}).then(result=>{
      if (request!==cuitRequest.current) return;
      if (result.status==='ok'&&result.name) {
        setCuitState({status:'ok',name:result.name,condition:result.condition||null});
        if (result.condition) setTaxCondition(result.condition);
      } else setCuitState({status:result.status==='not_found'?'not_found':result.status==='invalid'?'invalid':result.status==='off'?'off':'unavailable'});
    }).catch(()=>{ if (request===cuitRequest.current) setCuitState({status:'unavailable'}); });
  }

  async function createStore(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();if (saving) return;
    const pending=missingStoreFields({name,store,category,monthlyOrders,taxCondition,acceptTerms});
    setMissing(pending);setError('');
    if (pending.length) return;
    setSaving(true);
    const phoneDigits=phone.trim().replace(/^\+54/,'').replace(/\D/g,'');
    try {
      if (cuit&&!validCuitDigits(cuit)) {setError('Revisá el CUIT o dejalo vacío: tiene que tener 11 números válidos.');return;}
      if (phoneDigits&&(phoneDigits.length<6||phoneDigits.length>13)) {setError('Revisá el celular: ingresá entre 6 y 13 números, sin el código +54.');return;}
      const data=await onboardingRequest<BootstrapResult>('/api/account/bootstrap',{name:name.trim(),store:store.trim(),phone:phoneDigits,category,categoryDetail:category==='otro'?categoryDetail.trim():undefined,monthlyOrders,taxCondition,goal:goal||undefined,cuit:cuit||undefined,acceptTerms:true});
      await activateStore(data);
      if (await finishInstall(data.needsChannels)) return;
      if (data.needsChannels) setStep('channels');
      else window.location.assign(landing());
    } catch (reason) {setError(bootstrapProblem(reason)||'No pudimos crear o abrir la tienda. Revisá tu conexión y volvé a intentarlo.');}
    finally {setSaving(false);}
  }

  function toggleChannel(channel:Channel) {
    setChannels(current=>current.includes(channel)?current.filter(item=>item!==channel):[...current,channel]);
  }
  function toggleAd(ad:Ad) {
    setAds(current=>current.includes(ad)?current.filter(item=>item!==ad):[...current,ad]);
  }

  async function persistChannels(next:Step) {
    if (saving) return;setSaving(true);setError('');
    try {
      await onboardingRequest('/api/settings',{type:'channels',channels});
      setStep(next);
    } catch {setError('No pudimos guardar los canales. Revisá tu conexión y volvé a intentarlo.');}
    finally {setSaving(false);}
  }

  async function skipOnboarding() {
    if (saving) return;setSaving(true);setError('');
    try {
      await onboardingRequest('/api/settings',{type:'channels',channels:[]});
      window.location.assign(landing());
    } catch {setError('No pudimos guardar tu elección. Revisá tu conexión y volvé a intentarlo.');}
    finally {setSaving(false);}
  }

  // Conectar lleva a la página oficial de cada plataforma; al autorizar, vuelve al panel.
  async function connect(provider:Channel|Ad) {
    if (saving) return;
    setSaving(true);setError('');
    try {
      await onboardingRequest('/api/settings',{type:'channels',channels});
      window.location.href=provider==='shopify'?shopifyInstallUrl||'/api/integrations/shopify/start':`/api/integrations/${provider}/start`;
    } catch {setError('No pudimos preparar la conexión. Revisá tu conexión y volvé a intentarlo.');setSaving(false);}
  }

  const nav=<header className="onboardingNav"><Link className="brand" href="/"><span className="brandMark"><img src="/favicon.svg" alt=""/></span>Rentia</Link><span>Primeros pasos</span></header>;
  if (step==='checking'&&signedOut&&!isSignedIn) return <main className="onboardingPage">{nav}<SignedOutCard/></main>;

  // Mientras no se sabe si hay sesión, una carga neutra: el mensaje de armar la cuenta es solo para quien ya ingresó.
  const sessionReady=isLoaded&&isSignedIn;
  if (step==='checking') return <main className="onboardingPage"><header className="onboardingNav"><Link className="brand" href="/"><span className="brandMark"><img src="/favicon.svg" alt=""/></span>Rentia</Link><span>{sessionReady?'Preparando tu espacio de trabajo':'Primeros pasos'}</span></header>{error?<StatusCard tone="error" tag="ALGO SE TRABÓ" title="No pudimos terminar de preparar tu cuenta" text={<>{error} No es tu culpa y tus datos están a salvo.</>} actions={<><button type="button" className="signedOutPrimary" onClick={()=>setAttempt(current=>current+1)}>Reintentar</button><Link className="signedOutSecondary" href="/ingresar">Volver al ingreso</Link></>} note={<>Si sigue pasando, escribinos a <a href="mailto:hola@rentiaapp.com">hola@rentiaapp.com</a> y lo resolvemos.</>}/>:sessionReady?<StatusCard busy tag="PREPARANDO TU ESPACIO" title="Estamos armando tu cuenta" text="Tarda unos segundos. Después te pedimos el nombre de tu tienda y listo."/>:<StatusCard busy tag="UN MOMENTO" title="Cargando…" text="Estamos revisando tu sesión."/>}</main>;

  if (step==='install'&&installChoice) {
    const label=installChoice.provider==='shopify'?'Shopify':'Tiendanube';
    return <main className="onboardingPage">{nav}<StatusCard tone={installError?'error':'default'} tag="TIENDA EN ESPERA" title="¿Conectamos esta tienda a tu cuenta?" text={installError||`Instalaste Rentia en ${installChoice.storeName||'una tienda'} desde ${label}. Conectala solo si es tu tienda: Rentia va a leer sus ventas, productos y costos en esta cuenta.`} actions={<><button type="button" className="signedOutPrimary" disabled={saving} onClick={()=>void confirmInstall()}>{saving?'Conectando…':'Conectar esta tienda'}</button><button type="button" className="signedOutSecondary" disabled={saving} onClick={()=>void skipInstall()}>Ahora no</button></>}/></main>;
  }

  // Después del primer intento, la lista se va achicando a medida que se completa.
  const missingNow=missing.length?missingStoreFields({name,store,category,monthlyOrders,taxCondition,acceptTerms}):[];
  const stepIndex=RAIL.findIndex(([id])=>id===step);
  const firstName=name.trim().split(/\s+/)[0]||'';
  const ordersIndex=MONTHLY_ORDERS.findIndex(([id])=>id===monthlyOrders);
  const plan=monthlyOrders?SUGGESTED_PLAN[monthlyOrders]:'';
  const categoryLabel=category==='otro'?(categoryDetail.trim()||'Otro rubro'):BUSINESS_CATEGORIES.find(([id])=>id===category)?.[1]||'';
  const company=cuitState.status==='ok'?cuitState.name:'';
  const connectList=[...CHANNELS.filter(item=>channels.includes(item.id)),...ADS.filter(item=>ads.includes(item.id)&&adsOpen[item.id]).map(item=>({...item,text:'Inversión y campañas'}))];
  const chips=[...CHANNELS.filter(item=>channels.includes(item.id)),...ADS.filter(item=>ads.includes(item.id)&&adsOpen[item.id])];
  const goalSection=goal==='publicidad'?'Publicidad':goal==='costos'?'Costos':goal==='planificar'?'Flujo de caja':'Ganancia real';
  const renti=step==='store'?(firstName?`¡Hola, ${firstName}! Así se va armando tu panel mientras completás.`:'¡Hola! Así se va armando tu panel mientras completás.'):step==='channels'?'Juntamos todos tus canales en un solo número de ganancia.':step==='connections'?'Un clic por canal y listo. No tocamos tus precios, stock ni campañas.':'¡Bienvenido a Rentia! Arrancá por los costos.';

  return <main className="nob">
    <aside className="nobRail">
      <Link className="nobBrand" href="/"><img src="/favicon.svg" alt=""/>Rentia</Link>
      <div className="nobHello"><span>{firstName?`Hola, ${firstName}`:'Hola'}</span><b>Armemos tu panel</b><small>Te lleva unos 2 minutos. Podés cambiar todo después.</small></div>
      <ol className="nobSteps">
        <li className="done"><i><Check aria-hidden="true"/></i><span><b>Tu cuenta</b><small>Creada</small></span></li>
        {RAIL.map(([id,title,sub],index)=><li key={id} className={index<stepIndex?'done':index===stepIndex?'now':''} aria-current={index===stepIndex?'step':undefined}><i>{index<stepIndex?<Check aria-hidden="true"/>:index+2}</i><span><b>{title}</b><small>{sub}</small></span></li>)}
      </ol>
      <ul className="nobTrust">
        <li><Lock aria-hidden="true"/>Leemos tus datos: no cambiamos productos, precios, stock ni campañas</li>
        <li><ShieldCheck aria-hidden="true"/>Tus datos, cifrados y solo para tu tienda</li>
        <li><Zap aria-hidden="true"/>14 días gratis, sin tarjeta</li>
      </ul>
      {step!=='store'&&<button type="button" className="nobSkip" disabled={saving} onClick={()=>void skipOnboarding()}>Saltar por ahora</button>}
    </aside>

    <section className="nobMain">
      <div className="nobBar" aria-hidden="true"><i style={{width:`${(stepIndex+1)/RAIL.length*100}%`}}/></div>
      <div className="nobGrid">
        <div className="nobContent" key={step}>
          {step==='store'&&<form onSubmit={createStore} noValidate>
            <span className="nobTag">{`Paso 2 de ${RAIL.length+1}`}</span>
            <h1>Contanos sobre <em>tu tienda</em></h1>
            <p className="nobLead">{installStore!==null?`Instalaste Rentia en ${installStore||'tu tienda'} desde ${installLabel}. Completá estos datos y después confirmás la conexión.`:'Con esto adaptamos el panel, los ejemplos y el plan a tu negocio.'}</p>
            <div className="nobTwo">
              <label className="nobField"><span>Tu nombre</span><input value={name} onChange={event=>setName(event.target.value)} placeholder="Martina García" autoComplete="name" maxLength={200} required/></label>
              <label className="nobField"><span>Nombre de la tienda</span><input value={store} onChange={event=>setStore(event.target.value)} placeholder="Casa Norte" maxLength={200} required/></label>
            </div>
            <fieldset className="nobSet"><legend className="nobLabel">¿Qué vendés?</legend>
              <div className="nobCats">{BUSINESS_CATEGORIES.map(([id,label])=>{const Icon=CATEGORY_ICONS[id]||Package;return <button type="button" key={id} aria-pressed={category===id} className={category===id?'on':''} onClick={()=>setCategory(id)}><Icon aria-hidden="true"/>{label}</button>;})}</div>
              {category==='otro'&&<label className="nobField nobOther"><span>¿Cuál? <em className="nobOpt">opcional</em></span><input autoFocus value={categoryDetail} onChange={event=>setCategoryDetail(event.target.value)} maxLength={60} placeholder="Ej: mascotas, librería, juguetes"/></label>}
            </fieldset>
            <fieldset className="nobSet"><legend className="nobLabel">¿Cuántas órdenes tenés por mes? {ordersIndex>=0?<b>{MONTHLY_ORDERS[ordersIndex][1]}</b>:<em className="nobOpt">mové la barra</em>}</legend>
              <div className={`nobRange${ordersIndex<0?' unset':''}`}>
                <input type="range" min={0} max={MONTHLY_ORDERS.length-1} step={1} value={Math.max(0,ordersIndex)} aria-label="Órdenes por mes" aria-valuetext={ordersIndex>=0?MONTHLY_ORDERS[ordersIndex][1]:undefined} onChange={event=>setMonthlyOrders(MONTHLY_ORDERS[Number(event.target.value)][0])} onPointerUp={event=>setMonthlyOrders(MONTHLY_ORDERS[Number((event.target as HTMLInputElement).value)][0])}/>
                <div>{MONTHLY_ORDERS.map(([id,label])=><button type="button" key={id} className={id===monthlyOrders?'on':''} onClick={()=>setMonthlyOrders(id)}>{label}</button>)}</div>
              </div>
            </fieldset>
            <label className="nobLabel" htmlFor="nob-cuit">CUIT de la tienda <em className="nobOpt">opcional · lo vas a necesitar para facturar</em></label>
            <div className={`nobCuit ${cuitState.status}`}>
              <input id="nob-cuit" inputMode="numeric" autoComplete="off" value={formatCuit(cuit)} onChange={event=>typeCuit(event.target.value)} placeholder="30-12345678-9"/>
              <span className={`nobCuitMsg${cuitState.status==='ok'?' ok':cuitState.status==='invalid'||cuitState.status==='not_found'?' bad':''}`} role="status">
                {cuitState.status==='idle'&&'Lo consultamos en ARCA y completamos tu condición fiscal.'}
                {cuitState.status==='checking'&&<><Loader2 className="nobSpin" aria-hidden="true"/>Consultando en ARCA…</>}
                {cuitState.status==='ok'&&<><BadgeCheck aria-hidden="true"/><span><b translate="no">{cuitState.name}</b><small>{cuitState.condition?<><span>{conditionLabel(cuitState.condition)}</span> · <span>datos de ARCA</span></>:'ARCA no lo muestra en IVA ni en monotributo: elegí abajo.'}</small></span></>}
                {cuitState.status==='invalid'&&'Ese CUIT no es válido: revisá los números.'}
                {cuitState.status==='not_found'&&'ARCA no tiene ese CUIT. Revisalo o dejalo vacío.'}
                {cuitState.status==='off'&&'Guardamos tu CUIT. Elegí tu condición fiscal abajo.'}
                {cuitState.status==='unavailable'&&'No pudimos consultar ARCA ahora. Elegí tu condición abajo; el CUIT queda guardado.'}
              </span>
            </div>
            <fieldset className="nobSet"><legend className="nobLabel">{cuitState.status==='ok'&&cuitState.condition?'Tu condición fiscal (según ARCA)':cuit?'Tu condición fiscal':'O elegí tu condición fiscal'}</legend>
              <div className="nobSeg">{TAX_CONDITIONS.map(([id,label])=><button type="button" key={id} aria-pressed={taxCondition===id} className={taxCondition===id?'on':''} onClick={()=>setTaxCondition(id)}>{label}</button>)}</div>
            </fieldset>
            <fieldset className="nobSet"><legend className="nobLabel">¿Qué es lo que más te importa? <em className="nobOpt">opcional</em></legend>
              <div className="nobGoals">{MAIN_GOALS.map(([id,label])=>{const Icon=GOAL_ICONS[id]||Wallet;return <button type="button" key={id} aria-pressed={goal===id} className={goal===id?'on':''} onClick={()=>setGoal(current=>current===id?'':id)}><Icon aria-hidden="true"/>{label}</button>;})}</div>
            </fieldset>
            <label className="nobLabel" htmlFor="nob-phone">Celular <em className="nobOpt">opcional · solo para avisos importantes de tu cuenta</em></label>
            <div className="nobPhone"><span>+54</span><input id="nob-phone" value={phone} inputMode="tel" onChange={event=>setPhone(event.target.value)} placeholder="11 5555 5555" autoComplete="tel-national"/></div>
            <label style={{display:'flex',alignItems:'flex-start',gap:10,marginTop:24,fontSize:14,lineHeight:1.5,color:'var(--text)',cursor:'pointer'}}><input type="checkbox" checked={acceptTerms} onChange={event=>setAcceptTerms(event.target.checked)} required style={{marginTop:3,width:16,height:16,accentColor:'var(--cyan)'}}/> <span>Leí y acepto los <a href="/terminos" target="_blank" rel="noopener noreferrer" style={{color:'var(--cyan)'}}>Términos y condiciones</a> y la <a href="/privacidad" target="_blank" rel="noopener noreferrer" style={{color:'var(--cyan)'}}>Política de privacidad</a>.</span></label>
            {missingNow.length>0&&<div className="nobError" role="alert"><b>Para seguir te falta:</b><ul>{missingNow.map(item=><li key={item}>{item}</li>)}</ul></div>}
            {error&&<p className="nobError" role="alert">{error}</p>}
            <div className="nobFoot"><span/><button className="nobPrimary" disabled={saving}>{saving?'Creando tu espacio…':'Continuar'}<ArrowRight aria-hidden="true"/></button></div>
          </form>}

          {step==='channels'&&<>
            <span className="nobTag">{`Paso 3 de ${RAIL.length+1}`}</span>
            <h1>¿Dónde <em>vendés hoy?</em></h1>
            <p className="nobLead">Elegí todos los que uses. Juntamos las ventas sin duplicar nada.</p>
            <div className="nobChannels">{CHANNELS.map(item=><button type="button" key={item.id} disabled={saving} aria-pressed={channels.includes(item.id)} className={channels.includes(item.id)?'on':''} onClick={()=>toggleChannel(item.id)}>
              <span className="nobCheck">{channels.includes(item.id)&&<Check aria-hidden="true"/>}</span><img src={item.logo} alt=""/><b>{item.label}</b><small>{item.text}</small></button>)}</div>
            <span className="nobLabel">¿Invertís en publicidad? <em className="nobOpt">opcional</em></span>
            <div className="nobAds">{ADS.filter(item=>adsOpen[item.id]).map(item=><button type="button" key={item.id} aria-pressed={ads.includes(item.id)} className={ads.includes(item.id)?'on':''} onClick={()=>toggleAd(item.id)}><img src={item.logo} alt=""/>{item.label}{ads.includes(item.id)&&<Check aria-hidden="true"/>}</button>)}</div>
            {error&&<p className="nobError" role="alert">{error}</p>}
            <div className="nobFoot"><span/><button type="button" className="nobPrimary" disabled={saving} onClick={()=>{if(!channels.length){setError('Elegí al menos un lugar donde vendés. Si todavía no vendés online, tocá «Saltar por ahora».');return;}void persistChannels('connections');}}>{saving?'Guardando…':'Continuar'}<ArrowRight aria-hidden="true"/></button></div>
          </>}

          {step==='connections'&&<>
            <span className="nobTag">{`Paso 4 de ${RAIL.length+1}`}</span>
            <h1>Conectá y <em>miramos tus números</em></h1>
            <p className="nobLead">Autorizás en la página oficial de cada plataforma y volvés a tu panel. Rentia lee tus datos; no cambia productos, precios, stock ni campañas.</p>
            <div className="nobConnect">{connectList.map(item=>{
              const soon=item.id==='mercadolibre'&&!meliAvailable;
              return <div key={item.id} className={`nobConn${soon?' soon':''}`}>
                <img src={item.logo} alt=""/>
                <span><b>{item.label}</b><small>{soon?'Disponible próximamente.':item.id==='shopify'?'Te llevamos a la tienda de apps de Shopify para instalar Rentia.':item.text}</small></span>
                {soon?<span className="nobSoon">Próximamente</span>:<button type="button" className="nobBtn" disabled={saving} onClick={()=>void connect(item.id)}>Conectar</button>}
              </div>;
            })}</div>
            <p className="nobNote"><Lock aria-hidden="true"/>Leemos órdenes, productos, stock e inversión publicitaria. Podés desconectar cuando quieras.</p>
            {error&&<p className="nobError" role="alert">{error}</p>}
            <div className="nobFoot">
              <button type="button" className="nobGhost" disabled={saving} onClick={()=>setStep('channels')}><ArrowLeft aria-hidden="true"/>Volver</button>
              <button type="button" className="nobGhost" disabled={saving} onClick={()=>setStep('done')}>Lo hago después<ArrowRight aria-hidden="true"/></button>
            </div>
          </>}

          {step==='done'&&<>
            <span className="nobTag">Todo listo</span>
            <h1>Tu panel <em>ya está armado</em></h1>
            <p className="nobLead">Cuando conectes tu tienda vas a ver tus números. Para que la ganancia sea exacta, te quedan 3 cosas:</p>
            <div className="nobNext">{([['Conectá tu tienda','Desde Integraciones, cuando quieras','1 min'],['Cargá el costo de tus productos','Sin esto, la ganancia es provisoria','3 min'],['Poné tus gastos fijos','Alquiler y sueldos: para tu punto de equilibrio','1 min']] as const).map(([title,sub,time],index)=><div key={title}><i>{index+1}</i><span><b>{title}</b><small>{sub}</small></span><em>{time}</em></div>)}</div>
            <div className="nobFoot">
              <button type="button" className="nobGhost" onClick={()=>setStep('connections')}><ArrowLeft aria-hidden="true"/>Volver</button>
              <button type="button" className="nobPrimary" onClick={()=>window.location.assign(landing())}>Ir a mi panel<ArrowRight aria-hidden="true"/></button>
            </div>
          </>}
        </div>

        <aside className="nobPreview" aria-label="Vista previa">
          <div className="nobRentiWrap"><Mascot pose={step==='done'?'festeja':'saluda'} size={58} label="Renti"/><p className="nobRenti"><b>Renti</b><span>{renti}</span></p></div>
          <div className="nobMock">
            <div className="nobMockHead"><span className="nobAvatar" aria-hidden="true">{(store.trim()||'T').charAt(0).toLocaleUpperCase('es-AR')}</span><span>{store.trim()?<b translate="no">{store.trim()}</b>:<b>Tu tienda</b>}{categoryLabel&&<small>{categoryLabel}</small>}{company&&<small className="nobCo"><BadgeCheck aria-hidden="true"/><span translate="no">{company}</span></small>}</span></div>
            <div className="nobKpis"><div><small>Ganancia real</small><b>$ —</b></div><div><small>Margen</small><b>— %</b></div></div>
            <div className="nobBars" aria-hidden="true">{Array.from({length:14},(_,index)=><i key={index} style={{height:`${18+((index*37)%50)}%`}}/>)}</div>
            <small className="nobMockNote">Se completa cuando conectás tu tienda.</small>
            {chips.length>0&&<div className="nobMockChannels">{chips.map(item=><span key={item.id}><img src={item.logo} alt=""/>{item.label}</span>)}</div>}
          </div>
          {plan&&<div className="nobGoal"><Zap aria-hidden="true"/><span><span>Plan sugerido para tu volumen:</span> <b>{plan}</b></span></div>}
          {goal&&<div className="nobGoal"><Store aria-hidden="true"/><span><span>Tu panel va a abrir en</span> <b>{goalSection}</b><span>, lo que más te importa.</span></span></div>}
        </aside>
      </div>
    </section>
  </main>;
}
