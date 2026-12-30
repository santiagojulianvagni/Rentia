'use client';

import { useState, type FormEvent } from 'react';
import { X } from 'lucide-react';

// Pedir una propuesta de Enterprise: le llega a Rentia con las ventas de la tienda. No cambia el plan ni cobra nada.
export function EnterpriseDialog({onDone,onClose}:{onDone:(askedAt:string)=>void;onClose:()=>void}) {
  const [phone,setPhone]=useState(''),[message,setMessage]=useState(''),[sending,setSending]=useState(false),[error,setError]=useState('');
  async function send(event:FormEvent) {
    event.preventDefault();setSending(true);setError('');
    try {
      const response=await fetch('/api/subscription/enterprise',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({phone,message})});
      const result=await response.json().catch(()=>({})) as {enterpriseAskedAt?:string;error?:string};
      if(response.ok&&result.enterpriseAskedAt){onDone(result.enterpriseAskedAt);return;}
      setError(result.error==='too_many_requests'?'Ya nos llegó tu pedido. Te escribimos por mail.':'No pudimos mandar tu pedido. Escribinos a hola@rentiaapp.com.');
    } catch {setError('No pudimos mandar tu pedido. Revisá tu conexión.');}
    setSending(false);
  }
  return <><button type="button" className="p-scrim p-open" onClick={sending?undefined:onClose} aria-label="Cerrar"/>
    <form className="p-modal p-open" role="dialog" aria-modal="true" aria-labelledby="enterprise-title" onSubmit={event=>void send(event)}>
      <div className="p-drawerHead"><div><h3 id="enterprise-title">Pedir una propuesta</h3><span className="p-sub">Para tiendas con más de 10.000 ventas por mes</span></div><button type="button" className="p-iconBtn" onClick={onClose} disabled={sending} aria-label="Cerrar"><X className="p-i" aria-hidden="true"/></button></div>
      <div className="p-drawerBody">
        <p className="p-note" style={{margin:'0 0 14px'}}>Nos llega el nombre de tu tienda, tu mail y cuánto vendés por mes. Te contestamos por mail. No cambia tu plan ni se te cobra nada.</p>
        <label className="p-field"><span className="p-fieldLabel">Teléfono (opcional)</span><span className="p-input"><input type="tel" value={phone} maxLength={40} autoComplete="tel" onChange={event=>setPhone(event.target.value)}/></span></label>
        <label className="p-field" style={{marginTop:14}}><span className="p-fieldLabel">Qué necesitás (opcional)</span><textarea className="p-pl-text" rows={4} value={message} maxLength={600} onChange={event=>setMessage(event.target.value)}/></label>
        {error&&<p className="p-warnLine" role="alert">{error}</p>}
      </div>
      <div className="p-drawerFoot"><button type="button" className="p-btn p-ghost" onClick={onClose} disabled={sending}>Cancelar</button><button type="submit" className="p-btn p-primary" disabled={sending}>{sending?'Mandando…':'Mandar pedido'}</button></div>
    </form></>;
}
