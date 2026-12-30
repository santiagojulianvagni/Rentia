'use client';

import { useState } from 'react';
import { confirmDialog } from './rp-confirm';

// Prender o apagar a Renti en toda la tienda, desde su propio chat. Solo lo ve el propietario o un administrador.
const WHAT='Para responder tus preguntas y armar «Renti te avisa» mandamos un resumen de los números de tu tienda (sin datos de tus compradores) a Anthropic, la empresa que hace Claude.';

export default function RentiSwitch({enabled}:{enabled:boolean}) {
  const [saving,setSaving]=useState(false),[error,setError]=useState('');
  async function change() {
    if(enabled&&!await confirmDialog({title:'¿Apagar a Renti en esta tienda?',message:`${WHAT} Si lo apagás, no mandamos nada más y nadie de tu equipo lo ve. Lo volvés a prender desde acá.`,confirmLabel:'Apagar'}))return;
    setSaving(true);setError('');
    try {
      const response=await fetch('/api/account/assistant',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({enabled:!enabled})});
      if(!response.ok)throw new Error();
      window.dispatchEvent(new Event('rentia:ai-switch'));
    }catch{setError('No pudimos guardar el cambio. Probá de nuevo.');}
    finally{setSaving(false);}
  }
  if(enabled)return <><button type="button" className="p-askSwitch" disabled={saving} onClick={()=>void change()}>Apagar a Renti</button>{error&&<span role="alert">{error}</span>}</>;
  return <div className="p-askOff"><b>Renti está apagado en esta tienda</b><p>{WHAT}</p><button type="button" className="p-btn p-primary" disabled={saving} onClick={()=>void change()}>{saving?'Prendiendo…':'Prender a Renti'}</button>{error&&<p role="alert">{error}</p>}</div>;
}
