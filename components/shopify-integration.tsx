'use client';
import {RefreshCw} from 'lucide-react';
import {useCallback,useEffect,useRef,useState,type CSSProperties} from 'react';
import {ConnectionUpdatedAt} from './connection-status';
import {confirmDialog} from './panel/rp-confirm';

type ShopifyStatus={available:boolean;installUrl?:string|null;connection:{shop:string;connectedAt:string}|null;sync:{status?:string|null;last_completed_at?:string|null;last_error?:string|null;orders_synced?:number|null;products_synced?:number|null;webhook_status?:string|null}|null};
type SyncResult={pending?:boolean;orders?:number;products?:number};

// Tarjeta de Shopify en Integraciones. Mientras la app de Shopify no esté configurada en el
// servidor se muestra como "Próximamente". Conectada, sigue la importación hasta terminar.
export function ShopifyIntegration({canManage,onChanged,translate=(value:string)=>value,index=3}:{canManage:boolean;onChanged:()=>unknown;translate?:(value:string)=>string;index?:number}) {
  const t=translate;
  const [status,setStatus]=useState<ShopifyStatus|null>(null);
  const [shop,setShop]=useState(''),[syncing,setSyncing]=useState(false),[message,setMessage]=useState('');
  const changed=useRef(onChanged),busy=useRef(false);
  useEffect(()=>{changed.current=onChanged;},[onChanged]);

  const load=useCallback(async()=>{
    const response=await fetch('/api/integrations/shopify/status',{cache:'no-store'}).catch(()=>null);
    const value=response?.ok?await response.json() as ShopifyStatus:null;
    if(value)setStatus(value);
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
    finally { busy.current=false;setSyncing(false);await load(); }
  },[canManage,load]);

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

  async function disconnect() {
    if(!await confirmDialog({title:'Desconectar Shopify',message:'Rentia deja de leer tu tienda de Shopify y borra el permiso guardado. Lo que ya se importó queda en tu cuenta. Para quitar la app del todo, desinstalala también desde el administrador de Shopify.',confirmLabel:'Desconectar',danger:true}))return;
    const response=await fetch('/api/integrations/shopify/disconnect',{method:'POST'}).catch(()=>null);
    setMessage(response?.ok?'Shopify se desconectó. Rentia ya no lee tu tienda.':'No pudimos desconectar Shopify. Probá de nuevo.');
    await load();await changed.current();
  }

  function connect(event:{preventDefault():void}) {
    event.preventDefault();
    if(status?.installUrl){window.location.assign(status.installUrl);return;}
    if(!shop.trim()){setMessage('Escribí el nombre de tu tienda de Shopify.');return;}
    window.location.assign(`/api/integrations/shopify/start?shop=${encodeURIComponent(shop.trim())}`);
  }

  const style={'--i':index} as CSSProperties;
  if(!status?.available&&!status?.connection) return <div className="p-card p-reveal p-integCard p-integSoon" style={style}><div className="p-integ"><img className="p-logo32 p-lg" src="/brands/shopify.svg" alt=""/><div className="p-meta"><b>Shopify</b><span className="p-chip p-n">{t('Próximamente')}</span><p>{t('Ventas, productos y costos de tu tienda Shopify.')}</p></div><div className="p-actions"><button type="button" className="p-btn" disabled>{t('Próximamente')}</button></div></div></div>;

  const connection=status.connection;
  return <div className="p-card p-reveal p-integCard" style={style}><div className="p-integ"><img className="p-logo32 p-lg" src="/brands/shopify.svg" alt=""/>
    <div className="p-meta"><b>Shopify</b>{connection&&<span className="p-chip p-g">✓ {t('Conectada')}</span>}
      <p>{t('Ventas, productos y costos de tu tienda Shopify.')}</p>
      {connection?<><small>{connection.shop} · {t('ventas nuevas al instante')}</small><ConnectionUpdatedAt value={status.sync?.last_completed_at}/></>:<small>{t('Solo lectura · no cambiamos nada en tu tienda')}</small>}
      {!connection&&canManage&&!status.installUrl&&<form className="p-shopifyForm" onSubmit={connect}><label className="p-sub" htmlFor="shopify-shop">{t('Dirección de tu tienda')}</label><div className="p-shopifyField"><input id="shopify-shop" value={shop} onChange={event=>setShop(event.target.value)} placeholder="mitienda" autoComplete="off" spellCheck={false} inputMode="url"/><span>.myshopify.com</span></div></form>}
      {message&&<small aria-live="polite">{t(message)}</small>}
    </div>
    <div className="p-actions">{connection
      ?<><button type="button" className={`p-btn ${syncing?'p-spin':''}`} onClick={()=>void sync(false)} disabled={syncing||!canManage}><RefreshCw className="p-i" aria-hidden="true"/>{syncing?t('Actualizando…'):t('Actualizar ahora')}</button>{canManage&&<button type="button" className="p-btn" onClick={()=>void disconnect()}>{t('Desconectar')}</button>}</>
      :canManage?<button type="button" className="p-btn p-primary" onClick={connect}>{t('Conectar')}</button>:<small className="p-sub">{t('Solo quien administra la cuenta puede conectarla.')}</small>}
    </div>
  </div></div>;
}
