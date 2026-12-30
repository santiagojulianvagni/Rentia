import { CONNECTIONS, type ConnectionKey } from './connections';

// Qué pasó al volver de conectar una plataforma (/panel?section=integraciones&error=… o &connected=…) y qué botón
// tocar. Cada código que mandan las rutas de app/api/integrations tiene que estar acá: lo revisa el test.
export type ConnectionMessage={ok:boolean;text:string;action?:{label:string;href:string}};
const retry=(key:ConnectionKey,label='Volver a intentar')=>({label,href:CONNECTIONS[key].start});
const HELP={label:'Escribinos',href:'mailto:hola@rentiaapp.com'};
const bad=(text:string,action?:{label:string;href:string}):ConnectionMessage=>({ok:false,text,action});

const platform=(key:ConnectionKey,prefix:string=key):Record<string,ConnectionMessage>=>{const {name}=CONNECTIONS[key];return {
  [`${prefix}_denied`]:bad(`No llegaste a aceptar el permiso en ${name}. Rentia solo lee tus datos: si querés, probá de nuevo y aceptá.`,retry(key)),
  [`${prefix}_oauth`]:bad(`${name} no terminó de confirmar la conexión. Probá de nuevo.`,retry(key)),
  [`${prefix}_state`]:bad(`Pasó demasiado tiempo o se abrió en otro navegador, así que ${name} no quedó conectada. Empezá de nuevo desde acá.`,retry(key)),
  [`${prefix}_connection`]:bad(`No pudimos terminar de conectar ${name}. Probá de nuevo; si se repite, escribinos.`,retry(key)),
  [`${prefix}_credentials`]:bad(`La conexión con ${name} no está disponible en este momento. Es algo nuestro: escribinos y lo resolvemos.`,HELP),
  [`${prefix}_not_configured`]:bad(`La conexión con ${name} todavía no está disponible.`),
};};

