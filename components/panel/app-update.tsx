'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { updateStep } from '../../lib/app-update';
import '../../app/panel/area-dashboard-top.css';

const MINE=process.env.RENTIA_BUILD||'';
const TRIED='rentia-update-tried';
// Al volver a la pestaña, la consulta de versión puede tardar un momento.
const RETURN_MS=20_000;

// Compara la versión de esta pestaña con la publicada (llega junto con /api/dashboard/version, que el
// panel ya consulta) y la recarga al volver, o avisa si se está usando. Ver lib/app-update.
export function useAppUpdate(busy:()=>boolean) {
  const [ready,setReady]=useState(false);
  const returnedAt=useRef(0),typed=useRef(false),isBusy=useRef(busy);
  useEffect(()=>{isBusy.current=busy;});
  useEffect(()=>{
    returnedAt.current=Date.now();
    const back=()=>{if(document.visibilityState==='visible')returnedAt.current=Date.now();};
    // Si se escribió algo desde que se abrió la página, no se recarga sola.
    const write=()=>{typed.current=true;};
    document.addEventListener('visibilitychange',back);document.addEventListener('input',write,true);
    return ()=>{document.removeEventListener('visibilitychange',back);document.removeEventListener('input',write,true);};
  },[]);
  const check=useCallback((latest:string|null|undefined)=>{
    let tried:string|null|undefined;
    try{tried=window.sessionStorage.getItem(TRIED);}catch{/* sin almacenamiento */}
    const step=updateStep({mine:MINE,latest,returning:Date.now()-returnedAt.current<RETURN_MS,busy:typed.current||isBusy.current()||Boolean(document.querySelector('.p-modal.p-open,[aria-modal="true"]')),tried});
    if(step==='recargar'){try{window.sessionStorage.setItem(TRIED,String(latest));window.location.reload();return;}catch{/* sin almacenamiento: se avisa */}}
    setReady(step!=='nada');
  },[]);
  return {ready,check};
}

export function AppUpdateNotice() {
  return <div className="p-update" role="status"><RefreshCw className="p-i" aria-hidden="true"/><span>Hay una versión nueva de Rentia.</span><button type="button" className="p-btn p-small p-primary" onClick={()=>window.location.reload()}>Actualizar</button></div>;
}
