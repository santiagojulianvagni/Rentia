// Tope de miembros por organización que permite Clerk. Todos los planes de Clerk incluyen hasta 20
// miembros por organización (clerk.com/pricing: "Up to 20 members per Organization"). Para más hace
// falta el agregado "Enhanced B2B Authentication" de Clerk y subir CLERK_ORG_MEMBER_CAP en Vercel.
export const CLERK_INCLUDED_MEMBER_CAP=20;
// Tope viejo del plan gratuito de Clerk: si Clerk rechaza el cupo del plan, se reintenta con este.
export const CLERK_LEGACY_MEMBER_CAP=5;

export function clerkMemberCap(env:Record<string,string|undefined>=process.env) {
  const value=Number(env.CLERK_ORG_MEMBER_CAP);
  return Number.isInteger(value)&&value>0?value:CLERK_INCLUDED_MEMBER_CAP;
}

// Límite a pedirle a Clerk para una tienda: el del plan de Rentia, sin pasar el tope de Clerk.
export function clerkMemberLimit(planLimit:number|null,env:Record<string,string|undefined>=process.env) {
  const cap=clerkMemberCap(env);
  return planLimit===null?cap:Math.min(planLimit,cap);
}

// Cupos a probar en orden: el del plan y, si Clerk lo rechaza (una instancia de Clerk que sigue con
// el tope viejo), el tope viejo. Sin repetidos.
export function clerkMemberLimits(planLimit:number|null,env:Record<string,string|undefined>=process.env) {
  const first=clerkMemberLimit(planLimit,env);
  return first>CLERK_LEGACY_MEMBER_CAP?[first,CLERK_LEGACY_MEMBER_CAP]:[first];
}

// Si Clerk rechazó el cupo pedido: respondió 400, 402, 403 o 422 y, si dice qué dato rechazó, es el
// cupo de miembros. Una caída, un tiempo agotado, un 429 o un 5xx NO cuentan: reintentar ahí podría,
// por ejemplo, crear dos organizaciones para la misma tienda (Clerk pudo haber creado la primera).
const REJECTED_STATUS=new Set([400,402,403,422]);
export function clerkRejectedLimit(error:unknown) {
  const value=error&&typeof error==='object'?error as {status?:unknown;errors?:unknown}:null;
  if(!value||!REJECTED_STATUS.has(Number(value.status)))return false;
  const params=(Array.isArray(value.errors)?value.errors:[]).map(item=>String((item as {meta?:{paramName?:unknown}}|null)?.meta?.paramName||'')).filter(Boolean);
  return !params.length||params.some(name=>/max_?allowed_?memberships/i.test(name));
}

// Le pasa a Clerk el cupo del plan; si lo rechaza, prueba con el tope viejo. Devuelve el cupo que
// Clerk aceptó. Cualquier otro error se propaga enseguida, sin reintentar.
export async function applyClerkMemberLimit<T>(planLimit:number|null,apply:(limit:number)=>Promise<T>,env:Record<string,string|undefined>=process.env) {
  let failure:unknown=null;
  for(const limit of clerkMemberLimits(planLimit,env)) {
    try { return {limit,result:await apply(limit)}; }
    catch(error) { if(!clerkRejectedLimit(error))throw error;failure=error; }
  }
  throw failure;
}
