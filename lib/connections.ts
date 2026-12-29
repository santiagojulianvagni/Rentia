// Estado de cada conexión de Integraciones, dicho en palabras de todos los días. Lo usan la sección, el punto de
// color de arriba (lib/connection-health.ts) y los mails de conexiones cortadas. Sin base de datos ni red.

export type ConnectionKey='tiendanube'|'shopify'|'mercadolibre'|'mercadopago'|'meta'|'tiktok'|'google_ads';
export type ConnectionGroup='stores'|'money'|'ads';
// uses: secciones del panel que trabajan con esa conexión.
export type ConnectionInfo={name:string;logo:string;group:ConnectionGroup;start:string;brings:string;safe:string;uses:string[]};

const READ_ADS='Rentia solo lee tus campañas.';
export const CONNECTIONS:Record<ConnectionKey,ConnectionInfo>={
  tiendanube:{name:'Tiendanube',logo:'/brands/tiendanube-icon.png',group:'stores',start:'/api/integrations/tiendanube/start',brings:'Tus ventas, productos, stock, envíos y comisiones.',safe:'Rentia solo lee: no cambia tus productos, precios ni stock.',uses:['ordenes','productos','inventario','despachos','carritos','clientes']},
  shopify:{name:'Shopify',logo:'/brands/shopify.svg',group:'stores',start:'/api/integrations/shopify/start',brings:'Tus ventas, productos, stock y costos.',safe:'Rentia solo lee: no cambia tus productos, precios ni stock.',uses:['ordenes','productos','inventario','despachos','carritos','clientes']},
  mercadolibre:{name:'Mercado Libre',logo:'/brands/mercado-libre-icon.png',group:'stores',start:'/api/integrations/mercadolibre/start',brings:'Tus ventas, publicaciones, comisiones, costos de envío y Product Ads.',safe:'Rentia solo lee: no cambia tus publicaciones ni responde mensajes.',uses:['ordenes','productos','inventario','despachos','publicidad','cargos-meli']},
  mercadopago:{name:'Mercado Pago',logo:'/brands/mercado-pago.svg',group:'money',start:'/api/integrations/mercadopago/start',brings:'La plata que se libera cada día y la comisión real de cada cobro.',safe:'Rentia solo lee: no puede mover ni retirar tu plata.',uses:['mercado-pago','cashflow','medios-de-pago','ordenes']},
  meta:{name:'Meta Ads',logo:'/brands/meta.png',group:'ads',start:'/api/integrations/meta/start',brings:'Lo que gastás en Facebook e Instagram y lo que te deja cada campaña.',safe:READ_ADS,uses:['publicidad','resultados','origen','cashflow']},
  tiktok:{name:'TikTok Ads',logo:'/brands/tiktok.png',group:'ads',start:'/api/integrations/tiktok/start',brings:'Lo que gastás en TikTok y lo que te deja cada campaña.',safe:READ_ADS,uses:['publicidad','resultados','origen']},
  google_ads:{name:'Google Ads',logo:'/brands/google-ads.png',group:'ads',start:'/api/integrations/google/start',brings:'Lo que gastás en Google y lo que te deja cada campaña.',safe:READ_ADS,uses:['publicidad','resultados','origen']},
};
export const CONNECTION_KEYS=Object.keys(CONNECTIONS) as ConnectionKey[];
export const isConnectionKey=(value:string):value is ConnectionKey=>Object.hasOwn(CONNECTIONS,value);

const HOUR=3_600_000,DAY=24*HOUR;
// Una plataforma que no contesta un rato es normal: recién después de esto se le avisa a la tienda.
export const QUIET_MS=6*HOUR;
// Rentia repasa cada conexión al menos una vez por noche: después de un día y medio falta algo.
export const LATE_MS=1.5*DAY;
// Con cuántos días se avisa que vence un permiso.
export const EXPIRY_DAYS=7;

const stamp=(value:string|null|undefined)=>{const time=Date.parse(value||'');return Number.isFinite(time)?time:0;};

// permission: hay que volver a conectar. support: lo tiene que mirar Rentia. account: la cuenta de la plataforma
// no se puede leer. retry: falla pasajera, se vuelve a probar sola.
export type SyncTrouble='permission'|'support'|'account'|'retry';
const SUPPORT=['mercadolibre_invalid_progress','mercadolibre_dense_window','mercadolibre_resource_owner','mercadolibre_order_owner','mercadolibre_shipment_owner','mercadolibre_permission_missing'];
export function syncTrouble(error:string|null|undefined):SyncTrouble|null {
  if(!error)return null;
  if(SUPPORT.includes(error))return 'support';
  if(/canceladas o sin terminar/i.test(error))return 'account';
  if(/volv[eé] a conectar|pidi[oó] volver a conectar|reauthorize|forbidden|respondió 401|access token|OAuthException/i.test(error))return 'permission';
  return 'retry';
}

