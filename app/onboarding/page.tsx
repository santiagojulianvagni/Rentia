'use client';

import { useAuth, useClerk, useUser } from '@clerk/nextjs';
import { FormEvent, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { onboardingRequest, OnboardingRequestError } from '../../lib/onboarding-request';
import { BUSINESS_CATEGORIES, GOAL_SECTION, MAIN_GOALS, MONTHLY_ORDERS, SUGGESTED_PLAN, TAX_CONDITIONS } from '../../lib/business-profile';
import SignedOutCard, { StatusCard } from '../../components/signed-out-card';
import { NEXT_KEY } from '../../lib/after-onboarding';

type Step='checking'|'store'|'channels'|'connections'|'install';
type Channel='tiendanube'|'shopify'|'mercadolibre';
type BootstrapResult={organizationId:string;needsChannels?:boolean;error?:string};

const tiendanubeLogo=<span className="integrationLogo brandLogo"><img src="/brands/tiendanube-icon.png" alt=""/></span>;
const shopifyLogo=<span className="integrationLogo brandLogo"><img src="/brands/shopify.svg" alt=""/></span>;
const mercadoLibreLogo=<span className="integrationLogo brandLogo"><img src="/brands/mercado-libre-icon.png" alt=""/></span>;

// Pedidos que el servidor rechaza a propósito: se explican en vez de mostrar un error genérico.
function bootstrapProblem(reason:unknown) {
  if (!(reason instanceof OnboardingRequestError)) return null;
  if (reason.code==='store_already_linked') return 'Tu email ya es de una tienda en Rentia. Pedile a quien la administra que te invite, o escribinos a hola@rentiaapp.com.';
  if (reason.code==='too_many_requests') return 'Hiciste muchos intentos seguidos. Esperá unos minutos y volvé a intentarlo.';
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
  const [monthlyOrders,setMonthlyOrders]=useState('');
  const [taxCondition,setTaxCondition]=useState('');
  const [goal,setGoal]=useState('');
  // El panel abre en lo que la persona dijo que más le importa.
  // Después del ingreso directo desde Shopify, sigue a la pantalla que se pidió (por ejemplo, Integraciones).
  const landing=()=>{ const next=window.sessionStorage.getItem(NEXT_KEY); if(next){ window.sessionStorage.removeItem(NEXT_KEY); if(/^\/panel(\?|$)/.test(next)) return next; } return `/panel?section=${GOAL_SECTION[goal]||'resumen'}`; };
  const [channels,setChannels]=useState<Channel[]>(['tiendanube']);
  const [saving,setSaving]=useState(false);
  const [error,setError]=useState('');
  const [attempt,setAttempt]=useState(0);
  const [signedOut,setSignedOut]=useState(false);
  const bootstrap=useRef<{attempt:number;promise:Promise<BootstrapResult>}|null>(null);
  // Mercado Libre can be connected once its app credentials are configured.
  const [meliAvailable,setMeliAvailable]=useState(false);
  const [shopifyInstallUrl,setShopifyInstallUrl]=useState<string|null>(null);
  useEffect(()=>{
    if(step!=='connections'||!channels.includes('mercadolibre'))return;
    fetch('/api/integrations/shopify/status',{cache:'no-store'}).then(response=>response.ok?response.json() as Promise<{installUrl?:string|null}>:null).then(data=>setShopifyInstallUrl(data?.installUrl||null)).catch(()=>undefined);
    fetch('/api/sync/mercadolibre',{cache:'no-store'}).then(response=>response.ok?response.json() as Promise<{available?:boolean}>:null).then(data=>setMeliAvailable(Boolean(data?.available))).catch(()=>setMeliAvailable(false));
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

  async function createStore(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();if (saving) return;setSaving(true);setError('');
    const phoneDigits=phone.trim().replace(/^\+54/,'').replace(/\D/g,'');
    try {
      if (!name.trim()||!store.trim()) {setError('Completá tu nombre y el nombre de la tienda.');return;}
      if (!category||!monthlyOrders||!taxCondition) {setError('Elegí tu rubro, cuántas órdenes tenés por mes y tu condición fiscal.');return;}
      if (phoneDigits&&(phoneDigits.length<6||phoneDigits.length>13)) {setError('Revisá el celular: ingresá entre 6 y 13 números, sin el código +54.');return;}
      const data=await onboardingRequest<BootstrapResult>('/api/account/bootstrap',{name:name.trim(),store:store.trim(),phone:phoneDigits,category,monthlyOrders,taxCondition,goal:goal||undefined});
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

  async function persistChannels(next:Step|'panel') {
    if (saving) return;setSaving(true);setError('');
    try {
      await onboardingRequest('/api/settings',{type:'channels',channels});
      if (next==='panel') window.location.assign(landing());
      else setStep(next);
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

  async function connect(provider:Channel) {
    if (saving) return;
    // Shopify necesita saber la tienda para pedir el permiso.
    setSaving(true);setError('');
    try {
      await onboardingRequest('/api/settings',{type:'channels',channels});
      window.location.href=provider==='shopify'?shopifyInstallUrl||'/api/integrations/shopify/start':`/api/integrations/${provider}/start`;
    } catch {setError('No pudimos preparar la conexión. Revisá tu conexión y volvé a intentarlo.');}
    finally {setSaving(false);}
  }

  if (step==='checking'&&signedOut&&!isSignedIn) return <main className="onboardingPage"><header className="onboardingNav"><Link className="brand" href="/"><span className="brandMark"><img src="/favicon.svg" alt=""/></span>Rentia</Link><span>Primeros pasos</span></header><SignedOutCard/></main>;

  // Mientras no se sabe si hay sesión, una carga neutra: el mensaje de armar la cuenta es solo para quien ya ingresó.
  const sessionReady=isLoaded&&isSignedIn;
  if (step==='checking') return <main className="onboardingPage"><header className="onboardingNav"><Link className="brand" href="/"><span className="brandMark"><img src="/favicon.svg" alt=""/></span>Rentia</Link><span>{sessionReady?'Preparando tu espacio de trabajo':'Primeros pasos'}</span></header>{error?<StatusCard tone="error" tag="ALGO SE TRABÓ" title="No pudimos terminar de preparar tu cuenta" text={<>{error} No es tu culpa y tus datos están a salvo.</>} actions={<><button type="button" className="signedOutPrimary" onClick={()=>setAttempt(current=>current+1)}>Reintentar</button><Link className="signedOutSecondary" href="/ingresar">Volver al ingreso</Link></>} note={<>Si sigue pasando, escribinos a <a href="mailto:hola@rentiaapp.com">hola@rentiaapp.com</a> y lo resolvemos.</>}/>:sessionReady?<StatusCard busy tag="PREPARANDO TU ESPACIO" title="Estamos armando tu cuenta" text="Tarda unos segundos. Después te pedimos el nombre de tu tienda y listo."/>:<StatusCard busy tag="UN MOMENTO" title="Cargando…" text="Estamos revisando tu sesión."/>}</main>;

  if (step==='install'&&installChoice) {
    const label=installChoice.provider==='shopify'?'Shopify':'Tiendanube';
    return <main className="onboardingPage"><header className="onboardingNav"><Link className="brand" href="/"><span className="brandMark"><img src="/favicon.svg" alt=""/></span>Rentia</Link><span>Primeros pasos</span></header><StatusCard tone={installError?'error':'default'} tag="TIENDA EN ESPERA" title="¿Conectamos esta tienda a tu cuenta?" text={installError||`Instalaste Rentia en ${installChoice.storeName||'una tienda'} desde ${label}. Conectala solo si es tu tienda: Rentia va a leer sus ventas, productos y costos en esta cuenta.`} actions={<><button type="button" className="signedOutPrimary" disabled={saving} onClick={()=>void confirmInstall()}>{saving?'Conectando…':'Conectar esta tienda'}</button><button type="button" className="signedOutSecondary" disabled={saving} onClick={()=>void skipInstall()}>Ahora no</button></>}/></main>;
  }

  const progress=step==='store'?1:step==='channels'?2:3;

  return <main className="onboardingPage">
    <header className="onboardingNav"><Link className="brand" href="/"><span className="brandMark"><img src="/favicon.svg" alt=""/></span>Rentia</Link><span>Primeros pasos</span>{step!=='store'&&<button disabled={saving} onClick={skipOnboarding}>Saltar por ahora</button>}</header>
    <section className="onboardingShell">
      <div className="onboardingSteps"><span className="done"><b>1</b>Cuenta</span><span className={progress>=2?'done':'active'} aria-current={step==='store'?'step':undefined}><b>2</b>Tu negocio</span><span className={progress>=3?'done':step==='channels'?'active':''} aria-current={step==='channels'?'step':undefined}><b>3</b>Canales</span></div>
      <div className="progress" aria-hidden="true"><i className="done"/><i className={progress>=2?'done':'active'}/><i className={progress>=3?'done':step==='channels'?'active':''}/></div>
      {step==='store'?<div className="obGrid">
        <div>
          <span className="tag">TU ESPACIO DE TRABAJO</span><h1>Contanos sobre tu tienda</h1><p className="onboardingLead">{installStore!==null?`Instalaste Rentia en ${installStore||'tu tienda'} desde ${installLabel}. Completá estos datos y después confirmás la conexión.`:'Con estos datos adaptamos Rentia a tu negocio. Te lleva menos de un minuto.'}</p>
          <form className="obForm" onSubmit={createStore}>
            <div className="obRow"><label><span>Tu nombre</span><input value={name} onChange={event=>setName(event.target.value)} placeholder="Martina García" autoComplete="name" required/></label><label><span>Nombre de la tienda</span><input value={store} onChange={event=>setStore(event.target.value)} placeholder="Casa Norte" required/></label></div>
            <fieldset className="obChips"><legend>¿Qué vendés?</legend><div>{BUSINESS_CATEGORIES.map(([id,label])=><button key={id} type="button" aria-pressed={category===id} className={category===id?'on':undefined} onClick={()=>setCategory(id)}>{label}</button>)}</div></fieldset>
            <fieldset className="obChips"><legend>¿Cuántas órdenes tenés por mes?</legend><div>{MONTHLY_ORDERS.map(([id,label])=><button key={id} type="button" aria-pressed={monthlyOrders===id} className={monthlyOrders===id?'on':undefined} onClick={()=>setMonthlyOrders(id)}>{label}</button>)}</div></fieldset>
            <fieldset className="obChips"><legend>Tu condición fiscal</legend><div>{TAX_CONDITIONS.map(([id,label])=><button key={id} type="button" aria-pressed={taxCondition===id} className={taxCondition===id?'on':undefined} onClick={()=>setTaxCondition(id)}>{label}</button>)}</div></fieldset>
            <fieldset className="obChips"><legend>¿Qué querés lograr con Rentia? <small>(opcional)</small></legend><div>{MAIN_GOALS.map(([id,label])=><button key={id} type="button" aria-pressed={goal===id} className={goal===id?'on':undefined} onClick={()=>setGoal(current=>current===id?'':id)}>{label}</button>)}</div></fieldset>
            <label><span>Celular <small>(opcional)</small></span><div className="obPhone"><span>+54</span><input value={phone} inputMode="tel" onChange={event=>setPhone(event.target.value)} placeholder="11 5555 5555" autoComplete="tel-national"/></div><em>Solo para avisos importantes de tu cuenta.</em></label>
            {error&&<p className="formError" role="alert">{error}</p>}
            <button className="button" disabled={saving}>{saving?'Creando tu espacio…':'Continuar →'}</button>
          </form>
        </div>
        <aside className="obPreview" aria-label="Vista previa">
          <div className="obHello"><img className="obMascot" src="/mascota/canguro-saluda-oscuro.svg" alt="Renti" width={112} height={140}/><p className="obBubble">Hola, soy <b>Renti</b>. Te voy a ayudar a ver cuánto ganás de verdad.</p></div>
          <div className="obCard"><small>Así va a verse en Rentia</small><div className="obStore"><i aria-hidden="true">{(store.trim()||'T').charAt(0).toLocaleUpperCase('es-AR')}</i><b>{store.trim()||'Tu tienda'}</b></div><div className="obTiles"><div><small>Ganancia real</small><b>$ —</b></div><div><small>Margen</small><b>— %</b></div></div></div>
          <ul className="obCard obChecklist">{installStore!==null?<><li className="now">{`Confirmar la conexión con ${installLabel}`}</li><li>Importar hasta 12 meses de ventas</li></>:<li className="now">Después conectás Tiendanube, Shopify o Mercado Libre</li>}<li>Cargar el costo de tus productos</li>{monthlyOrders&&<li className="plan">Plan sugerido para tu volumen: <b>{SUGGESTED_PLAN[monthlyOrders]}</b></li>}</ul>
        </aside>
      </div>
      :step==='channels'?<>
        <span className="tag">TUS CANALES</span><h1>¿Dónde vendés hoy?</h1><p className="onboardingLead">Elegí uno o más. Esto adapta Rentia a tu operación; conectar las cuentas sigue siendo opcional.</p>
        <div className="channelChoices"><button disabled={saving} aria-pressed={channels.includes('tiendanube')} className={channels.includes('tiendanube')?'selected':''} onClick={()=>toggleChannel('tiendanube')}>{tiendanubeLogo}<div><b>Tiendanube</b><small>Tienda, órdenes, productos y stock.</small></div><i>✓</i></button><button disabled={saving} aria-pressed={channels.includes('shopify')} className={channels.includes('shopify')?'selected':''} onClick={()=>toggleChannel('shopify')}>{shopifyLogo}<div><b>Shopify</b><small>Tienda, órdenes, productos y costos.</small></div><i>✓</i></button><button disabled={saving} aria-pressed={channels.includes('mercadolibre')} className={channels.includes('mercadolibre')?'selected':''} onClick={()=>toggleChannel('mercadolibre')}>{mercadoLibreLogo}<div><b>Mercado Libre</b><small>Marketplace, publicaciones y comisiones.</small></div><i>✓</i></button></div>
        {error&&<p className="formError" role="alert">{error}</p>}<div className="onboardingActions"><button className="outline" disabled={saving} onClick={skipOnboarding}>Configurar después</button><button className="button" disabled={saving||!channels.length} onClick={()=>persistChannels('connections')}>{saving?'Guardando…':'Continuar →'}</button></div>
      </>:<>
        <span className="tag">CONEXIONES OPCIONALES</span><h1>Conectá ahora o después</h1><p className="onboardingLead">Enlazar un canal sólo autoriza la lectura de datos. Envíos, impuestos y costos se revisan después desde Configuración.</p>
        <div className="onboardingIntegrations">{channels.includes('tiendanube')&&<article>{tiendanubeLogo}<div><b>Tiendanube</b><small>Órdenes, productos, costos y stock en tiempo real.</small></div><button className="button" disabled={saving} onClick={()=>connect('tiendanube')}>Conectar</button></article>}{channels.includes('shopify')&&<article>{shopifyLogo}<div><b>Shopify</b><small>Órdenes, productos y costos. Te llevamos a la tienda de apps de Shopify para instalar Rentia.</small></div><button className="button" disabled={saving} onClick={()=>connect('shopify')}>Conectar</button></article>}{channels.includes('mercadolibre')&&<article className={meliAvailable?undefined:'disabled'}>{mercadoLibreLogo}<div><b>Mercado Libre</b><small>{meliAvailable?'Ventas, publicaciones, comisiones y costos de envío.':'Ventas, publicaciones y comisiones. Disponible próximamente.'}</small></div>{meliAvailable?<button className="button" disabled={saving} onClick={()=>connect('mercadolibre')}>Conectar</button>:<button disabled>Próximamente</button>}</article>}</div>
        {error&&<p className="formError" role="alert">{error}</p>}<div className="onboardingActions"><button className="outline" disabled={saving} onClick={()=>setStep('channels')}>← Volver</button><button className="button" disabled={saving} onClick={()=>persistChannels('panel')}>Ir al panel sin conectar →</button></div>
      </>}
    </section>
  </main>;
}
