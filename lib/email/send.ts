import type { Email } from './templates';
import { translateEmail } from './translate';
import type { UiLanguage } from '../ui-translate';

// Envío por Resend (https://resend.com) con su API HTTP, sin dependencias. Sin RESEND_API_KEY
// no se manda nada: la app funciona igual y el aviso queda registrado como "sin configurar".
export const EMAIL_FROM='Rentia <hola@rentiaapp.com>';
export const EMAIL_REPLY_TO='hola@rentiaapp.com';

export type SendResult={sent:true;id:string}|{sent:false;reason:string};
// Adjuntos (por ejemplo, la factura en PDF) y remitente con el nombre de la tienda para los mails
// que Rentia manda en nombre de un vendedor a sus compradores.
export type EmailAttachment={filename:string;content:Buffer};
const senderName=(name:string)=>name.replace(/[<>"\r\n\\]/g,'').replace(/\s+/g,' ').trim().slice(0,60);

export async function sendEmail(to:string,original:Email,options:{idempotencyKey:string;apiKey?:string;fetcher?:typeof fetch;lang?:UiLanguage;attachments?:EmailAttachment[];fromName?:string;replyTo?:string|null}):Promise<SendResult> {
  const apiKey=options.apiKey??process.env.RESEND_API_KEY;
  if (!apiKey) return {sent:false,reason:'not_configured'};
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)||to.endsWith('.invalid')) return {sent:false,reason:'invalid_recipient'};
  // Cada mail sale en el idioma que el dueño eligió en el panel (español si no eligió otro).
  const email=translateEmail(original,options.lang??await recipientLanguage(to,Boolean(options.fetcher)));
  try {
    const response=await (options.fetcher||fetch)('https://api.resend.com/emails',{
      method:'POST',
      headers:{authorization:`Bearer ${apiKey}`,'content-type':'application/json','idempotency-key':options.idempotencyKey.slice(0,256)},
      body:JSON.stringify({
        from:options.fromName&&senderName(options.fromName)?`${senderName(options.fromName)} <facturas@rentiaapp.com>`:EMAIL_FROM,to:[to],
        ...(options.replyTo===null?{}:{reply_to:options.replyTo??EMAIL_REPLY_TO}),
        subject:email.subject,html:email.html,text:email.text,
        ...(options.attachments?.length?{attachments:options.attachments.map(item=>({filename:item.filename,content:item.content.toString('base64')}))}:{}),
      }),
      signal:AbortSignal.timeout(15000),
    });
    const data=await response.json().catch(()=>({})) as {id?:string;message?:string;name?:string};
    if (!response.ok||!data.id) return {sent:false,reason:`resend_${response.status}${data.name?`_${data.name}`:''}`};
    return {sent:true,id:data.id};
  } catch (error) {
    return {sent:false,reason:error instanceof Error&&error.name==='TimeoutError'?'timeout':'network'};
  }
}

async function recipientLanguage(to:string,testing:boolean):Promise<UiLanguage> {
  if (testing) return 'es';
  try {
    const { getAccountLanguageByEmail }=await import('../../db/database');
    return await getAccountLanguageByEmail(to);
  } catch { return 'es'; }
}
