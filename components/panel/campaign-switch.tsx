'use client';

import { useState } from 'react';
import { Pause, Play, ShieldCheck } from 'lucide-react';
import { adActionFor, adConfirmText, adControlError, type AdControl, type AdRefusal } from '../../lib/ad-control';
import { dateTimeLabel } from '../../lib/local-date';
import { confirmDialog } from './rp-confirm';
import '../../app/panel/area-publicidad.css';

export type CampaignSwitchProps={campaignId:string;name:string;status:string|null|undefined;profit:number|null;dailyBudget:number|null;period:string;money:(value:number)=>string;isNew?:boolean;onChanged:(control:AdControl)=>Promise<unknown>|void};

// Botón para pausar o volver a activar una campaña de Meta. Siempre pregunta antes.
export function CampaignSwitch({campaignId,name,status,profit,dailyBudget,period,money,isNew,onChanged}:CampaignSwitchProps) {
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [refusal,setRefusal]=useState<AdRefusal|null>(null);
  const action=adActionFor(status);
  if(!action)return null;
  async function run() {
    if(busy||!action)return;
    setError('');setRefusal(null);
    if(!await confirmDialog({...adConfirmText({action,name,profit,dailyBudget,period,money,isNew}),danger:action==='pause'}))return;
    setBusy(true);
    try {
      const response=await fetch('/api/ads/control',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({campaignId,action})});
      const result=await response.json().catch(()=>({})) as {ok?:boolean;error?:string;meta?:AdRefusal;control?:AdControl};
      if(!response.ok||!result.ok||!result.control){setError(adControlError(result.error));setRefusal(result.meta||null);}
      else await onChanged(result.control);
    } catch { setError('No sabemos si el cambio llegó a Meta. Fijate en el Administrador de anuncios antes de volver a intentar.'); }
    setBusy(false);
  }
  return <span className="p-pg-switch">
    <button type="button" className="p-btn p-small" disabled={busy} onClick={()=>void run()} aria-label={`${action==='pause'?'Pausar':'Activar'}: ${name}`}>{action==='pause'?<Pause aria-hidden="true"/>:<Play aria-hidden="true"/>}{busy?'Cambiando…':action==='pause'?'Pausar':'Activar'}</button>
    {error&&<small className="p-neg" role="alert">{error}</small>}
    {error&&refusal&&(refusal.message||refusal.code)&&<small className="p-muted">{refusal.message&&<><b>Respuesta de Meta:</b> <span>{refusal.message}</span> </>}{refusal.code&&<span>Código {refusal.code}</span>}</small>}
  </span>;
}

// Antes de poder usar el botón, Meta tiene que dar un permiso más.
export function CampaignControlNotice({control}:{control:AdControl|undefined}) {
  if(control?.state!=='needs-permission')return null;
  return <div className="p-notice p-pg-permission"><ShieldCheck aria-hidden="true"/><div><b>Pausá tus campañas desde acá</b><p>Meta te va a pedir un permiso más. Rentia nunca cambia una campaña sola: siempre lo tocás y lo confirmás vos.</p></div><a className="p-btn p-small p-primary" href="/api/integrations/meta/start?control=1">Dar permiso en Meta</a></div>;
}

export function CampaignChanges({control}:{control:AdControl|undefined}) {
  if(!control?.changes.length)return null;
  return <div className="p-card p-reveal p-pg-changes"><span className="p-eyebrowS">CAMBIOS HECHOS DESDE RENTIA</span><ul>{control.changes.map(change=><li key={change.id}><span className={`p-chip ${change.action==='pause'?'p-n':'p-g'}`}>{change.action==='pause'?'Pausada':'Activada'}</span><span><b>{change.name}</b><small className="p-sub">{change.actor} · {dateTimeLabel(change.at)}</small></span></li>)}</ul></div>;
}
