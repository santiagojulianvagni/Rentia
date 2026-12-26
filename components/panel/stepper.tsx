'use client';

import { useState } from 'react';
import { Minus, Plus } from 'lucide-react';

// Cantidad con botones − y +. Lo que se escribe se confirma al salir del campo (o con Enter), redondeado
// hacia arriba al paso: con cajas de 12, 20 pasa a 24.
export default function Stepper({value,onChange,label,disabled,step=1,max=1000}:{value:number;onChange:(value:number)=>void;label:string;disabled?:boolean;step?:number;max?:number}) {
  const [draft,setDraft]=useState<string|null>(null);
  const top=Math.max(step,Math.floor(max/step)*step);
  const set=(next:number)=>onChange(Math.max(step,Math.min(top,Math.ceil(Math.round(next||0)/step)*step)));
  const commit=()=>{if(draft!==null&&draft!=='')set(Number(draft));setDraft(null);};
  return <span className="p-op-stepper"><button type="button" onClick={()=>set(value-step)} disabled={disabled||value<=step} aria-label="Una unidad menos"><Minus aria-hidden="true"/></button><input inputMode="numeric" value={draft??String(value)} onFocus={event=>event.target.select()} onChange={event=>setDraft(event.target.value.replace(/\D/g,'').slice(0,7))} onBlur={commit} onKeyDown={event=>{if(event.key==='Enter')commit();}} disabled={disabled} aria-label={label}/><button type="button" onClick={()=>set(value+step)} disabled={disabled||value>=top} aria-label="Una unidad más"><Plus aria-hidden="true"/></button></span>;
}
