'use client';

import { useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { termsDateLabel, type TermsStatus } from '../../lib/terms-acceptance';

// "Más tarde" vale hasta cerrar el navegador, y solo para esta versión.
const LATER_KEY='rentia-terms-later';
const linkStyle={color:'var(--cyan)'};

// Aceptación de los Términos y la Política de privacidad en el panel, por persona.
// Sin ninguna aceptación guardada (o ya vigente la versión nueva) es un paso obligatorio, sin cerrar.
// Con una versión anterior aceptada y antes de que rija la nueva, es un aviso que se puede posponer.
export default function TermsGate({terms,onChange}:{terms:TermsStatus;onChange?:(terms:TermsStatus)=>void}) {
  const [status,setStatus]=useState(terms);
  const [checked,setChecked]=useState(false);
  const [saving,setSaving]=useState(false);
  const [error,setError]=useState('');
  const [later,setLater]=useState(()=>window.sessionStorage.getItem(LATER_KEY)===terms.version);

  async function accept() {
    if (saving) return;
    setSaving(true);setError('');
    try {
      const response=await fetch('/api/account/terms',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({version:status.version,accept:true})});
      const data=await response.json().catch(()=>null) as {terms?:TermsStatus;error?:string}|null;
      if (response.ok&&data?.terms) { setStatus(data.terms); onChange?.(data.terms); return; }
      setError(data?.error==='invalid_terms'?'Los términos cambiaron mientras tenías el panel abierto. Recargá la página para ver la versión nueva.':'No pudimos guardar tu aceptación. Revisá tu conexión y volvé a intentarlo.');
    } catch { setError('No pudimos guardar tu aceptación. Revisá tu conexión y volvé a intentarlo.'); }
    finally { setSaving(false); }
  }
  function postpone() {
    window.sessionStorage.setItem(LATER_KEY,status.version);
    setLater(true);
  }

  if (status.accepted) return null;
  const date=termsDateLabel(status.effectiveAt);

  if (status.mustAccept) return <>
    <div className="p-scrim p-open" aria-hidden="true"/>
    <div className="p-modal p-open" role="dialog" aria-modal="true" aria-labelledby="terms-gate-title">
      <div className="p-drawerHead"><div><span className="p-eyebrowS">TÉRMINOS Y PRIVACIDAD</span><h3 id="terms-gate-title">{status.previouslyAccepted?'Actualizamos los términos y la privacidad':'Antes de seguir'}</h3></div></div>
      <div className="p-drawerBody">
        <p className="p-note" style={{margin:'0 0 12px'}}>{status.previouslyAccepted?`Rigen desde el ${date}. Para seguir usando Rentia, revisalos y aceptalos.`:'Para usar Rentia, leé y aceptá los Términos y condiciones y la Política de privacidad.'}</p>
        <label className="p-check"><input type="checkbox" checked={checked} onChange={event=>setChecked(event.target.checked)}/> <span>Leí y acepto los <a href="/terminos" target="_blank" rel="noopener noreferrer" style={linkStyle}>Términos y condiciones</a> y la <a href="/privacidad" target="_blank" rel="noopener noreferrer" style={linkStyle}>Política de privacidad</a>.</span></label>
        {error&&<p className="p-note p-warn" role="alert" style={{margin:'12px 0 0'}}>{error}</p>}
      </div>
      <div className="p-drawerFoot"><button type="button" className="p-btn p-primary" disabled={!checked||saving} onClick={()=>void accept()}>{saving?'Guardando…':'Aceptar y seguir'}</button></div>
    </div>
  </>;

  if (later) return null;
  return <div className="p-banner" role="region" aria-label="Términos actualizados" style={{position:'fixed',left:'50%',bottom:20,transform:'translateX(-50%)',zIndex:55,width:'min(640px,calc(100% - 32px))',margin:0,background:'#0b1726',flexWrap:'wrap'}}>
    <ShieldCheck className="p-i" aria-hidden="true"/>
    <div style={{flex:'1 1 260px'}}>
      <p style={{margin:0}}><b>Actualizamos los términos y la privacidad.</b> {`Rigen desde el ${date}.`}</p>
      <p style={{margin:'4px 0 0'}}><a href="/terminos" target="_blank" rel="noopener noreferrer" style={linkStyle}>Términos y condiciones</a> · <a href="/privacidad" target="_blank" rel="noopener noreferrer" style={linkStyle}>Política de privacidad</a></p>
      {error&&<p className="p-warnLine" role="alert" style={{margin:'6px 0 0'}}>{error}</p>}
    </div>
    <div style={{display:'flex',gap:8}}><button type="button" className="p-btn p-ghost" disabled={saving} onClick={postpone}>Más tarde</button><button type="button" className="p-btn p-primary" disabled={saving} onClick={()=>void accept()}>{saving?'Guardando…':'Acepto'}</button></div>
  </div>;
}
