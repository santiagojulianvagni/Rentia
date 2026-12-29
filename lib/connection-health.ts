import type {MeliView} from './mercadolibre-status';
import {needsAttention,syncTrouble} from './connections';

export type ConnectionSync={status:string;last_completed_at:string|null;last_error:string|null;webhook_status?:string;webhook_error?:string|null;last_webhook_at?:string|null;reliability?:{events:{failed:number;pending:number}}};
export type ConnectionHealthInput={loaded:boolean;integrations:Array<{provider:string;status:string}>;tiendanube:ConnectionSync|null;meta:ConnectionSync|null;metaSelected:boolean;mercadolibre:MeliView|null;tiendanubeRunning:boolean;metaRunning:boolean;meliRunning:boolean;mercadopago?:{status:string;fetchedAt:string|null;error:string|null}|null;tiktok?:ConnectionSync|null;tiktokSelected?:boolean;tiktokRunning?:boolean;google?:ConnectionSync|null;googleSelected?:boolean;googleRunning?:boolean};
export type ConnectionHealth={tone:'neutral'|'healthy'|'working'|'warning';label:string;detail:string;notice:null|{kind:'import'|'warning';title:string;message:string}};
const names:Record<string,string>={tiendanube:'Tiendanube',shopify:'Shopify',mercadolibre:'Mercado Libre',meta:'Meta Ads',tiktok:'TikTok Ads',google_ads:'Google Ads'};
const fresh=(value:string|null|undefined,now:number)=>!!value&&Number.isFinite(Date.parse(value))&&Date.parse(value)<=now&&now-Date.parse(value)<30*60_000;

export function automaticSyncDue(sync:Pick<ConnectionSync,'last_completed_at'>|null|undefined,now=Date.now()) {
  const last=Date.parse(sync?.last_completed_at||'');
  return !Number.isFinite(last)||last>now||now-last>=15*60_000;
}

// Tiendanube avisa cada cambio por webhook; con los avisos activos, el panel solo repasa
// la tienda cada 6 horas como red de seguridad (Tiendanube pide no consultar la API de más).
export const TIENDANUBE_SAFETY_SYNC_MS=6*60*60_000;
export function tiendanubeSyncDue(sync:Pick<ConnectionSync,'last_completed_at'|'webhook_status'|'status'>|null|undefined,now=Date.now()) {
  if(!sync||sync.webhook_status!=='active'||sync.status==='error')return automaticSyncDue(sync,now);
  const last=Date.parse(sync.last_completed_at||'');
  return !Number.isFinite(last)||last>now||now-last>=TIENDANUBE_SAFETY_SYNC_MS;
}

