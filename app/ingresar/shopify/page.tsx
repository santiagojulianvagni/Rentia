'use client';

import { useAuth, useClerk, useSignIn } from '@clerk/nextjs';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { StatusCard } from '../../../components/signed-out-card';

// Ingreso directo desde Shopify: la vuelta del permiso de Shopify deja un pase de un solo uso en una
// cookie de este navegador (no en la dirección, así nadie puede mandar el link a otra persona). La
// página lo pide una vez y abre la sesión. Si el navegador ya tiene abierta otra cuenta de Rentia, no
// la cierra sola: muestra a qué cuenta va a entrar y pregunta.
import { NEXT_KEY } from '../../../lib/after-onboarding';

type Pass={ticket:string;next:string;clerkUserId:string;account:string;shop:string};
const safeNext=(value:string|null|undefined)=>value&&/^\/panel(\?|$)/.test(value)?value:'/panel';
// Sigue por el onboarding, que activa la tienda y después abre la pantalla pedida.
const goOn=(next:string)=>{ window.sessionStorage.setItem(NEXT_KEY,next); window.location.assign('/onboarding'); };

export default function ShopifyEntry() {
  const {isLoaded,isSignedIn,userId}=useAuth({treatPendingAsSignedOut:false});
  const {signOut}=useClerk();
  const {signIn}=useSignIn();
  const [pass,setPass]=useState<Pass|null>(null);
  const [failed,setFailed]=useState(false);
  const [confirm,setConfirm]=useState(false);
  const [switching,setSwitching]=useState(false);
  const requested=useRef(false);
  const started=useRef(false);

  // El pase se pide una sola vez (la cookie se borra al leerla). Un link viejo con el pase después
  // de "#" no se usa: se borra de la barra de direcciones.
  useEffect(()=>{
    if (requested.current) return;
    requested.current=true;
    if (window.location.hash) window.history.replaceState(null,'',window.location.pathname);
    fetch('/api/integrations/shopify/signin',{method:'POST',cache:'no-store'})
      .then(response=>response.ok?response.json() as Promise<{pass?:Pass|null}>:null)
      .then(data=>{ if (data?.pass?.ticket) setPass({...data.pass,next:safeNext(data.pass.next)}); else setFailed(true); })
      .catch(()=>setFailed(true));
  },[]);

  const enter=useCallback(async(current:Pass,signOutFirst:boolean)=>{
    if (!signIn||started.current) return;
    started.current=true;
    try {
      // Solo después de que la persona confirmó que quiere cambiar de cuenta.
      if (signOutFirst) await signOut();
      const {error}=await signIn.ticket({ticket:current.ticket});
      if (error||signIn.status!=='complete') throw error||new Error(signIn.status||'incomplete');
      const done=await signIn.finalize();
      if (done.error) throw done.error;
      goOn(current.next);
    } catch { setFailed(true); }
  },[signIn,signOut]);

  useEffect(()=>{
    if (!isLoaded||!signIn||!pass||started.current||confirm) return;
    // Ya está adentro de la misma cuenta: sigue sin abrir otra sesión.
    if (isSignedIn&&userId===pass.clerkUserId) { started.current=true; goOn(pass.next); return; }
    if (isSignedIn) { queueMicrotask(()=>setConfirm(true)); return; }
    queueMicrotask(()=>void enter(pass,false));
  },[isLoaded,isSignedIn,userId,signIn,pass,confirm,enter]);

  return <main className="onboardingPage">
    <header className="onboardingNav"><Link className="brand" href="/"><span className="brandMark"><img src="/favicon.svg" alt=""/></span>Rentia</Link><span>Shopify</span></header>
    {failed
      ?<StatusCard tone="error" tag="NO PUDIMOS ENTRAR SOLOS" title="Ingresá para seguir" text="El acceso desde Shopify venció o ya se usó. Tu tienda sigue conectada: ingresá con tu cuenta o volvé a abrir Rentia desde Shopify." actions={<Link className="signedOutPrimary" href="/ingresar">Ingresar</Link>}/>
      :confirm&&pass&&!switching
        ?<StatusCard tag="OTRA CUENTA ABIERTA" title="¿Cambiar de cuenta?" text={`Abriste Rentia desde la tienda ${pass.shop} de Shopify. Esa tienda está en la cuenta de Rentia «${pass.account||pass.shop}», no en la que tenés abierta ahora. Si seguís, cerramos tu sesión actual y entrás a esa cuenta.`} actions={<><button type="button" className="signedOutPrimary" onClick={()=>{ setSwitching(true); void enter(pass,true); }}>Cambiar de cuenta</button><Link className="signedOutSecondary" href="/panel">Seguir en mi cuenta</Link></>}/>
        :<StatusCard busy tag="SHOPIFY CONECTADA" title="Entrando a Rentia…" text="Estamos abriendo tu cuenta. Tu tienda ya está conectada y las ventas se empiezan a cargar." note={<>En el próximo paso te pedimos aceptar los <Link href="/terminos">Términos y condiciones</Link> y la <Link href="/privacidad">Política de privacidad</Link>.</>}/>}
  </main>;
}