const ERRORS:Record<string,ConnectionMessage>={
  ...platform('meta'),...platform('tiktok'),...platform('google_ads'),...platform('mercadolibre'),...platform('tiendanube'),...platform('shopify'),
  forbidden:bad('Tu usuario no puede conectar plataformas. Pedile a quien administra la cuenta que lo haga o que te dé el permiso en Equipo.'),
  oauth_session:bad('Tu sesión de Rentia cambió en el medio y no quedó conectada. Empezá de nuevo.'),
  meta_sync:bad('Meta quedó conectada, pero no pudimos traer tus campañas. Tocá Actualizar en unos minutos; si sigue igual, volvé a conectarla.',retry('meta','Volver a conectar')),
  tiktok_sync:bad('TikTok Ads quedó conectada, pero no pudimos traer tus campañas. Tocá Actualizar en unos minutos.'),
  google_ads_sync:bad('Google Ads quedó conectada, pero no pudimos traer tus campañas. Tocá Actualizar en unos minutos.'),
  google_ads_scope:bad('Faltó aceptar el permiso para ver tus cuentas de Google Ads. Probá de nuevo y dejá tildada esa casilla.',retry('google_ads')),
  invalid_oauth:bad('La tienda no terminó de confirmar la conexión. Probá de nuevo.'),
  token_exchange:bad('La tienda no nos entregó el permiso. Suele pasar si la página quedó abierta mucho tiempo: probá de nuevo.'),
  missing_credentials:bad('La conexión con tu tienda no está disponible en este momento. Es algo nuestro: escribinos y lo resolvemos.',HELP),
  shopify_invalid_shop:bad('No reconocimos la tienda de Shopify. Instalá Rentia desde la tienda de apps de Shopify.'),
  store_already_connected:bad('Esa tienda ya está conectada a otra cuenta de Rentia. Entrá con esa cuenta o escribinos.',HELP),
  mercadolibre_browser:bad('Pasó demasiado tiempo o se abrió en otro navegador, así que Mercado Libre no quedó conectada. Empezá de nuevo desde acá.',retry('mercadolibre')),
  mercadolibre_session:bad('Tu sesión de Rentia cambió en el medio y no quedó conectada. Empezá de nuevo.',retry('mercadolibre')),
  mercadolibre_app_credentials:bad('Mercado Libre no reconoció a Rentia. Es algo nuestro: volver a probar no lo arregla, escribinos.',HELP),
  mercadolibre_grant:bad('Mercado Libre no aceptó la autorización. Suele pasar si la página quedó abierta mucho tiempo: probá de nuevo.',retry('mercadolibre')),
  mercadolibre_permissions:bad('Mercado Libre no le dio a Rentia los permisos que necesita. Es algo nuestro: escribinos y lo resolvemos.',HELP),
  mercadolibre_app_blocked:bad('Mercado Libre tiene frenada la conexión con Rentia. Es algo nuestro: escribinos y lo resolvemos.',HELP),
  mercadolibre_operator:bad('Entraste con un usuario colaborador. Mercado Libre pide que autorice la cuenta principal, la del titular.',retry('mercadolibre')),
  mercadolibre_access:bad('Mercado Libre no nos dejó entrar. Es algo nuestro: volver a probar puede no alcanzar, escribinos.',HELP),
  mercadolibre_temporary:bad('Mercado Libre no contestó. Esperá un momento y probá de nuevo.',retry('mercadolibre')),
  mercadolibre_other_account:bad('Entraste a Mercado Libre con otra cuenta, no con la de esta tienda, así que no cambiamos nada. Cerrá esa sesión en mercadolibre.com.ar, entrá con la cuenta de la tienda y probá de nuevo.',retry('mercadolibre')),
  mercadolibre_account_conflict:bad('Esa cuenta de Mercado Libre ya está conectada en otra tienda de Rentia. Escribinos y lo resolvemos.',HELP),
};
const ok=(text:string):ConnectionMessage=>({ok:true,text});
const CONNECTED:Record<string,ConnectionMessage>={
  tiendanube:ok('Tiendanube quedó conectada. Estamos trayendo tus ventas y productos: puede tardar unos minutos.'),
  shopify:ok('Shopify quedó conectada. Estamos trayendo tus ventas y productos: puede tardar unos minutos.'),
  meta:ok('Meta Ads quedó conectada. Fijate abajo que esté marcada la cuenta con la que pagás tus anuncios.'),
  tiktok:ok('TikTok Ads quedó conectada. Fijate abajo que esté elegida la cuenta con la que pagás tus anuncios.'),
  google_ads:ok('Google Ads quedó conectada. Fijate abajo que esté elegida la cuenta con la que pagás tus anuncios.'),
};

export function connectionMessage(params:URLSearchParams):ConnectionMessage|null {
  const error=params.get('error'),connected=params.get('connected'),gone=params.get('disconnected'),setup=params.get('setup');
  if(error)return ERRORS[error]||bad('No pudimos completar la conexión. Probá de nuevo; si se repite, escribinos.',HELP);
  if(setup==='mercadolibre_import')return ok('Mercado Libre quedó conectada. Estamos trayendo hasta 12 meses de ventas: sigue sola aunque cierres Rentia.');
  if(setup==='meta'||setup==='tiendanube')return ERRORS[`${setup}_credentials`];
  if(params.get('automation')==='pending')return ok('Tu tienda quedó conectada. Los avisos de ventas nuevas se activan solos en un rato; mientras tanto podés tocar Actualizar.');
  if(connected)return CONNECTED[connected]||null;
  if(gone&&Object.hasOwn(CONNECTIONS,gone))return ok(`${CONNECTIONS[gone as ConnectionKey].name} quedó desconectada. Rentia ya no la lee; lo que se había importado sigue en tu cuenta.`);
  return null;
}
export const knownConnectionError=(code:string)=>Object.hasOwn(ERRORS,code);
