import { hitRateLimits } from './rate-limit';

// Las sincronizaciones de publicidad gastan el cupo diario que Google, TikTok y Meta le dan a Rentia
// para todas las tiendas juntas. Una tienda puede actualizar varias veces seguidas, pero no sin
// límite; traer el historial completo (al cambiar de cuenta) tiene un tope más bajo.
export const AD_SYNC_LIMITS={perTenMinutes:6,fullPerHour:3};
export const AD_SYNC_BUSY_MESSAGE='Ya actualizamos hace un momento. Probá de nuevo en unos minutos.';

export type AdProvider='google_ads'|'tiktok'|'meta';

export async function adSyncAllowed(userId:string,provider:AdProvider,full=false) {
  const rules=[{bucket:`ad-sync:${provider}:${userId}`,limit:AD_SYNC_LIMITS.perTenMinutes,windowSeconds:600}];
  if (full) rules.push({bucket:`ad-sync-full:${provider}:${userId}`,limit:AD_SYNC_LIMITS.fullPerHour,windowSeconds:3600});
  return !(await hitRateLimits(rules));
}
