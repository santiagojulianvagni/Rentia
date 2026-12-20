'use client';

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Info } from 'lucide-react';
import { noBaseExplanation, noBaseReason } from '../../lib/period-compare';
import '../../app/panel/area-comparaciones.css';

type PreviousTotals={totalOrders:number;totalRevenue:number}|null|undefined;

// El globo arranca en el borde izquierdo de la pastilla; si así se sale de la pantalla (por ejemplo, en el
// celular con la pastilla a la derecha del número grande), se corre a la izquierda lo justo para entrar.
function useTipPlacement() {
  const wrap=useRef<HTMLSpanElement>(null);
  const place=useCallback(()=>{
    const node=wrap.current,tip=node?.querySelector<HTMLElement>('.p-cmp-tip');
    if(!node||!tip)return;
    const margin=12,left=node.getBoundingClientRect().left,room=document.documentElement.clientWidth;
    const shift=Math.max(margin-left,Math.min(0,room-margin-left-tip.offsetWidth));
    tip.style.left=`${Math.round(shift)}px`;
  },[]);
  useEffect(()=>{
    place();
    window.addEventListener('resize',place);
    return ()=>window.removeEventListener('resize',place);
  },[place]);
  // En pantallas táctiles no hay "pasar el mouse": tocar la pastilla abre o cierra el globo, y tocar
  // en cualquier otro lado lo cierra. Dentro de una tarjeta que es botón, el toque no la activa.
  const [open,setOpen]=useState(false);
  useEffect(()=>{
    if(!open)return;
    const close=(event:PointerEvent)=>{if(!wrap.current?.contains(event.target as Node))setOpen(false);};
    document.addEventListener('pointerdown',close);
    return ()=>document.removeEventListener('pointerdown',close);
  },[open]);
  const toggle=(event:React.MouseEvent)=>{event.preventDefault();event.stopPropagation();place();setOpen(value=>!value);};
  return {wrap,place,open,toggle};
}

// ¿La pantalla es táctil (sin mouse)? Se decide después de montar, así el HTML del servidor no cambia.
export function useTouchScreen() {
  const [touch,setTouch]=useState(false);
  useEffect(()=>{
    if(typeof window.matchMedia!=='function')return;
    const query=window.matchMedia('(hover: none)');
    const update=()=>setTouch(query.matches);
    update();
    query.addEventListener?.('change',update);
    return ()=>query.removeEventListener?.('change',update);
  },[]);
  return touch;
}

// Pastilla neutra "Sin base para comparar": al pasar el mouse (o al tocarla en el celular) explica
// que el período anterior tuvo muy pocas ventas y cuándo vuelve la comparación.
// inButton: la pastilla va dentro de una tarjeta que ya es un botón (tarjetas del Dashboard); ahí no
// puede ser enfocable por separado y el globo se lee como descripción de la tarjeta.
export function NoBasePill({previous,who='El período anterior',label='Sin base para comparar',inButton=false}:{previous:PreviousTotals;who?:string;label?:string;inButton?:boolean}) {
  const id=useId(),reason=noBaseReason(previous,who),rest=noBaseExplanation(previous,who).slice(reason.length).trim();
  const {wrap,place,open,toggle}=useTipPlacement();
  return <span className={`p-cmp-tipWrap ${open?'p-cmp-open':''}`} tabIndex={inButton?undefined:0} aria-describedby={inButton?undefined:id} ref={wrap} onPointerEnter={place} onFocus={place} onClick={toggle}>
    <span className="p-cmp-noBase"><Info aria-hidden="true"/>{label}</span>
    <span className="p-cmp-tip" role="tooltip" id={id}><strong>{reason}</strong> {rest}</span>
  </span>;
}

// Pastilla con una frase de explicación en un globo (por ejemplo, "Pasaste de ganar $ X a perder $ Y").
export function TipChip({className,tip,children}:{className:string;tip:string;children:React.ReactNode}) {
  const id=useId();
  const {wrap,place,open,toggle}=useTipPlacement();
  return <span className={`p-cmp-tipWrap ${open?'p-cmp-open':''}`} tabIndex={0} aria-describedby={id} ref={wrap} onPointerEnter={place} onFocus={place} onClick={toggle}>
    <span className={`${className} p-cmp-chip`}>{children}</span>
    <span className="p-cmp-tip" role="tooltip" id={id}>{tip}</span>
  </span>;
}
