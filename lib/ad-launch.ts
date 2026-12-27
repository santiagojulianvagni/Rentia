// Lanzador de anuncios de Meta: qué hace falta para crear un anuncio, qué conjuntos sirven y cuánto se
// puede pagar por venta. Cálculo puro. El anuncio siempre se crea pausado: no gasta hasta que lo active una persona.
import type { AdControlState, AdRefusal } from './ad-control';

// Para publicar con la página de la marca, Meta pide además leer la lista de páginas y su contenido.
export const META_LAUNCH_SCOPES=['ads_management','pages_show_list','pages_read_engagement'];
export type AdFormat='image'|'video';
export type LaunchFormat=AdFormat|'carousel';
export type LaunchAdset={id:string;name:string;campaign:string;campaignId:string;active:boolean;dailyBudget:number|null};
// status, spend y profit: lo último que informó Meta (vacío si todavía no se miró). watch: avisar si pierde plata.
export type AdLaunch={id:number;at:string;actor:string;name:string;format:LaunchFormat;adId:string;accountId:string;status:string|null;spend:number|null;profit:number|null;losing:boolean;watch:boolean};
// sameCurrency: la cuenta de Meta está en la moneda de la tienda, así que su gasto se puede comparar con la ganancia.
export type LaunchAccount={id:string;name:string;currency:string;sameCurrency:boolean};
// drive: datos públicos para abrir el selector de Google Drive (null si no está configurado).
export type DrivePicker={clientId:string;apiKey:string;appId:string};
export type LaunchOptions={state:AdControlState;account:LaunchAccount|null;adsets:LaunchAdset[];hidden:number;launches:AdLaunch[];drive:DrivePicker|null};
export type LaunchIdentity={pageName:string;instagram:boolean};
export type LibraryItem={kind:AdFormat;id:string;name:string;picture:string;width:number;height:number};
// Un archivo que ya está en Meta. Foto: su código; video: su número y el código de la portada.
export type LaunchMedia={id:string;cover:string};
// main es la versión del inicio (o la única que haya); vertical, la de historias y reels.
// winner: número de un anuncio que ya vendió, para volver a usarlo tal cual; en ese caso no lleva textos ni archivos.
// cards: las fotos de un carrusel, en orden. Sin título o link propios, usan los del anuncio.
export type LaunchCard={image:string;title:string;link:string};
export type LaunchDraft={winner:string;format:LaunchFormat;cards:LaunchCard[];main:LaunchMedia|null;vertical:LaunchMedia|null;name:string;message:string;title:string;link:string;untouched:boolean};
export type LaunchTarget={requestId:string;adsetId:string};
// Cómo quedó: pausado, esperando a que se active su campaña, con fecha para empezar, mostrándose, o sin poder confirmarlo.
export type LaunchState='paused'|'waiting'|'scheduled'|'live'|'';
// Cómo salió en cada conjunto. vertical y untouched: si Meta aceptó la versión vertical y dejar sus retoques apagados.
export type LaunchResult={adsetId:string;adId:string;error:string;meta:AdRefusal|null;state:LaunchState;tracked:boolean|null;vertical:boolean;untouched:boolean};

export function adLaunchState(allowed:boolean,scopes:string|null|undefined):AdControlState {
  if(!allowed||!scopes)return 'off';
  const granted=scopes.split(',').map(scope=>scope.trim());
  return META_LAUNCH_SCOPES.every(scope=>granted.includes(scope))?'ready':'needs-permission';
}

// Conjuntos donde entra un anuncio común que lleva a la tienda. Quedan afuera los cerrados, los de contenido
// dinámico, los de catálogo y los que llevan a mensajes, formularios o apps.
export type AdsetRow={status:string;campaignStatus:string;dynamic:boolean;destination:string;catalog:boolean};
export function adsetAccepts(row:AdsetRow) {
  const open=(value:string)=>['ACTIVE','PAUSED'].includes(value.toUpperCase());
  return open(row.status)&&open(row.campaignStatus)&&!row.dynamic&&!row.catalog&&['','UNDEFINED','WEBSITE'].includes(row.destination.toUpperCase());
}

