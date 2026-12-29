'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import {automaticSyncDue,type ConnectionSync} from '../lib/connection-health';

type TiktokAccount={external_account_id:string;name:string;currency:string;timezone_name:string|null;account_status:string|null;selected:number};
export type TiktokStatus={available:boolean;connection:{connectedAt:string}|null;accounts:TiktokAccount[];selected:TiktokAccount|null;sync:(ConnectionSync&{last_started_at?:string|null})|null};
export type TiktokAdsState={status:TiktokStatus|null;syncing:boolean;message:string;sync:(silent?:boolean)=>Promise<void>;changeAccount:(accountId:string)=>Promise<void>};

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

  useEffect(()=>{
    let cancelled=false;
    const due=()=>{const value=latest.current;return Boolean(value?.connection&&value.selected&&automaticSyncDue(value.sync));};
    queueMicrotask(()=>void load().then(()=>{if(!cancelled&&due())void sync(true);}));
    const timer=window.setInterval(()=>{if(latest.current?.connection&&document.visibilityState==='visible')void sync(true);},15*60_000);
    const onVisible=()=>{if(document.visibilityState==='visible'&&due())void sync(true);};
    document.addEventListener('visibilitychange',onVisible);
    return ()=>{cancelled=true;window.clearInterval(timer);document.removeEventListener('visibilitychange',onVisible);};
  },[load,sync]);

  return {status,syncing,message,sync,changeAccount};
}
