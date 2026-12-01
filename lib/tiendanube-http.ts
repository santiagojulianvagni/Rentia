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
function transport():typeof fetch {
  const proxyUrl=(process.env.TIENDANUBE_PROXY_URL||'').trim();
  if (!proxyUrl) return fetch;
  if (!proxyAgent||proxyFor!==proxyUrl) { proxyAgent=new ProxyAgent(proxyUrl); proxyFor=proxyUrl; }
  const dispatcher=proxyAgent;
  return ((input:RequestInfo|URL,init?:RequestInit)=>undiciFetch(input as string,{...(init as object),dispatcher} as Parameters<typeof undiciFetch>[1])) as unknown as typeof fetch;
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
    const response=await transport()(url,{...init,signal:AbortSignal.timeout(15000)});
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