// La misma vara para todas: ¿esta conexión necesita que alguien haga algo?
export function needsAttention(sync:{status?:string|null;last_completed_at?:string|null;last_error?:string|null}|null|undefined,now=Date.now()) {
  if(!sync)return false;
  const trouble=syncTrouble(sync.last_error);
  if(trouble&&trouble!=='retry')return true;
  return Boolean(trouble||sync.status==='error')&&now-stamp(sync.last_completed_at)>QUIET_MS;
}

// Lo que sabe el servidor de cada conexión (server/connections-view.ts). Nunca lleva permisos ni textos de error.
export type ConnectionFact={
  key:ConnectionKey;connected:boolean;reconnect:boolean;connectedAt:string|null;lastAt:string|null;trouble:SyncTrouble|null;
  // Último aviso al instante de la tienda, si están activos y ventas de Mercado Libre que entraron sin aviso.
  noticeAt?:string|null;instant?:boolean;missed?:{count:number;dates:string[]}|null;
  permissionUntil?:string|null;needsAccount?:'pick'|'none'|null;account?:string|null;
  // Meta: además de leer, dio permiso para pausar campañas o crear anuncios desde Rentia.
  canEdit?:boolean;
  count?:number;products?:number;since?:string|null;
};
export type StateKind='ok'|'updating'|'importing'|'retry'|'late'|'account'|'reconnect'|'expiring'|'support';
export type Tone='g'|'b'|'a'|'r';
export type ConnectionState={kind:StateKind;tone:Tone;chip:string;detail:string;action:'reconnect'|'renew'|'update'|'help'|null};

const AR='America/Argentina/Buenos_Aires';
const dayKey=(time:number)=>new Date(time-3*HOUR).toISOString().slice(0,10);
const clock=(time:number)=>new Intl.DateTimeFormat('es-AR',{hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZone:AR}).format(new Date(time));
export function dayLabel(value:string,now=Date.now()) {
  const time=stamp(value.length<=10?`${value}T12:00:00Z`:value),sameYear=dayKey(time).slice(0,4)===dayKey(now).slice(0,4);
  return new Intl.DateTimeFormat('es-AR',{day:'numeric',month:'long',...(sameYear?{}:{year:'numeric'}),timeZone:AR}).format(new Date(time));
}
// «hoy a las 16:20», «ayer a las 09:05» o «el 6 de noviembre».
export function whenLabel(value:string|null|undefined,now=Date.now()) {
  const time=stamp(value);
  if(!time)return '';
  if(dayKey(time)===dayKey(now))return `hoy a las ${clock(time)}`;
  if(dayKey(time)===dayKey(now-DAY))return `ayer a las ${clock(time)}`;
  return `el ${dayLabel(value!,now)}`;
}

export function connectionState(fact:ConnectionFact,running=false,now=Date.now()):ConnectionState {
  const {name,group}=CONNECTIONS[fact.key],last=stamp(fact.lastAt),when=whenLabel(fact.lastAt,now),until=stamp(fact.permissionUntil);
  if(fact.reconnect||fact.trouble==='permission')return {kind:'reconnect',tone:'r',chip:'Volver a conectar',action:'reconnect',
    detail:last?`${name} cortó el permiso y no trae datos nuevos desde ${when}. Volvé a conectarla: lo que ya se importó no se borra.`:`${name} cortó el permiso. Volvé a conectarla: lo que ya se importó no se borra.`};
  if(fact.trouble==='support')return {kind:'support',tone:'r',chip:'Lo revisamos nosotros',action:'help',detail:`Hay algo de ${name} que no pudimos leer. Escribinos y lo resolvemos: tus datos están guardados.`};
  if(fact.trouble==='account')return {kind:'account',tone:'a',chip:'Revisá tu cuenta',action:'update',detail:`Tu cuenta de ${name} está cancelada o sin terminar de configurar. Terminala en ${name} y después tocá Actualizar.`};
  if(fact.needsAccount==='none')return {kind:'account',tone:'a',chip:'Sin cuentas',action:null,detail:`No encontramos cuentas publicitarias en el usuario con el que entraste a ${name}. Volvé a conectar con el que paga tus anuncios.`};
  if(fact.needsAccount)return {kind:'account',tone:'a',chip:'Elegí una cuenta',action:null,detail:'Elegí con qué cuenta pagás tus anuncios, así Rentia puede restar ese gasto.'};
  // Si ya venció pero siguió trayendo datos, la fecha no era definitiva: no se alarma.
  if(until&&until-now<EXPIRY_DAYS*DAY&&!(until<=now&&last>until))return {kind:'expiring',tone:'a',chip:'Renovar permiso',action:'renew',
    detail:until>now?`El permiso de ${name} vence ${whenLabel(fact.permissionUntil,now)}. Renovalo ahora y no se corta nada.`:`El permiso de ${name} venció ${whenLabel(fact.permissionUntil,now)}. Renovalo para seguir trayendo datos.`};
  if(!last&&(!fact.trouble||now-stamp(fact.connectedAt)<=QUIET_MS))return {kind:'importing',tone:'b',chip:'Trayendo tu historial',action:null,detail:fact.count?`Ya trajimos ${salesLabel(fact.count)}. Sigue sola: podés usar Rentia mientras tanto.`:'Sigue sola: podés usar Rentia mientras tanto.'};
  if(running)return {kind:'updating',tone:'b',chip:'Actualizando',action:null,detail:when?`Datos hasta ${when}.`:''};
  if(fact.trouble==='retry'&&last&&now-last<=QUIET_MS)return {kind:'retry',tone:'b',chip:'Sigue sola',action:null,detail:`${name} no contestó recién. Volvemos a probar en un momento, no tenés que hacer nada. Datos hasta ${when}.`};
  if(fact.trouble==='retry'||now-last>LATE_MS)return {kind:'late',tone:'a',chip:'Atrasada',action:'update',
    detail:last?group==='ads'?`No la pudimos actualizar desde ${when}, así que tu ganancia se ve más alta de lo que es. Seguimos probando; si mañana sigue igual, escribinos.`:`No la pudimos actualizar desde ${when} y pueden faltar ventas. Seguimos probando; si mañana sigue igual, escribinos.`:'Todavía no pudimos traer tus datos. Seguimos probando; si mañana sigue igual, escribinos.'};
  return {kind:'ok',tone:'g',chip:'Al día',action:null,detail:`Actualizada ${when}.`};
}

