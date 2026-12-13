'use client';
import {RefreshCw} from 'lucide-react';
import {useCallback,useEffect,useRef,useState,type CSSProperties} from 'react';
import {ConnectionUpdatedAt} from './connection-status';
import {confirmDialog} from './panel/rp-confirm';
import MetaAccountPicker from './meta-account-picker';
import {automaticSyncDue,type ConnectionSync} from '../lib/connection-health';

type TiktokAccount={external_account_id:string;name:string;currency:string;timezone_name:string|null;account_status:string|null;selected:number};
export type TiktokStatus={available:boolean;connection:{connectedAt:string}|null;accounts:TiktokAccount[];selected:TiktokAccount|null;sync:(ConnectionSync&{last_started_at?:string|null})|null};
export type TiktokAdsState={status:TiktokStatus|null;syncing:boolean;message:string;sync:(silent?:boolean)=>Promise<void>;changeAccount:(accountId:string)=>Promise<void>;disconnect:()=>Promise<void>};

// TikTok Ads en el panel, igual que Meta: se actualiza al abrir Rentia, cada 15 minutos y al volver
// a la pestaña mientras la estás usando. Sin las credenciales de la app en el servidor no hace nada.
export function useTiktokAds(canManage:boolean,onChanged:()=>unknown):TiktokAdsState {
  const [status,setStatus]=useState<TiktokStatus|null>(null);
  const [syncing,setSyncing]=useState(false),[message,setMessage]=useState('');
  const changed=useRef(onChanged),manage=useRef(canManage),busy=useRef(false),latest=useRef<TiktokStatus|null>(null);
  useEffect(()=>{changed.current=onChanged;manage.current=canManage;},[onChanged,canManage]);

  const load=useCallback(async()=>{
    const response=await fetch('/api/integrations/tiktok/status',{cache:'no-store'}).catch(()=>null);
    const value=response?.ok?await response.json() as TiktokStatus:null;
    if(value){latest.current=value;setStatus(value);}
    return value;
  },[]);

  const sync=useCallback(async(silent=false)=>{
    if(busy.current||!manage.current||!latest.current?.connection)return;
    busy.current=true;setSyncing(true);if(!silent)setMessage('Sincronizando campañas y resultados de TikTok…');
    try {
      const response=await fetch('/api/sync/tiktok',{method:'POST'});
      const result=await response.json().catch(()=>({})) as {campaigns?:number;insights?:number;error?:string};
      if(response.ok){if(!silent)setMessage(`Listo: ${result.campaigns||0} campañas y ${result.insights||0} registros diarios actualizados.`);await changed.current();}
      else setMessage(result.error||'No pudimos sincronizar TikTok Ads.');
    } catch { setMessage('No pudimos consultar TikTok Ads. Revisá la conexión e intentá nuevamente.'); }
    finally { busy.current=false;setSyncing(false);await load(); }
  },[load]);

  const changeAccount=useCallback(async(accountId:string)=>{
    if(busy.current||!manage.current)return;
    busy.current=true;setSyncing(true);setMessage('Cambiando cuenta publicitaria y sincronizando…');
    try {
      const response=await fetch('/api/integrations/tiktok/accounts',{method:'PUT',headers:{'content-type':'application/json'},body:JSON.stringify({accountId})});
      if(response.ok){setMessage('Cuenta publicitaria actualizada.');await changed.current();}
      else {const result=await response.json().catch(()=>({})) as {error?:string};setMessage(result.error||'No pudimos cambiar la cuenta publicitaria.');}
    } catch { setMessage('No pudimos cambiar la cuenta publicitaria. Revisá la conexión e intentá nuevamente.'); }
    finally { busy.current=false;setSyncing(false);await load(); }
  },[load]);

  const disconnect=useCallback(async()=>{
    if(!await confirmDialog({title:'¿Desconectar TikTok Ads?',message:'Rentia deja de leer tus campañas y borra el permiso guardado. Lo que ya se importó queda en tu cuenta. Podés volver a conectarla cuando quieras.',confirmLabel:'Desconectar',danger:true}))return;
    const response=await fetch('/api/integrations/tiktok/disconnect',{method:'POST'}).catch(()=>null);
    if(response?.ok)window.location.assign('/panel?section=integraciones&disconnected=tiktok');
    else setMessage('No pudimos desconectar TikTok Ads. Probá de nuevo en unos minutos.');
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

// Tarjeta de TikTok Ads en Integraciones. Mientras la app de TikTok no esté aprobada y configurada
// en el servidor se ve como "Próximamente", igual que antes.
export function TiktokIntegration({state,canManage,translate=(value:string)=>value,index=4}:{state:TiktokAdsState;canManage:boolean;translate?:(value:string)=>string;index?:number}) {
  const t=translate,{status,syncing,message}=state;
  const style={'--i':index} as CSSProperties;
  if(!status?.available&&!status?.connection) return <div className="p-card p-reveal p-integCard p-integSoon" style={style}><div className="p-integ"><img className="p-logo32 p-lg" src="/brands/tiktok.png" alt=""/><div className="p-meta"><b>TikTok Ads</b><span className="p-chip p-n">{t('Próximamente')}</span><p>{t('Inversión y ventas atribuidas de tus campañas en TikTok.')}</p></div><div className="p-actions"><button type="button" className="p-btn" disabled>{t('Próximamente')}</button></div></div></div>;

  const connected=Boolean(status.connection),accounts=status.accounts||[];
  return <div className="p-card p-reveal p-integCard" style={style}><div className="p-integ"><img className="p-logo32 p-lg" src="/brands/tiktok.png" alt=""/>
    <div className="p-meta"><b>TikTok Ads</b>{connected&&<span className="p-chip p-g">✓ {t('Conectada')}</span>}
      <p>{t('Inversión, compras atribuidas, ROAS, CPA y rendimiento por campaña.')}</p>
      <small>{connected?`${status.selected?.name||t('Cuenta conectada')} · ${syncing?t('actualizando'):t('sincronización periódica mientras usás Rentia')}`:t('OAuth 2 · permisos de solo lectura')}</small>
      {connected&&<ConnectionUpdatedAt value={status.sync?.last_completed_at}/>}
      {connected&&!!accounts.length&&<div className="p-metaPick"><span><b style={{color:'var(--text)'}}>{t('Cuenta publicitaria que mide Rentia')}</b><br/>{accounts.length>1?t(`Encontramos ${accounts.length} cuentas publicitarias. Elegí la que querés medir; podés cambiarla cuando quieras.`):t('Es la única cuenta publicitaria de tu usuario de TikTok.')}</span><MetaAccountPicker logo="/brands/tiktok.png" accounts={accounts} value={status.selected?.external_account_id||''} onChange={accountId=>void state.changeAccount(accountId)} disabled={syncing||!canManage}/>{message&&<small aria-live="polite">{t(message)}</small>}</div>}
      {connected&&!accounts.length&&<small className="p-sub">{t('No encontramos cuentas publicitarias en tu usuario de TikTok. Revisá que tenga acceso a una cuenta en TikTok Ads Manager y volvé a conectar.')}</small>}
      {connected&&!accounts.length&&message&&<small aria-live="polite">{t(message)}</small>}
      {!connected&&message&&<small aria-live="polite">{t(message)}</small>}
    </div>
    <div className="p-actions">{connected
      ?<><button type="button" className={`p-btn ${syncing?'p-spin':''}`} onClick={()=>void state.sync()} disabled={syncing||!canManage}><RefreshCw className="p-i" aria-hidden="true"/>{syncing?t('Actualizando…'):t('Actualizar ahora')}</button>{canManage&&<button type="button" className="p-btn" onClick={()=>void state.disconnect()}>{t('Desconectar')}</button>}</>
      :canManage?<a className="p-btn p-primary" href="/api/integrations/tiktok/start">{t('Conectar')}</a>:<small className="p-sub">{t('Solo quien administra la cuenta puede conectarla.')}</small>}
    </div>
  </div></div>;
}
