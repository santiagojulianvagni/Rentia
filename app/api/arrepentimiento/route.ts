import { randomInt } from 'node:crypto';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createWithdrawalRequest } from '../../../db/database';
import { EMAIL_REPLY_TO, sendEmail } from '../../../lib/email/send';
import { withdrawalInternalEmail, withdrawalReceivedEmail } from '../../../lib/email/templates';
import { publicOrigin } from '../../../lib/public-origin';
import { clientIp, hitRateLimit, hitRateLimits, rateLimitKey } from '../../../lib/rate-limit';

// Botón de arrepentimiento (Res. 424/2020): no pide cuenta ni registro. Devuelve el código de
// trámite en el momento y lo manda por mail; a Rentia le llega un aviso para resolverlo.
const Body=z.object({
  name:z.string().trim().min(2).max(120),
  email:z.string().trim().toLowerCase().email().max(200),
  store:z.string().trim().max(120).optional().default(''),
  reason:z.string().trim().max(1000).optional().default(''),
  website:z.string().max(0).optional().default(''), // trampa para bots: los humanos no la ven
});

// Topes contra el abuso. Los pedidos se registran siempre que la conexión no pase su límite (es un
// derecho del consumidor); los mails tienen además un tope por destinatario y uno general, para que
// nadie pueda usar el formulario para llenar de mails de Rentia la casilla de otra persona.
const WITHDRAWAL_LIMITS={perIpPerHour:5,requestsPerHour:100,mailsPerRecipientPerDay:3,mailsPerHour:30,internalMailsPerHour:30};
const HOUR=3600,DAY=86400;

const ALPHABET='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const withdrawalCode=()=>`ARR-${Array.from({length:8},()=>ALPHABET[randomInt(ALPHABET.length)]).join('')}`;

// Solo desde el formulario del propio sitio: otro sitio no puede hacer que el navegador de sus
// visitantes mande pedidos (el Origin y Sec-Fetch-Site los pone el navegador).
function sameSite(request:Request) {
  const fetchSite=request.headers.get('sec-fetch-site');
  if(fetchSite&&fetchSite!=='same-origin') return false;
  const origin=request.headers.get('origin');
  if(!origin) return false;
  const allowed=new Set([new URL(request.url).origin]);
  try { allowed.add(publicOrigin()); } catch { /* sin origen público configurado */ }
  return allowed.has(origin);
}

export async function POST(request:Request) {
  if(!sameSite(request)) return NextResponse.json({error:'invalid_origin'},{status:403});
  if(!/^application\/json\b/i.test(request.headers.get('content-type')||'')) return NextResponse.json({error:'unsupported_media_type'},{status:415});
  let parsed;
  try { parsed=Body.safeParse(await request.json()); }
  catch { return NextResponse.json({error:'invalid_body'},{status:400}); }
  if (!parsed.success) return NextResponse.json({error:'invalid_body',fields:parsed.error.issues.map(issue=>issue.path.join('.'))},{status:400});
  const body=parsed.data;
  const ipHash=rateLimitKey('withdrawal-ip',clientIp(request));
  const blocked=await hitRateLimits([
    {bucket:`withdrawal:ip:${ipHash}`,limit:WITHDRAWAL_LIMITS.perIpPerHour,windowSeconds:HOUR},
    {bucket:'withdrawal:all',limit:WITHDRAWAL_LIMITS.requestsPerHour,windowSeconds:HOUR},
  ]);
  if (blocked) return NextResponse.json({error:blocked.bucket==='withdrawal:all'?'busy':'too_many_requests'},{status:429,headers:{'retry-after':String(blocked.retryAfterSeconds)}});
  const code=withdrawalCode();
  const {userId}=await createWithdrawalRequest({code,name:body.name,email:body.email,store:body.store||null,reason:body.reason||null,ipHash});
  // El mail al comprador no repite nada de lo que se escribió en el formulario (la dirección
  // todavía no está verificada): solo el código. Si se pasó algún tope, el código igual queda
  // registrado y se muestra en pantalla.
  const mailBlocked=await hitRateLimits([
    {bucket:`withdrawal:mail:${rateLimitKey('withdrawal-mail',body.email)}`,limit:WITHDRAWAL_LIMITS.mailsPerRecipientPerDay,windowSeconds:DAY},
    {bucket:'withdrawal:mail:all',limit:WITHDRAWAL_LIMITS.mailsPerHour,windowSeconds:HOUR},
  ]).catch(()=>({allowed:false}));
  const internalAllowed=(await hitRateLimit({bucket:'withdrawal:internal',limit:WITHDRAWAL_LIMITS.internalMailsPerHour,windowSeconds:HOUR}).catch(()=>({allowed:false}))).allowed;
  // Los mails no frenan el pedido: el código ya quedó registrado y se muestra en pantalla.
  const [userMail]=await Promise.all([
    mailBlocked?Promise.resolve({sent:false}):sendEmail(body.email,withdrawalReceivedEmail({code}),{idempotencyKey:`withdrawal:${code}:user`}).catch(()=>({sent:false})),
    internalAllowed?sendEmail(EMAIL_REPLY_TO,withdrawalInternalEmail({code,name:body.name,email:body.email,store:body.store||null,reason:body.reason||null,accountFound:Boolean(userId)}),{idempotencyKey:`withdrawal:${code}:internal`}).catch(()=>undefined):Promise.resolve(undefined),
  ]);
  return NextResponse.json({ok:true,code,emailed:Boolean((userMail as {sent?:boolean}|undefined)?.sent)});
}
