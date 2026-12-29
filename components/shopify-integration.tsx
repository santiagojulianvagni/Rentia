'use client';
import {useCallback,useEffect,useRef,useState} from 'react';

type ShopifyStatus={available:boolean;installUrl?:string|null;connection:{shop:string;connectedAt:string}|null;sync:{status?:string|null;last_completed_at?:string|null;last_error?:string|null;orders_synced?:number|null;products_synced?:number|null;webhook_status?:string|null}|null};
type SyncResult={pending?:boolean;orders?:number;products?:number};

// Shopify en Integraciones: conectada, sigue la importación hasta terminar.
export function useShopifySync(canManage:boolean,onChanged:()=>unknown) {
  const [syncing,setSyncing]=useState(false),[message,setMessage]=useState('');
  const changed=useRef(onChanged),busy=useRef(false);
  useEffect(()=>{changed.current=onChanged;},[onChanged]);

  const load=useCallback(async()=>{
    const response=await fetch('/api/integrations/shopify/status',{cache:'no-store'}).catch(()=>null);
    const value=response?.ok?await response.json() as ShopifyStatus:null;
    return value;
  },[]);

  // Trae los datos por partes: cada llamada avanza un tramo y el panel sigue mientras falte.
  const sync=useCallback(async(automatic:boolean)=>{
    if(busy.current||!canManage)return;
    busy.current=true;setSyncing(true);if(!automatic)setMessage('');
    try {
      for(let round=0;round<40;round++){
        const response=await fetch('/api/sync/shopify',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({automatic:automatic||round>0}),signal:AbortSignal.timeout(120000)});
        const result=await response.json().catch(()=>({})) as SyncResult&{error?:string};
        if(!response.ok){setMessage(result.error||'No pudimos actualizar Shopify. Probá de nuevo en unos minutos.');break;}
        await changed.current();
        if(!result.pending){if(!automatic)setMessage('Shopify está al día.');break;}
        setMessage(`Trayendo tus datos de Shopify: ${result.products||0} productos y ${result.orders||0} ventas hasta ahora…`);
      }
    } catch { setMessage('No pudimos actualizar Shopify. Probá de nuevo en unos minutos.'); }
    finally { busy.current=false;setSyncing(false); }
  },[canManage]);

  useEffect(()=>{
    let cancelled=false;
    queueMicrotask(()=>void load().then(value=>{
      if(cancelled||!value?.connection)return;
      // Recién conectada o con la importación a medias: se sigue sola.
      const stale=!value.sync?.last_completed_at||Date.now()-Date.parse(value.sync.last_completed_at)>20*60*1000||value.sync.status==='pending';
      if(stale)void sync(true);
    }));
    return ()=>{cancelled=true;};
  },[load,sync]);

  return {running:syncing,message,run:()=>sync(false)};
}
