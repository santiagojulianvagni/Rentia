'use client';

import dynamic from 'next/dynamic';
import { useEffect, useRef, useState } from 'react';
import type { Lang } from '../../lib/landing-i18n';
import './panel-demo.css';

// El panel (componentes, estilos y datos de ejemplo) se descarga recién cuando el marco se acerca a
// la pantalla: la portada no pesa más al abrir.
const PanelDemoApp=dynamic(()=>import('./panel-demo-app'),{ssr:false,loading:()=>null});

export default function PanelDemo({lang,loading,aria}:{lang:Lang;loading:string;aria:string}) {
  const frame=useRef<HTMLDivElement>(null);
  const [near,setNear]=useState(false);
  useEffect(()=>{
    const element=frame.current;if(!element)return;
    if(!('IntersectionObserver' in window)){queueMicrotask(()=>setNear(true));return;}
    const observer=new IntersectionObserver(entries=>{if(entries.some(entry=>entry.isIntersecting)){setNear(true);observer.disconnect();}},{rootMargin:'300px 0px'});
    observer.observe(element);
    return ()=>observer.disconnect();
  },[]);
  return <div ref={frame} className="pd-frame" role="region" aria-label={aria}>
    <div className="pd-skeleton" aria-hidden="true"><i/><div><i/><span>{loading}</span></div></div>
    {near&&<PanelDemoApp lang={lang}/>}
  </div>;
}