const MELI_QUIET_MS=6*60*60_000;
// A connected account alone does not prove that its data is up to date.
// Only observed provider activity/completed work can turn the global dot green.
export function connectionHealth(input:ConnectionHealthInput,now=Date.now()):ConnectionHealth {
  const neutral=(label:string,detail:string):ConnectionHealth=>({tone:'neutral',label,detail,notice:null});
  if(!input.loaded)return neutral('Comprobando conexiones…','Estamos consultando el estado de tus conexiones.');
  const integrations=input.integrations.map(row=>row.provider==='mercadolibre'&&input.mercadolibre?.connection?{...row,status:input.mercadolibre.connection.status}:row).filter(row=>names[row.provider]&&row.status!=='disconnected');
  if(!integrations.length)return neutral('Sin conexiones','Conectá un canal desde Integraciones.');
  const connected=integrations.map(row=>row.provider);
  const attention:string[]=[];
  for(const row of integrations)if(row.status!=='connected'&&!(row.provider==='mercadolibre'&&row.status==='authorized'))attention.push(names[row.provider]);
  const tn=connected.includes('tiendanube')?input.tiendanube:null;
  const meta=connected.includes('meta')?input.meta:null;
  const meli=connected.includes('mercadolibre')?input.mercadolibre:null;
  // TikTok Ads se revisa igual que Meta, cuando el panel informa su estado.
  const tiktok=connected.includes('tiktok')?input.tiktok??null:null;
  const google=connected.includes('google_ads')?input.google??null:null;
  // Una falla pasajera se vuelve a probar sola: se avisa si pide hacer algo o si ya pasaron 6 horas.
  if(needsAttention(tn,now))attention.push('Tiendanube');
  if(meta&&(!input.metaSelected||needsAttention(meta,now)))attention.push('Meta Ads');
  if(tiktok&&(!input.tiktokSelected||needsAttention(tiktok,now)))attention.push('TikTok Ads');
  if(google&&(!input.googleSelected||needsAttention(google,now)))attention.push('Google Ads');
  if(meli&&(meli.connection?.status==='reauthorization_required'||['permission','support'].includes(syncTrouble(meli.status?.last_error)||'')))attention.push('Mercado Libre');
  const mp=input.mercadopago;
  if(mp&&(mp.status!=='connected'||needsAttention({last_completed_at:mp.fetchedAt,last_error:mp.error},now)))attention.push('Mercado Pago');
  if(attention.length){
    const detail=`Revisá ${[...new Set(attention)].join(', ')} en Integraciones.`;
    return {tone:'warning',label:'Revisar conexiones',detail,notice:{kind:'warning',title:'Una conexión necesita atención',message:detail}};
  }
  const initial:string[]=[];
  if(connected.includes('tiendanube')&&tn&&!tn.last_completed_at&&['running','pending'].includes(tn.status))initial.push('Tiendanube');
  // Mercado Libre se repasa cada 20 minutos con el mismo proceso que la primera vez: si ya terminó una, no es el historial.
  if(meli?.pending&&meli.phase!=='done'&&!meli.status?.last_completed_at)initial.push('Mercado Libre');
  if(connected.includes('meta')&&meta&&!meta.last_completed_at&&(input.metaRunning||meta.status==='running'))initial.push('Meta Ads');
  if(tiktok&&!tiktok.last_completed_at&&(input.tiktokRunning||tiktok.status==='running'))initial.push('TikTok Ads');
  if(google&&!google.last_completed_at&&(input.googleRunning||google.status==='running'))initial.push('Google Ads');
  // Un repaso que Mercado Libre frena un rato sigue solo: se avisa recién si pasaron más de 6 horas sin completar uno.
  const lastMeli=Date.parse(meli?.status?.last_completed_at||''),paused=!!meli&&(meli.retryAt>now||!!meli.status?.last_error)&&!(now-lastMeli<MELI_QUIET_MS);
  if(initial.length){
    const detail=paused?'El proveedor pidió una pausa. Conservamos el avance de la importación.':`Estamos incorporando el historial de ${initial.join(', ')}. Podés seguir usando Rentia.`;
    return {tone:paused?'warning':'working',label:paused?'Importación en pausa':'Importando historial…',detail,notice:{kind:'import',title:paused?'Importación inicial en pausa':'Importación inicial en curso',message:detail}};
  }
  if(paused)return {tone:'warning',label:'Actualización pendiente',detail:'Mercado Libre tiene una actualización pendiente. Consultá el avance en Integraciones.',notice:{kind:'warning',title:'Mercado Libre tiene una actualización pendiente',message:'Conservamos el historial importado. Consultá el avance y los reintentos en Integraciones.'}};
  const working=input.tiendanubeRunning||input.metaRunning||input.meliRunning||input.tiktokRunning||input.googleRunning||tn?.status==='running'||meta?.status==='running'||tiktok?.status==='running'||google?.status==='running'||meli?.pending||(meli?.retryAt||0)>now||(meli?.leaseExpiresAt||0)>now||!!tn?.reliability?.events.pending;
  if(working)return {tone:'working',label:'Sincronizando…',detail:`Actualizando ${connected.map(provider=>names[provider]).join(', ')}.`,notice:null};
  if(connected.includes('tiendanube')&&!tn||connected.includes('meta')&&!meta||connected.includes('mercadolibre')&&!meli)return neutral('Comprobando conexiones…','Estamos consultando el estado de tus conexiones.');
  // Shopify avisa cada venta al instante por webhook y se repasa sola: no frena el punto verde.
  const stale=connected.filter(provider=>provider==='shopify'?false:provider==='tiendanube'?!fresh(tn?.last_completed_at,now)&&!fresh(tn?.last_webhook_at,now):provider==='meta'?!fresh(meta?.last_completed_at,now):provider==='tiktok'?Boolean(tiktok)&&!fresh(tiktok?.last_completed_at,now):provider==='google_ads'?Boolean(google)&&!fresh(google?.last_completed_at,now):!fresh(meli?.status?.last_completed_at,now));
  if(stale.length){
    const detail=`No hay una actualización reciente confirmada de ${stale.map(provider=>names[provider]).join(', ')}.`;
    // Aging alone is a normal automatic refresh, not a user-actionable fault.
    // Keep the dot neutral until completion; errors above still raise alerts.
    return neutral('Comprobando actualidad',`${detail} Se volverá a comprobar automáticamente mientras usás Rentia.`);
  }
  return {tone:'healthy',label:'Datos al día',detail:`Actualizaciones recientes confirmadas de ${connected.map(provider=>names[provider]).join(', ')}.`,notice:null};
}