export const LIMITS={name:100,message:2000,title:100,link:1000,imageBytes:3_500_000,chunkBytes:4_000_000,videoBytes:300_000_000,ads:20,adsets:10,cards:10};
export function validLink(value:string) {
  try { const url=new URL(value.trim());return url.protocol==='https:'&&url.hostname.includes('.')&&!url.username&&!url.password; } catch { return false; }
}
// Lo que falta completar, en el orden de la pantalla.
export type DraftProblem='media'|'cards'|'message'|'title'|'link'|'name';
export function draftProblems(draft:LaunchDraft):DraftProblem[] {
  if(draft.winner)return !draft.name.trim()||draft.name.length>LIMITS.name?['name']:[];
  const problems:DraftProblem[]=[],usable=(media:LaunchMedia)=>Boolean(media.id)&&(draft.format==='image'||Boolean(media.cover));
  if(draft.format==='carousel'){
    if(draft.cards.length<2||draft.cards.length>LIMITS.cards||draft.cards.some(card=>!card.image||card.title.length>LIMITS.title||card.link.length>LIMITS.link||Boolean(card.link)&&!validLink(card.link)))problems.push('cards');
  } else if(!draft.main||!usable(draft.main)||draft.vertical&&!usable(draft.vertical))problems.push('media');
  if(!draft.message.trim()||draft.message.length>LIMITS.message)problems.push('message');
  if(!draft.title.trim()||draft.title.length>LIMITS.title)problems.push('title');
  if(!validLink(draft.link)||draft.link.length>LIMITS.link)problems.push('link');
  if(!draft.name.trim()||draft.name.length>LIMITS.name)problems.push('name');
  return problems;
}
export const PROBLEM_TEXT:Record<DraftProblem,string>={
  media:'Elegí una foto o un video.',cards:'Revisá los links de las fotos del carrusel: tienen que empezar con https://',message:'Escribí el texto principal.',
  title:'Escribí el título.',link:'Poné el link completo de tu producto, con https://',name:'Ponele un nombre al anuncio.',
};

export function suggestedAdName(product:string,format:LaunchFormat,day:string) {
  const tail=` · ${format==='video'?'Video':format==='carousel'?'Carrusel':'Foto'} · ${day.split('-').reverse().slice(0,2).join('/')}`;
  return `${(product.trim()||'Anuncio').slice(0,LIMITS.name-tail.length)}${tail}`;
}

// Un ganador que se vuelve a lanzar lleva otro nombre: así sus ventas no se mezclan con las del original.
export function relaunchName(name:string,day:string) {
  const tail=` · Relanzado ${day.split('-').reverse().slice(0,2).join('/')}`;
  return `${name.trim().slice(0,LIMITS.name-tail.length).trim()}${tail}`;
}

export function fileProblem(type:string,size:number):string|null {
  if(['image/jpeg','image/png'].includes(type))return null;
  if(['video/mp4','video/quicktime'].includes(type))return size>LIMITS.videoBytes?'El video pesa más de 300 MB. Subilo a Meta y elegilo desde tu biblioteca.':null;
  return 'Ese archivo no sirve para un anuncio. Usá una foto JPG o PNG, o un video MP4 o MOV.';
}

// Parte del video que sigue: Meta dice desde dónde quiere seguir y hasta dónde; cada envío lleva como mucho 4 MB.
export function nextChunk(startOffset:number,endOffset:number,size:number) {
  const end=Math.min(size,endOffset>startOffset?endOffset:size,startOffset+LIMITS.chunkBytes);
  return startOffset>=0&&startOffset<end?{start:startOffset,end}:null;
}

// Números de un producto para el anuncio, con las ventas del período: lo que deja cada unidad antes de
// publicidad es lo máximo que se puede pagar por conseguir esa venta.
export type ProductSalesRow={provider:string;external_product_id:string;product_name:string;rentia_archived:number;units_sold:number;revenue:number;profit:number;stock:number|null;cost_source:string};
export type LaunchProduct={key:string;provider:string;id:string;name:string;units:number;maxPerSale:number|null;minRoas:number|null;stock:number|null;stockDays:number|null;missingCost:boolean};
export function launchProducts(rows:ProductSalesRow[],days:number):LaunchProduct[] {
  const products=new Map<string,{provider:string;id:string;name:string;units:number;revenue:number;profit:number;stock:number|null;missingCost:boolean}>();
  for(const row of rows){
    if(row.rentia_archived||!['tiendanube','shopify'].includes(row.provider))continue;
    const key=`${row.provider}:${row.external_product_id}`,item=products.get(key)||{provider:row.provider,id:row.external_product_id,name:row.product_name,units:0,revenue:0,profit:0,stock:0,missingCost:false};
    item.units+=Number(row.units_sold||0);item.revenue+=Number(row.revenue||0);item.profit+=Number(row.profit||0);
    item.stock=item.stock===null||row.stock===null?null:item.stock+Math.max(0,Number(row.stock));
    if(row.cost_source==='sin_costo')item.missingCost=true;
    products.set(key,item);
  }
  return [...products].map(([key,item])=>{
    const known=item.units>0&&item.revenue>0&&!item.missingCost;
    return {key,provider:item.provider,id:item.id,name:item.name,units:item.units,stock:item.stock,missingCost:item.missingCost,
      maxPerSale:known?Math.max(0,item.profit/item.units):null,minRoas:known&&item.profit>0?item.revenue/item.profit:null,
      stockDays:item.stock!==null&&item.units>0?Math.floor(item.stock/(item.units/days)):null};
  }).sort((a,b)=>b.units-a.units||a.name.localeCompare(b.name,'es'));
}

