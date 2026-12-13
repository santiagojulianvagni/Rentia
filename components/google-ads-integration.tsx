'use client';
import {RefreshCw} from 'lucide-react';
import {useCallback,useEffect,useRef,useState,type CSSProperties} from 'react';
import {ConnectionUpdatedAt} from './connection-status';
import {confirmDialog} from './panel/rp-confirm';
import MetaAccountPicker from './meta-account-picker';
import {automaticSyncDue,type ConnectionSync} from '../lib/connection-health';

type GoogleAdsAccount={external_account_id:string;name:string;currency:string;timezone_name:string|null;account_status:string|null;login_customer_id:string|null;selected:number};
export type GoogleAdsStatus={available:boolean;connection:{connectedAt:string}|null;accounts:GoogleAdsAccount[];selected:GoogleAdsAccount|null;sync:(ConnectionSync&{last_started_at?:string|null})|null};
export type GoogleAdsState={status:GoogleAdsStatus|null;syncing:boolean;message:string;sync:(silent?:boolean)=>Promise<void>;changeAccount:(accountId:string)=>Promise<void>;disconnect:()=>Promise<void>};

// Google Ads en el panel, igual que Meta y TikTok: se actualiza al abrir Rentia, cada 15 minutos y al
// volver a la pestaña mientras la estás usando. Sin el cliente OAuth configurado en el servidor no hace nada.
export function useGoogleAds(canManage:boolean,onChanged:()=>unknown):GoogleAdsState {
  const [status,setStatus]=useState<GoogleAdsStatus|null>(null);
  const [syncing,setSyncing]=useState(false),[message,setMessage]=useState('');
  const changed=useRef(onChanged),manage=useRef(canManage),busy=useRef(false),latest=useRef<GoogleAdsStatus|null>(null);
  useEffect(()=>{changed.current=onChanged;manage.current=canManage;},[onChanged,canManage]);

  const load=useCallback(async()=>{
    const response=await fetch('/api/integrations/google/status',{cache:'no-store'}).catch(()=>null);
    const value=response?.ok?await response.json() as GoogleAdsStatus:null;
    if(value){latest.current=value;setStatus(value);}
    return value;
  },[]);

  const sync=useCallback(async(silent=false)=>{
    if(busy.current||!manage.current||!latest.current?.connection)return;
    busy.current=true;setSyncing(true);if(!silent)setMessage('Sincronizando campañas y resultados de Google Ads…');
    try {
      const response=await fetch('/api/sync/google',{method:'POST'});
      const result=await response.json().catch(()=>({})) as {campaigns?:number;insights?:number;error?:string};
      if(response.ok){if(!silent)setMessage(`Listo: ${result.campaigns||0} campañas y ${result.insights||0} registros diarios actualizados.`);await changed.current();}
      else setMessage(result.error||'No pudimos sincronizar Google Ads.');
    } catch { setMessage('No pudimos consultar Google Ads. Revisá la conexión e intentá nuevamente.'); }
    finally { busy.current=false;setSyncing(false);await load(); }
  },[load]);

  const changeAccount=useCallback(async(accountId:string)=>{
    if(busy.current||!manage.current)return;
    busy.current=true;setSyncing(true);setMessage('Cambiando cuenta publicitaria y sincronizando…');
    try {
      const response=await fetch('/api/integrations/google/accounts',{method:'PUT',headers:{'content-type':'application/json'},body:JSON.stringify({accountId})});
      if(response.ok){setMessage('Cuenta publicitaria actualizada.');await changed.current();}
      else {const result=await response.json().catch(()=>({})) as {error?:string};setMessage(result.error||'No pudimos cambiar la cuenta publicitaria.');}
    } catch { setMessage('No pudimos cambiar la cuenta publicitaria. Revisá la conexión e intentá nuevamente.'); }
    finally { busy.current=false;setSyncing(false);await load(); }
  },[load]);

  const disconnect=useCallback(async()=>{
    if(!await confirmDialog({title:'¿Desconectar Google Ads?',message:'Rentia deja de leer tus campañas, borra el permiso guardado y le pide a Google que lo revoque. Lo que ya se importó queda en tu cuenta. Podés volver a conectarla cuando quieras.',confirmLabel:'Desconectar',danger:true}))return;
    const response=await fetch('/api/integrations/google/disconnect',{method:'POST'}).catch(()=>null);
    if(response?.ok)window.location.assign('/panel?section=integraciones&disconnected=google_ads');
    else setMessage('No pudimos desconectar Google Ads. Probá de nuevo en unos minutos.');
  },[]);

  useEffect(()=>{
    let cancelled=false;
    const due=()=>{const value=latest.current;return Boolean(value?.connection&&value.selected&&automaticSyncDue(value.sync));};
    queueMicrotask(()=>void load().then(()=>{if(!cancelled&&due())void sync(true);}));
    const timer=window.setInterval(()=>{if(latest.current?.connection&&document.visibilityState==='visible')void sync(true);},15*60_000);
    const onVisible=()=>{if(document.visibilityState==='visible'&&due())void sync(true);};
    document.addEventListener('visibilitychange',onVisible);
    return ()=>{cancelled=true;window.clearInterval(timer);document.removeEventListener('visibilitychange',onVisible);};
  },[load,sync]);

  return {status,syncing,message,sync,changeAccount,disconnect};
}

