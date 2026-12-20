'use client';

import { useEffect, useState } from 'react';

// Interruptor de Renti con IA para la tienda. Solo aparece si Renti existe para esta tienda
// (lanzamiento gradual). Lo cambia el propietario o un administrador.
type Switch={offered:boolean;enabled:boolean;canManage:boolean};

export default function RentiSettings() {
  const [state,setState]=useState<Switch|null>(null);
  const [saving,setSaving]=useState(false);
  const [message,setMessage]=useState('');
  useEffect(()=>{fetch('/api/account/assistant',{cache:'no-store'}).then(response=>response.ok?response.json():null).then(data=>{ if(data&&typeof data.enabled==='boolean') setState(data as Switch); }).catch(()=>{});},[]);
  if(!state?.offered)return null;
  async function toggle() {
    if(!state||!state.canManage||saving)return;
    const enabled=!state.enabled;
    setSaving(true);setMessage('');
    try {
      const response=await fetch('/api/account/assistant',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({enabled})});
      const data=await response.json().catch(()=>null) as {enabled?:boolean}|null;
      if(!response.ok||typeof data?.enabled!=='boolean')throw new Error();
      setState(current=>current&&{...current,enabled:data.enabled!});
      setMessage(data.enabled?'Renti quedó prendido.':'Renti quedó apagado.');
      window.dispatchEvent(new Event('rentia:ai-switch'));
    } catch {setMessage('No pudimos guardar el cambio. Probá de nuevo.');}
    finally {setSaving(false);}
  }
  return <div className="p-card p-reveal" style={{marginTop:18}}>
    <div className="p-cardHead"><div><span className="p-eyebrowS">CONFIGURACIÓN</span><h3>Renti con IA</h3></div></div>
    <div style={{display:'flex',alignItems:'center',gap:12}}>
      <button type="button" role="switch" aria-checked={state.enabled} aria-labelledby="renti-switch-label" className={`p-switch${state.enabled?' p-on':''}`} disabled={!state.canManage||saving} onClick={()=>void toggle()}/>
      <b id="renti-switch-label">Usar Renti en esta tienda</b>
    </div>
    <p className="p-sub" style={{margin:'10px 0 0'}}>Cuando está prendido, para responder tus preguntas y armar «Renti te avisa» mandamos un resumen de los números de tu tienda (sin datos de tus compradores) a Anthropic, la empresa que hace Claude. Si lo apagás, no mandamos nada más y el resto de Rentia funciona igual.</p>
    {(message||!state.canManage)&&<p className="p-sub" role="status" style={{margin:'8px 0 0'}}>{message||'Solo el propietario o un administrador pueden cambiarlo.'}</p>}
  </div>;
}
