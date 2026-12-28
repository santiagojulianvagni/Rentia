'use client';

import { useEffect } from 'react';
import '../../app/panel/area-acciones.css';

// Al llegar desde una acción («Ver la campaña»), baja hasta esa fila y la marca unos segundos. La fila se busca por
// su data-focus; si la sección todavía está cargando, espera hasta 10 segundos. Si la persona ya se movió, no molesta.
export default function FocusFlash({target}:{target:string}) {
  useEffect(()=>{
    let clear=0,found:HTMLElement|undefined;
    const started=Date.now(),stop=()=>window.clearInterval(timer);
    const timer=window.setInterval(()=>{
      found=[...document.querySelectorAll<HTMLElement>('.p-root [data-focus]')].find(node=>node.dataset.focus===target&&node.offsetParent!==null);
      if(!found){if(Date.now()-started>10_000)stop();return;}
      stop();
      found.scrollIntoView({block:'center',behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
      found.classList.add('p-focusFlash');
      clear=window.setTimeout(()=>found?.classList.remove('p-focusFlash'),5000);
    },250);
    const moves=['wheel','touchmove'] as const;
    for(const name of moves)window.addEventListener(name,stop,{passive:true,once:true});
    return ()=>{stop();window.clearTimeout(clear);found?.classList.remove('p-focusFlash');for(const name of moves)window.removeEventListener(name,stop);};
  },[target]);
  return null;
}
