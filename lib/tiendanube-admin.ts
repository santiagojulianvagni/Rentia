// Link a "Mis aplicaciones" del Administrador Nube de la tienda: desde ahí se desinstala Rentia,
// que es la forma de desconectar Tiendanube (Tiendanube avisa la desinstalación y Rentia corta la conexión).
export const TIENDANUBE_LOGIN_URL='https://www.tiendanube.com/login';

type StoreInfo={original_domain?:unknown;url_with_protocol?:unknown};

export function tiendanubeAppsAdminLink(store:StoreInfo|null|undefined) {
  const raw=typeof store?.original_domain==='string'&&store.original_domain.trim()
    ? store.original_domain.trim()
    : typeof store?.url_with_protocol==='string'?store.url_with_protocol.trim():'';
  const host=raw.replace(/^https?:\/\//i,'').replace(/\/.*$/,'').toLowerCase();
  // Solo dominios de Tiendanube/Nuvemshop: el administrador vive en el dominio original de la tienda.
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)*\.(mitiendanube\.com|lojavirtualnuvem\.com\.br|nuvemshop\.com\.br|tiendanube\.com)$/.test(host)) return TIENDANUBE_LOGIN_URL;
  return `https://${host}/admin/apps/`;
}
