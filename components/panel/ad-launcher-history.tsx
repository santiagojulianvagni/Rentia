'use client';

import { useState } from 'react';
import { BellRing, ExternalLink, Pause, Play } from 'lucide-react';
import type { AdAction } from '../../lib/ad-control';
import { adsManagerAdUrl, type AdLaunch } from '../../lib/ad-launch';
import { adStatusText, FORMAT_NAME } from '../../lib/launched-ads';
import { dateTimeLabel } from '../../lib/local-date';
import { call, failureOf, LAUNCH_API, type Failure } from './ad-launcher-api';
import { Refusal } from './ad-launcher-preview';
import { confirmDialog } from './rp-confirm';

type Money=(value:number)=>string;
function Launched({ad,money,onStatus}:{ad:AdLaunch;money:Money;onStatus:(adId:string,status:string)=>void}) {
  const [busy,setBusy]=useState(false),[failure,setFailure]=useState<Failure|null>(null);
  const status=adStatusText(ad.status),action:AdAction|null=status.on===null?null:status.on?'pause':'resume',spent=Number(ad.spend||0);
  async function change() {
    if(!action||busy)return;
    const told=action==='pause'?{title:'¿Pausar este anuncio?',message:`“${ad.name}”\n\nDeja de mostrarse y de gastar. Lo podés volver a activar cuando quieras.`,confirmLabel:'Pausar en Meta',danger:true}
      :{title:'¿Activar este anuncio?',message:`“${ad.name}”\n\nEmpieza a mostrarse y a gastar con el presupuesto de su campaña, si la campaña está activa.`,confirmLabel:'Activar en Meta'};
    if(!await confirmDialog(told))return;
    setBusy(true);setFailure(null);
    try { onStatus(ad.adId,(await call<{status:string}>(`${LAUNCH_API}/watch`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({adId:ad.adId,action})})).status); }
    catch(error) { setFailure(failureOf(error)); }
    setBusy(false);
  }
  return <li className={ad.losing&&status.live?'p-lz-losing':undefined} data-focus={ad.name}><span><b translate="no">{ad.name}</b><small className="p-sub"><span>{FORMAT_NAME[ad.format]}</span> · <span translate="no">{ad.actor}</span> · {dateTimeLabel(ad.at)}</small>
      {spent>0&&<small><span>{`Gastó ${money(spent)}`}</span>{ad.profit!==null&&<> · <span className={ad.profit<0?'p-neg':'p-pos'}>{ad.profit<0?`Va perdiendo ${money(-ad.profit)}`:`Dejó ${money(ad.profit)}`}</span></>}</small>}
      {ad.losing&&status.live&&<small className="p-neg">Ya gastó más de lo que dejan sus ventas. Conviene pausarlo.</small>}
      <Refusal failure={failure}/></span>
    <span className="p-lz-historyEnd">{status.text&&<em className={`p-chip ${status.live?'p-g':'p-n'}`}>{status.text}</em>}{ad.watch&&<BellRing aria-label="Te avisamos si pierde plata" role="img"/>}
      {action&&<button type="button" className={`p-btn p-small${ad.losing&&status.live?' p-primary':''}`} disabled={busy} onClick={()=>void change()} aria-label={`${action==='pause'?'Pausar':'Activar'}: ${ad.name}`}>{action==='pause'?<Pause aria-hidden="true"/>:<Play aria-hidden="true"/>}{busy?'Cambiando…':action==='pause'?'Pausar':'Activar'}</button>}
      <a className="p-btn p-small" href={adsManagerAdUrl(ad.accountId,ad.adId)} target="_blank" rel="noreferrer">Ver en Meta<ExternalLink aria-hidden="true"/></a></span></li>;
}

// Los anuncios creados desde Rentia: cuánto gastaron contra lo que dejaron, y el botón para pausarlos o activarlos.
export default function AdLauncherHistory({ads,money,onStatus}:{ads:AdLaunch[];money:Money;onStatus:(adId:string,status:string)=>void}) {
  if(!ads.length)return null;
  const known=ads.some(ad=>Number(ad.spend||0)>0);
  return <div className="p-card p-reveal p-lz-history"><span className="p-eyebrowS">ANUNCIOS CREADOS DESDE RENTIA</span><ul>{[...ads].sort((a,b)=>Number(b.losing&&b.status==='ACTIVE')-Number(a.losing&&a.status==='ACTIVE')).map(ad=><Launched key={ad.id} ad={ad} money={money} onStatus={onStatus}/>)}</ul>
    {known&&<small className="p-sub">Ganancia estimada desde que se creó cada uno, con las ventas que informa Meta y tus costos.</small>}</div>;
}
