// Renti con IA: cuántas preguntas por día tiene cada plan y cuánto cuesta cada respuesta.
// Sin dependencias del servidor, para poder probarlo solo.

export type PlanKey='free'|'starter'|'growth'|'pro'|'scale'|'enterprise'|'trial';

// Preguntas por día y por tienda. La prueba gratis usa el cupo de Growth.
export const DAILY_QUESTIONS:Record<PlanKey,number>={free:3,starter:10,growth:25,pro:50,scale:50,enterprise:100,trial:25};
export const MAX_QUESTION_CHARS=500;
export const MAX_HISTORY_TURNS=6;
export const MAX_HISTORY_CHARS=2500;
// Tope de gasto de toda Rentia en el mes, en dólares (se puede cambiar con RENTIA_AI_MONTHLY_BUDGET_USD).
export const DEFAULT_MONTHLY_BUDGET_USD=80;

// Precios por millón de tokens de Claude Opus 5.5 (dólares). Escribir en el caché cuesta 1,25 veces la entrada.
export const PRICE={input:4,output:20,cacheRead:0.2,cacheWrite:5};
export type Usage={input_tokens?:number|null;output_tokens?:number|null;cache_read_input_tokens?:number|null;cache_creation_input_tokens?:number|null};

// Costo en millonésimas de dólar (entero, para sumar sin errores de redondeo).
export function costMicros(usage:Usage) {
  const n=(value:number|null|undefined)=>Math.max(0,Number(value)||0);
  return Math.ceil(n(usage.input_tokens)*PRICE.input+n(usage.output_tokens)*PRICE.output+n(usage.cache_read_input_tokens)*PRICE.cacheRead+n(usage.cache_creation_input_tokens)*PRICE.cacheWrite);
}

export function monthlyBudgetMicros(value:string|undefined) {
  const usd=Number(value);
  return Math.round((Number.isFinite(usd)&&usd>0?usd:DEFAULT_MONTHLY_BUDGET_USD)*1_000_000);
}

export type HistoryTurn={role:'user'|'assistant';text:string};
// Los últimos mensajes del chat guardado (se leen de la base, no del navegador): solo texto, alternando,
// recortados y sin turnos vacíos.
export function cleanHistory(value:unknown):HistoryTurn[] {
  if (!Array.isArray(value)) return [];
  const turns:HistoryTurn[]=[];
  for (const item of value.slice(-MAX_HISTORY_TURNS)) {
    if (!item||typeof item!=='object') continue;
    const {role,text}=item as {role?:unknown;text?:unknown};
    if ((role!=='user'&&role!=='assistant')||typeof text!=='string') continue;
    const clean=text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g,'').trim().slice(0,MAX_HISTORY_CHARS);
    if (!clean) continue;
    if (turns.length&&turns[turns.length-1].role===role) turns[turns.length-1]={role,text:clean};
    else turns.push({role,text:clean});
  }
  // Tiene que empezar con una pregunta y terminar con una respuesta (la pregunta nueva va aparte).
  while (turns.length&&turns[0].role!=='user') turns.shift();
  while (turns.length&&turns[turns.length-1].role!=='assistant') turns.pop();
  return turns;
}
