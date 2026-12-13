'use client';

import { useAuth, useClerk, useSignIn } from '@clerk/nextjs';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { StatusCard } from '../../../components/signed-out-card';

// Ingreso directo desde Shopify: la vuelta del permiso de Shopify trae un pase de un solo uso
// (después de "#", así no viaja al servidor). Con ese pase se abre la sesión y se sigue al panel.
import { NEXT_KEY } from '../../../lib/after-onboarding';
const safeNext=(value:string|null)=>value&&/^\/panel(\?|$)/.test(value)?value:'/panel';

export default function ShopifyEntry() {
  const {isLoaded,isSignedIn}=useAuth({treatPendingAsSignedOut:false});
  const {signOut}=useClerk();
  const {signIn}=useSignIn();
  const [failed,setFailed]=useState(false);
  const started=useRef(false);
  const pass=useRef<{ticket:string;next:string}|null>(null);

  // El pase se lee una sola vez y se borra de la barra de direcciones.
  useEffect(()=>{
    if (pass.current) return;
    const params=new URLSearchParams(window.location.hash.slice(1));
    const ticket=params.get('ticket');
    if (ticket) pass.current={ticket,next:safeNext(params.get('next'))};
    window.history.replaceState(null,'',window.location.pathname);
    if (!ticket) queueMicrotask(()=>setFailed(true));
  },[]);

  useEffect(()=>{
    if (!isLoaded||!signIn||started.current||!pass.current) return;
    started.current=true;
    const {ticket,next}=pass.current;
    (async()=>{
      try {
        // Si el navegador tenía abierta otra cuenta, se cierra antes de abrir la de la tienda.
        if (isSignedIn) await signOut();
        const {error}=await signIn.ticket({ticket});
        if (error||signIn.status!=='complete') throw error||new Error(signIn.status||'incomplete');
        const done=await signIn.finalize();
        if (done.error) throw done.error;
        window.sessionStorage.setItem(NEXT_KEY,next);
        window.location.assign('/onboarding');
      } catch { setFailed(true); }
    })();
  },[isLoaded,isSignedIn,signIn,signOut]);

  return <main className="onboardingPage">
    <header className="onboardingNav"><Link className="brand" href="/"><span className="brandMark"><img src="/favicon.svg" alt=""/></span>Rentia</Link><span>Shopify</span></header>
    {failed
      ?<StatusCard tone="error" tag="NO PUDIMOS ENTRAR SOLOS" title="Ingresá para seguir" text="El acceso desde Shopify venció o ya se usó. Tu tienda sigue conectada: ingresá con tu cuenta o volvé a abrir Rentia desde Shopify." actions={<Link className="signedOutPrimary" href="/ingresar">Ingresar</Link>}/>
      :<StatusCard busy tag="SHOPIFY CONECTADA" title="Entrando a Rentia…" text="Estamos abriendo tu cuenta. Tu tienda ya está conectada y las ventas se empiezan a cargar." note={<>Al entrar aceptás los <Link href="/terminos">Términos y condiciones</Link> y la <Link href="/privacidad">Política de privacidad</Link>.</>}/>}
  </main>;
}
