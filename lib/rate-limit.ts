import { createHash } from 'node:crypto';
import { database } from '../db/client';

// Límites de uso guardados en la base (tabla rate_limits), así valen igual en todas las funciones
// de Vercel. Cada pedido suma uno en un solo paso (INSERT … ON CONFLICT … RETURNING), de modo que
// varios pedidos en paralelo no pueden pasar todos a la vez el control.

export type RateLimit={bucket:string;limit:number;windowSeconds:number};
export type RateLimitResult={allowed:boolean;bucket:string;hits:number;limit:number;retryAfterSeconds:number};

// Huella corta para claves con datos personales (IP, email): nunca se guardan en claro.
export function rateLimitKey(...parts:string[]) {
  return createHash('sha256').update(`rentia-rate-limit:${parts.join('\u0000')}`).digest('hex').slice(0,32);
}

// IP del visitante según Vercel (x-real-ip, o la primera de x-forwarded-for).
export function clientIp(request:Request) {
  const real=request.headers.get('x-real-ip')?.trim();
  if(real) return real;
  return (request.headers.get('x-forwarded-for')||'').split(',')[0].trim()||'unknown';
}

export async function hitRateLimit(rule:RateLimit,now=Date.now()):Promise<RateLimitResult> {
  const windowMs=Math.max(1,Math.round(rule.windowSeconds*1000));
  const windowStart=Math.floor(now/windowMs)*windowMs;
  const row=await database().prepare('INSERT INTO rate_limits (bucket,window_start,hits,expires_at) VALUES (?,?,1,?) ON CONFLICT(bucket,window_start) DO UPDATE SET hits=rate_limits.hits+1 RETURNING hits')
    .bind(rule.bucket,windowStart,windowStart+windowMs).first<{hits:number|string}>();
  const hits=Number(row?.hits||0);
  // De vez en cuando se borran las ventanas vencidas (también lo hace la limpieza diaria).
  if(Math.random()<0.01) await pruneRateLimits(now).catch(()=>undefined);
  return {allowed:hits<=rule.limit,bucket:rule.bucket,hits,limit:rule.limit,retryAfterSeconds:Math.max(1,Math.ceil((windowStart+windowMs-now)/1000))};
}

// Suma uno en cada regla, en orden, y se detiene en la primera que ya está completa.
export async function hitRateLimits(rules:RateLimit[],now=Date.now()):Promise<RateLimitResult|null> {
  for(const rule of rules) {
    const result=await hitRateLimit(rule,now);
    if(!result.allowed) return result;
  }
  return null;
}

// Cuántos pedidos lleva una clave en la ventana actual, sin sumar.
export async function peekRateLimit(rule:RateLimit,now=Date.now()) {
  const windowMs=Math.max(1,Math.round(rule.windowSeconds*1000));
  const row=await database().prepare('SELECT hits FROM rate_limits WHERE bucket=? AND window_start=?').bind(rule.bucket,Math.floor(now/windowMs)*windowMs).first<{hits:number|string}>();
  return Number(row?.hits||0);
}

export async function pruneRateLimits(now=Date.now()) {
  await database().prepare('DELETE FROM rate_limits WHERE expires_at<?').bind(now).run();
}