const count=(value:number)=>value.toLocaleString('es-AR');
export const salesLabel=(value:number)=>value===1?'1 venta':`${count(value)} ventas`;
// Qué hay guardado de cada conexión y desde cuándo.
export function broughtLabel(fact:ConnectionFact,now=Date.now()) {
  const group=CONNECTIONS[fact.key].group,since=fact.since?dayLabel(fact.since,now):null,parts:string[]=[];
  if(group==='ads')return since?[`Gasto en anuncios desde el ${since}`]:[];
  if(group==='money'){if(fact.count)parts.push(fact.count===1?'1 cobro':`${count(fact.count)} cobros`);}
  else {if(fact.count)parts.push(salesLabel(fact.count));if(fact.products)parts.push(fact.key==='mercadolibre'?(fact.products===1?'1 publicación':`${count(fact.products)} publicaciones`):fact.products===1?'1 producto':`${count(fact.products)} productos`);}
  return since&&parts.length?[...parts,`desde el ${since}`]:parts;
}

// Ventas de Mercado Libre que entraron por el repaso y no por un aviso al instante. Se cuentan las posteriores al
// último aviso (o a la conexión) que ya tienen más de una hora: un aviso puede demorar unos minutos.
export function missedSales(sales:string[],noticeAt:string|null,connectedAt:string|null,now=Date.now()) {
  const from=Math.max(stamp(noticeAt),stamp(connectedAt)),late=sales.filter(value=>{const time=stamp(value);return time>from&&now-time>HOUR;}).sort();
  return late.length?{count:late.length,dates:[...new Set(late.map(value=>dayKey(stamp(value))))]}:null;
}
export function missedLabel(missed:{count:number;dates:string[]},now=Date.now()) {
  const last=dayLabel(missed.dates.at(-1)!,now);
  return missed.count===1?`La venta del ${last} entró sin el aviso de Mercado Libre: la trajimos en el repaso. No falta nada, pero las nuevas pueden tardar más en aparecer.`
    :`Las últimas ${count(missed.count)} ventas entraron sin el aviso de Mercado Libre: las trajimos en el repaso. La más nueva es del ${last}. No falta nada, pero las próximas pueden tardar más en aparecer.`;
}

// La respuesta de arriba de la sección.
const URGENT:StateKind[]=['reconnect','support','account','late','expiring'];
export const isUrgent=(state:ConnectionState)=>URGENT.includes(state.kind);
export function connectionsVerdict(states:Array<{key:ConnectionKey;state:ConnectionState}>) {
  const urgent=states.filter(item=>isUrgent(item.state)).sort((a,b)=>URGENT.indexOf(a.state.kind)-URGENT.indexOf(b.state.kind));
  if(!states.length)return {tone:'n' as const,title:'Conectá tu tienda para empezar',detail:'Son unos segundos: entrás a tu tienda, aceptás y Rentia trae tus ventas sola.',urgent};
  if(urgent.length){
    const red=urgent.some(item=>item.state.tone==='r');
    return {tone:red?'r' as const:'a' as const,title:urgent.length===1?`${CONNECTIONS[urgent[0].key].name} necesita que la revises`:`${urgent.length} conexiones necesitan que las revises`,detail:states.length>urgent.length?'Las demás funcionan bien.':'',urgent};
  }
  if(states.some(item=>item.state.kind==='importing'))return {tone:'b' as const,title:'Estamos trayendo tu historial',detail:'Puede tardar unos minutos. No hace falta que dejes Rentia abierta.',urgent};
  return {tone:'g' as const,title:'Tus conexiones funcionan bien',detail:'Rentia las repasa sola mientras la usás y también todas las noches.',urgent};
}
