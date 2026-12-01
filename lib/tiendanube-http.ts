import { ProxyAgent, fetch as undiciFetch } from 'undici';

// Tiendanube's default bucket refills at two requests per second. Reserve a
// slot synchronously so concurrent order/product requests do not create bursts.
const nextSlot=new Map<string,number>();
const pause=(ms:number)=>new Promise<void>(resolve=>setTimeout(resolve,ms));

// Tiendanube exige que la API se llame desde IPs fijas registradas en el portal de socios
// ("IPs permitidos"). En Vercel la salida no tiene IP fija, así que las llamadas a su API
// pasan por un proxy con IP estática cuando TIENDANUBE_PROXY_URL está configurada
// (http://usuario:clave@host:puerto). Sin esa variable, se llama directo.
let proxyAgent:ProxyAgent|null=null;
let proxyFor='';

// Errores del proxy antes de abrir el túnel (rechazó la conexión, se terminó el cupo, no
// responde): la llamada nunca llegó a Tiendanube, así que se puede repetir directo sin
// riesgo de duplicarla.
const PROXY_CONNECT_CODES=new Set(['ECONNREFUSED','ENOTFOUND','EAI_AGAIN','ETIMEDOUT','EHOSTUNREACH','UND_ERR_CONNECT_TIMEOUT','UND_ERR_PRX_TLS']);
type ErrorLike={code?:string;message?:string;cause?:unknown};
// fetch envuelve el error del proxy en varias capas (TypeError → DOMException → error de undici).
function errorChain(error:unknown) {
  const chain:ErrorLike[]=[];
  for (let current=error as ErrorLike|undefined;current&&typeof current==='object'&&chain.length<6;current=current.cause as ErrorLike|undefined) chain.push(current);
  return chain;
}
export function isProxyConnectError(error:unknown) {
  return errorChain(error).some(item=>/^Proxy response \(\d+\)/.test(item.message||'')||PROXY_CONNECT_CODES.has(item.code||''));
}

// Si el proxy falla, se llama directo: mientras el bloqueo esté apagado en el portal de
// socios Tiendanube igual responde (marca la llamada como "would-block") y Rentia sigue
// andando. Queda el aviso en los logs, una vez por hora, para revisar el proxy.
let lastProxyWarning=0;
function warnProxyFallback(error:unknown) {
  if (Date.now()-lastProxyWarning<3600000) return;
  lastProxyWarning=Date.now();
  const root=errorChain(error).at(-1);
  console.warn(JSON.stringify({tag:'rentia-error',source:'tiendanube-proxy',message:'El proxy de IP fija falló; la llamada a Tiendanube salió directo.',detail:root?.message||root?.code||String(error)}));
}

type Transport=(url:string,init:RequestInit,timeoutMs:number)=>Promise<Response>;
function transport():Transport {
  const proxyUrl=(process.env.TIENDANUBE_PROXY_URL||'').trim();
  if (!proxyUrl) return (url,init,timeoutMs)=>fetch(url,{...init,signal:AbortSignal.timeout(timeoutMs)});
  if (!proxyAgent||proxyFor!==proxyUrl) { proxyAgent=new ProxyAgent(proxyUrl); proxyFor=proxyUrl; }
  const dispatcher=proxyAgent;
  return async (url,init,timeoutMs)=>{
    try {
      return await undiciFetch(url,{...(init as object),dispatcher,signal:AbortSignal.timeout(timeoutMs)} as Parameters<typeof undiciFetch>[1]) as unknown as Response;
    } catch (error) {
      if (!isProxyConnectError(error)) throw error;
      warnProxyFallback(error);
      return fetch(url,{...init,signal:AbortSignal.timeout(timeoutMs)});
    }
  };
}

// Avisa en los logs (una vez por IP y estado) si Tiendanube marcó la IP como no registrada,
// para detectarlo antes de activar el bloqueo en el portal de socios.
const reportedAllowlist=new Set<string>();
function checkAllowlist(response:Response) {
  const state=response.headers.get('x-ip-allowlist');
  if (state!=='would-block'&&state!=='blocked') return;
  const ip=response.headers.get('x-ip-allowlist-client-ip')||'desconocida';
  const key=`${state}|${ip}`;
  if (reportedAllowlist.has(key)) return;
  reportedAllowlist.add(key);
  console.warn(JSON.stringify({tag:'rentia-error',source:'tiendanube-ip-allowlist',state,ip,message:`Tiendanube ${state==='blocked'?'bloqueó':'bloquearía'} llamadas desde la IP ${ip}: falta registrarla en IPs permitidos.`}));
}

export function tiendanubeRetryDelay(response:Response) {
  const retryAfter=response.headers.get('retry-after');
  const seconds=retryAfter?Number(retryAfter):NaN;
  const date=retryAfter?Date.parse(retryAfter):NaN;
  const reset=Number(response.headers.get('x-rate-limit-reset'));
  const delay=Number.isFinite(seconds)?seconds*1000:Number.isFinite(date)?date-Date.now():reset||2000;
  return Math.min(20000,Math.max(1000,delay));
}

export async function tiendanubeFetch(storeId:string,url:string,init:RequestInit={},retries=1) {
  for (let attempt=0;;attempt++) {
    const now=Date.now();
    for (const [id,slot] of nextSlot) if (slot<now-60000) nextSlot.delete(id);
    const slot=Math.max(now,nextSlot.get(storeId)||0);
    nextSlot.set(storeId,slot+550);
    if (slot>now) await pause(slot-now);
    const response=await transport()(url,init,15000);
    checkAllowlist(response);
    if ((response.status===429||response.status>=500)&&attempt<retries) {
      const delay=tiendanubeRetryDelay(response);
      await response.body?.cancel();
      nextSlot.set(storeId,Math.max(nextSlot.get(storeId)||0,Date.now()+delay));
      await pause(delay);
      continue;
    }
    return response;
  }
}
