import { NextResponse } from 'next/server';
import { z } from 'zod';
import { hitRateLimit } from '../../../lib/rate-limit';
import { askAssistant, assistantStatus } from '../../../server/assistant';
import { route } from '../../../server/http/route';

// Renti con IA. GET: si está disponible y cuántas preguntas quedan hoy. POST: una pregunta.
export const maxDuration=60;

const Body=z.object({
  question:z.string().max(2000),
  history:z.array(z.object({role:z.string().max(20),text:z.string().max(6000)})).max(20).optional(),
  lang:z.string().max(10).optional(),
});
const STATUS:Record<string,number>={not_available:404,forbidden:403,invalid_question:400,question_too_long:400,daily_limit:429,paused:503,failed:502};

export const GET=route({},async({user})=>assistantStatus(user));

export const POST=route({body:Body,invalidBody:'invalid_question'},async({user,body})=>{
  // Una pregunta cada 8 segundos por persona, para que nadie la use en ráfaga.
  const limited=await hitRateLimit({bucket:`ai:${user.clerkUserId||user.email}`,limit:1,windowSeconds:8});
  if (!limited.allowed) return NextResponse.json({error:'too_fast'},{status:429,headers:{'retry-after':String(limited.retryAfterSeconds)}});
  const result=await askAssistant(user,body);
  if (!result.ok) return NextResponse.json({error:result.error},{status:STATUS[result.error]||400});
  return {answer:result.answer,remaining:result.remaining,limit:result.limit};
});
