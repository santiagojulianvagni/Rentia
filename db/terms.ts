import { createHmac } from 'node:crypto';
import { database } from './client';
import { clientIp, rateLimitKey } from '../lib/rate-limit';
import { TERMS_VERSION } from '../lib/terms';
import { termsPersonKey, termsStatus, type TermsSource } from '../lib/terms-acceptance';

export type TermsAcceptance={terms_version:string;accepted_at:string;source:string};

// Registro de aceptaciones de los Términos y la Política de privacidad (tabla terms_acceptances).
// Solo se agregan filas: cada aceptación queda guardada con su versión, fecha y origen.
export async function recordTermsAcceptance(input:{storeUserId:string|null;personKey:string;version:string;source:TermsSource;ipHash:string|null;userAgent:string|null;acceptedAt?:string}) {
  await database().prepare('INSERT INTO terms_acceptances (store_user_id,person_key,terms_version,accepted_at,source,ip_hash,user_agent) VALUES (?,?,?,?,?,?,?)')
    .bind(input.storeUserId,input.personKey,input.version,input.acceptedAt||new Date().toISOString(),input.source,input.ipHash,input.userAgent?input.userAgent.slice(0,300):null).run();
}

export async function hasAcceptedTerms(personKey:string,version:string) {
  return Boolean(await database().prepare('SELECT 1 AS found FROM terms_acceptances WHERE person_key=? AND terms_version=? LIMIT 1').bind(personKey,version).first());
}

export async function latestAcceptance(personKey:string) {
  return database().prepare('SELECT terms_version,accepted_at,source FROM terms_acceptances WHERE person_key=? ORDER BY accepted_at DESC, id DESC LIMIT 1').bind(personKey).first<TermsAcceptance>();
}

// Huella de la IP con una clave secreta del servidor (HMAC): sin la clave no se puede recuperar la IP
// probando direcciones. Sin clave configurada (pruebas locales), la huella común de rateLimitKey.
export function termsIpHash(ip:string,secret=process.env.TOKEN_ENCRYPTION_KEY) {
  return secret?createHmac('sha256',secret).update(`rentia-terms-ip:${ip}`).digest('hex').slice(0,32):rateLimitKey('terms-ip',ip);
}

// Aceptación desde un pedido del navegador: la IP se guarda solo como huella y el navegador recortado.
export async function recordTermsFromRequest(request:Request,user:{id:string;clerkUserId:string|null},source:TermsSource,storeUserId:string|null=user.id) {
  const ip=clientIp(request);
  await recordTermsAcceptance({storeUserId,personKey:termsPersonKey(user),version:TERMS_VERSION,source,ipHash:ip==='unknown'?null:termsIpHash(ip),userAgent:request.headers.get('user-agent')});
}

// Estado para el panel: si la persona aceptó la versión vigente, una anterior o ninguna.
export async function termsStatusFor(user:{id:string;clerkUserId:string|null},now=new Date()) {
  const personKey=termsPersonKey(user);
  // Las tiendas que ya existían al publicarse esta versión cuentan como aceptación anterior de todo su
  // equipo (fila 'legacy' de la migración 0047): tienen el aviso de 30 días antes de que sea obligatoria.
  const row=await database().prepare("SELECT COUNT(*) FILTER (WHERE person_key=? AND terms_version=?) AS current,COUNT(*) FILTER (WHERE (person_key=? AND terms_version<>?) OR (source='legacy' AND store_user_id=?)) AS previous FROM terms_acceptances WHERE person_key=? OR (source='legacy' AND store_user_id=?)")
    .bind(personKey,TERMS_VERSION,personKey,TERMS_VERSION,user.id,personKey,user.id).first<{current:number|string;previous:number|string}>();
  return termsStatus({accepted:Number(row?.current||0)>0,previouslyAccepted:Number(row?.previous||0)>0},now);
}