// Tarjeta de Google Ads en Integraciones. Mientras el cliente OAuth no esté configurado en el
// servidor se ve como "Próximamente", igual que antes.
export function GoogleAdsIntegration({state,canManage,translate=(value:string)=>value,index=5}:{state:GoogleAdsState;canManage:boolean;translate?:(value:string)=>string;index?:number}) {
  const t=translate,{status,syncing,message}=state;
  const style={'--i':index} as CSSProperties;
  if(!status?.available&&!status?.connection) return <div className="p-card p-reveal p-integCard p-integSoon" style={style}><div className="p-integ"><img className="p-logo32 p-lg" src="/brands/google-ads.png" alt=""/><div className="p-meta"><b>Google Ads</b><span className="p-chip p-n">{t('Próximamente')}</span><p>{t('Inversión, conversiones y ROAS de Google Ads.')}</p></div><div className="p-actions"><button type="button" className="p-btn" disabled>{t('Próximamente')}</button></div></div></div>;

  const connected=Boolean(status.connection),accounts=status.accounts||[];
  return <div className="p-card p-reveal p-integCard" style={style}><div className="p-integ"><img className="p-logo32 p-lg" src="/brands/google-ads.png" alt=""/>
    <div className="p-meta"><b>Google Ads</b>{connected&&<span className="p-chip p-g">✓ {t('Conectada')}</span>}
      <p>{t('Inversión, conversiones y ROAS de Google Ads.')}</p>
      <small>{connected?`${status.selected?.name||t('Cuenta conectada')} · ${syncing?t('actualizando'):t('sincronización periódica mientras usás Rentia')}`:t('OAuth 2 · Rentia solo lee el gasto y los resultados')}</small>
      {connected&&<ConnectionUpdatedAt value={status.sync?.last_completed_at}/>}
      {connected&&!!accounts.length&&<div className="p-metaPick"><span><b style={{color:'var(--text)'}}>{t('Cuenta publicitaria que mide Rentia')}</b><br/>{accounts.length>1?t(`Encontramos ${accounts.length} cuentas publicitarias. Elegí la que querés medir; podés cambiarla cuando quieras.`):t('Es la única cuenta publicitaria de tu usuario de Google.')}</span><MetaAccountPicker logo="/brands/google-ads.png" accounts={accounts} value={status.selected?.external_account_id||''} onChange={accountId=>void state.changeAccount(accountId)} disabled={syncing||!canManage}/>{message&&<small aria-live="polite">{t(message)}</small>}</div>}
      {connected&&!accounts.length&&<small className="p-sub">{t('No encontramos cuentas de Google Ads con campañas en tu usuario de Google (las cuentas de administrador no se pueden medir). Revisá que tenga acceso a una cuenta en Google Ads y volvé a conectar.')}</small>}
      {connected&&!accounts.length&&message&&<small aria-live="polite">{t(message)}</small>}
      {!connected&&message&&<small aria-live="polite">{t(message)}</small>}
    </div>
    <div className="p-actions">{connected
      ?<><button type="button" className={`p-btn ${syncing?'p-spin':''}`} onClick={()=>void state.sync()} disabled={syncing||!canManage}><RefreshCw className="p-i" aria-hidden="true"/>{syncing?t('Actualizando…'):t('Actualizar ahora')}</button>{canManage&&<button type="button" className="p-btn" onClick={()=>void state.disconnect()}>{t('Desconectar')}</button>}</>
      :canManage?<a className="p-btn p-primary" href="/api/integrations/google/start">{t('Conectar')}</a>:<small className="p-sub">{t('Solo quien administra la cuenta puede conectarla.')}</small>}
    </div>
  </div></div>;
}
