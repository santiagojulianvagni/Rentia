'use client';

import { useLayoutEffect } from 'react';

// El traductor del navegador (el de Google, por ejemplo) mueve los textos de lugar y React deja de encontrarlos:
// la pantalla se rompe con "insertBefore" o "removeChild". Las pantallas de la aplicación ya se ven en español,
// inglés y portugués, así que se le pide que no las toque. Las páginas públicas se pueden seguir traduciendo.
export default function NoBrowserTranslate() {
  // Además de la etiqueta, porque se puede llegar desde una página pública que ya estaba traducida.
  useLayoutEffect(()=>{
    const html=document.documentElement;
    html.setAttribute('translate','no');html.classList.add('notranslate');
    return ()=>{ html.removeAttribute('translate');html.classList.remove('notranslate'); };
  },[]);
  return <meta name="google" content="notranslate"/>;
}