const ERRORS:Record<string,string>={
  meta_permission:'Meta no nos dejó crear el anuncio. Puede ser por tu rol en la cuenta publicitaria o en la página, o porque Meta tiene frenada la cuenta.',
  meta_reconnect:'La conexión con Meta venció. Volvé a dar el permiso y probá de nuevo.',
  meta_busy:'Meta está recibiendo muchos pedidos. Esperá unos minutos y probá de nuevo.',
  unknown_adset:'No encontramos ese conjunto en tu cuenta publicitaria. Volvé a abrir esta pantalla y elegilo de nuevo.',
  adset_not_supported:'Ese conjunto no acepta un anuncio común que lleve a tu tienda. Elegí otro.',
  unknown_winner:'No encontramos ese anuncio ganador en tu cuenta publicitaria. Puede que lo hayan borrado.',
  no_page:'No encontramos con qué página publicás. Creá en Meta el primer anuncio de esa cuenta y después seguí desde acá.',
  video_processing:'Meta todavía está preparando el video. Esperá un minuto y probá de nuevo.',
  video_failed:'Meta no pudo procesar ese video. Probá con otro archivo.',
  not_confirmed:'Le pedimos el anuncio a Meta, pero no nos confirmó si lo creó. Fijate en el Administrador de anuncios antes de volver a intentar, así no queda repetido.',
  renti_off:'Renti no está disponible para escribir. Fijate en Configuración si está prendido, o escribí vos el texto.',
  renti_fast:'Esperá unos segundos y volvé a pedirle a Renti.',
  renti_limit:'Ya usaste todas las preguntas a Renti de hoy. Mañana se renuevan.',
  renti_paused:'Renti está en pausa hasta el mes que viene. Mientras tanto, escribí vos el texto.',
  renti_failed:'Renti no pudo escribir un texto que sirva. Probá de nuevo o contale algo más del producto.',
  too_many_templates:'Llegaste al máximo de plantillas. Borrá alguna que no uses.',
  bad_start:'Ese horario ya pasó o está muy cerca. Elegí otro.',
  no_pixel:'Tu cuenta de Meta no tiene un píxel que mida las ventas. Conectalo desde tu tienda y volvé.',
  not_scheduled:'La campaña quedó creada y pausada, pero Meta no guardó bien el horario. Activala vos cuando quieras.',
  unknown_ad:'No encontramos ese anuncio en tu cuenta publicitaria.',
  ad_closed:'Ese anuncio está archivado o borrado en Meta: ya no se puede prender ni apagar.',
  change_unsure:'Le pedimos el cambio a Meta, pero todavía no lo confirmó. Fijate en el Administrador de anuncios antes de volver a intentar.',
  campaign_unsure:'Le pedimos la campaña a Meta, pero no nos confirmó si la creó. Fijate en el Administrador de anuncios antes de volver a intentar, así no queda repetida.',
  too_many:'Creaste muchos anuncios seguidos. Esperá una hora y seguí.',
};
// Lo que se arregla solo esperando: se vuelve a intentar sin molestar a nadie.
export const waitAndRetry=(code:string)=>code==='meta_busy';
// Con estos no tiene sentido seguir con los demás conjuntos: van a fallar igual.
export const stopsLaunch=(code:string)=>['meta_busy','meta_reconnect','meta_permission'].includes(code);
export const adLaunchError=(code:string|undefined)=>ERRORS[code||'']||'Meta no aceptó el pedido. No se creó ningún anuncio.';

export const adsManagerAdUrl=(accountId:string,adId:string)=>`https://adsmanager.facebook.com/adsmanager/manage/ads?act=${accountId.replace(/^act_/,'')}&selected_ad_ids=${adId}`;
