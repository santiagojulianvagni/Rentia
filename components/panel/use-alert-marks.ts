'use client';

import { useEffect, useRef, useState } from 'react';
import { alertKeys, marksToLower, withMarks, withoutMarks, type AlertMark, type AlertReads } from '../../lib/alert-marks';
import type { BusinessAlert } from '../../lib/alerts';

const BATCH=50;
async function save(keys:string[],state:AlertMark) {
  let reads:AlertReads|undefined;
  for(let at=0;at<keys.length;at+=BATCH){
    const response=await fetch('/api/alerts/reads',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({keys:keys.slice(at,at+BATCH),state})});
    if(!response.ok)throw new Error('alert_reads');
    reads=((await response.json()) as {reads?:AlertReads}).reads;
  }
  return reads;
}

// Marcas de cada persona en las alertas: las usan la campanita y las "cosas para mirar" del Dashboard, así
// lo que se oculta en una se oculta en la otra. null mientras no se leyeron.
export function useAlertMarks(alerts:BusinessAlert[],reviewed:string[]) {
  const [reads,setReads]=useState<AlertReads|null>(null);
  useEffect(()=>{fetch('/api/alerts/reads',{cache:'no-store'}).then(response=>response.ok?response.json() as Promise<{reads?:AlertReads}>:null).then(data=>setReads(data?.reads||{})).catch(()=>setReads({}));},[]);
  // Se marca al instante en pantalla y después se guarda; si falla, queda como estaba.
  const mark=(marked:BusinessAlert[],state:AlertMark)=>{
    const keys=marked.flatMap(alertKeys),previous=reads||{};
    if(!keys.length)return;
    setReads(current=>withMarks(current||{},keys,state));
    save(keys,state).then(next=>{if(next)setReads(next);}).catch(()=>setReads(previous));
  };
  // Volver a mostrar algo que se había sacado de la lista.
  const restore=(alert:BusinessAlert)=>{
    const keys=alertKeys(alert),previous=reads||{};
    setReads(current=>withoutMarks(current||{},keys));
    fetch('/api/alerts/reads',{method:'DELETE',headers:{'content-type':'application/json'},body:JSON.stringify({keys:keys.slice(0,BATCH)})}).then(async response=>{if(!response.ok)throw new Error('alert_reads');const next=((await response.json()) as {reads?:AlertReads}).reads;if(next)setReads(next);}).catch(()=>setReads(previous));
  };
  // Lo que ya estaba marcado y mejoró (o se resolvió) baja su marca, una sola vez por cambio.
  const lower=reads?JSON.stringify(marksToLower(alerts,reviewed,reads)):'[]';
  const tried=useRef(new Set<string>());
  useEffect(()=>{
    const pending=(JSON.parse(lower) as Array<{key:string;state:AlertMark}>).filter(item=>!tried.current.has(item.key));
    if(!pending.length)return;
    for(const item of pending)tried.current.add(item.key);
    void (async()=>{for(const state of new Set(pending.map(item=>item.state))){const keys=pending.filter(item=>item.state===state).map(item=>item.key);if(keys.length){const next=await save(keys,state);if(next)setReads(next);}}})().catch(()=>undefined);
  },[lower]);
  return {reads,mark,restore};
}
