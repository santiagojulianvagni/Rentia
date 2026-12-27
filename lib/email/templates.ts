// Mails de Rentia: un mismo diseño (franja oscura con el logo, tarjeta blanca, botón turquesa)
// armado con tablas y estilos en línea, que es lo que respetan Gmail, Outlook y Apple Mail.
// Cada plantilla devuelve asunto, HTML y texto plano.

import { getPlan } from '../plans';

export const APP_URL='https://www.rentiaapp.com';
export type Email={subject:string;html:string;text:string};

const esc=(value:string)=>value.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
const firstName=(name:string|null|undefined)=>(name||'').trim().split(/\s+/)[0]||'';
const hello=(name:string|null|undefined)=>firstName(name)?`¡Hola, ${firstName(name)}!`:'¡Hola!';
export const longDate=(iso:string)=>new Intl.DateTimeFormat('es-AR',{day:'numeric',month:'long',year:'numeric',timeZone:'America/Argentina/Buenos_Aires'}).format(new Date(iso));
const pesos=(amount:number)=>`$ ${new Intl.NumberFormat('es-AR',{maximumFractionDigits:0}).format(amount)}`;

export type Block={kind:'p';text:string}|{kind:'box';tone:'info'|'warn'|'ok';title:string;text:string}|{kind:'rows';rows:Array<[string,string]>}|{kind:'list';items:string[]}|{kind:'link';label:string;url:string};
type Layout={preheader:string;eyebrow:string;title:string;greeting:string;blocks:Block[];cta?:{label:string;url:string};note?:string};

const COLORS={ink:'#0b1826',text:'#2a3b4c',muted:'#6b7c8d',line:'#e3e9ef',bg:'#eef3f7',accent:'#21d4c2',accentInk:'#031513',accentDark:'#0b8f83'};
const TONES={info:{bg:'#eafaf8',border:'#bfeee8',title:'#0b6f66'},warn:{bg:'#fff7e8',border:'#f6dcaa',title:'#8a5a00'},ok:{bg:'#eafaf1',border:'#bfe9cf',title:'#17703f'}};

function block(item:Block) {
  if (item.kind==='p') return `<p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:${COLORS.text}">${esc(item.text)}</p>`;
  if (item.kind==='box') {
    const tone=TONES[item.tone];
    return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:4px 0 20px;background:${tone.bg};border:1px solid ${tone.border};border-radius:12px"><tr><td style="padding:14px 16px"><p style="margin:0 0 4px;font-size:14px;font-weight:700;color:${tone.title}">${esc(item.title)}</p><p style="margin:0;font-size:14px;line-height:1.55;color:${COLORS.text}">${esc(item.text)}</p></td></tr></table>`;
  }
  if (item.kind==='link') return `<p style="margin:-8px 0 20px;font-size:15px;line-height:1.6"><a href="${esc(item.url)}" style="color:${COLORS.accentDark};font-weight:700">${esc(item.label)}</a></p>`;
  if (item.kind==='rows') return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 20px;border-top:1px solid ${COLORS.line}">${item.rows.map(([label,value])=>`<tr><td style="padding:10px 0;border-bottom:1px solid ${COLORS.line};font-size:14px;color:${COLORS.muted}">${esc(label)}</td><td align="right" style="padding:10px 0;border-bottom:1px solid ${COLORS.line};font-size:14px;font-weight:700;color:${COLORS.ink}">${esc(value)}</td></tr>`).join('')}</table>`;
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 20px">${item.items.map(text=>`<tr><td width="22" valign="top" style="padding:3px 0;font-size:15px;color:${COLORS.accentDark};font-weight:700">✓</td><td style="padding:3px 0;font-size:15px;line-height:1.5;color:${COLORS.text}">${esc(text)}</td></tr>`).join('')}</table>`;
}

export function render(layout:Layout):{html:string;text:string} {
  const cta=layout.cta?`<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 24px"><tr><td style="border-radius:10px;background:${COLORS.accent}"><a href="${esc(layout.cta.url)}" style="display:inline-block;padding:13px 26px;font-size:15px;font-weight:700;color:${COLORS.accentInk};text-decoration:none;border-radius:10px">${esc(layout.cta.label)}</a></td></tr></table>`:'';
  const html=`<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light only"><title>${esc(layout.title)}</title></head>
<body style="margin:0;padding:0;background:${COLORS.bg};font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(layout.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${COLORS.bg}"><tr><td align="center" style="padding:28px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px">
<tr><td style="background:${COLORS.ink};border-radius:16px 16px 0 0;padding:22px 28px"><table role="presentation" cellpadding="0" cellspacing="0"><tr><td><img src="${APP_URL}/apple-icon.png" width="32" height="32" alt="" style="display:block;border-radius:8px"></td><td style="padding-left:10px;font-size:19px;font-weight:700;color:#ffffff;letter-spacing:-.2px">Rentia</td></tr></table></td></tr>
<tr><td style="background:#ffffff;border-radius:0 0 16px 16px;padding:30px 28px 26px;border:1px solid ${COLORS.line};border-top:0">
<p style="margin:0 0 8px;font-size:12px;font-weight:700;letter-spacing:1.2px;text-transform:uppercase;color:${COLORS.accentDark}">${esc(layout.eyebrow)}</p>
<h1 style="margin:0 0 18px;font-size:24px;line-height:1.25;color:${COLORS.ink}">${esc(layout.title)}</h1>
<p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:${COLORS.text}">${esc(layout.greeting)}</p>
${layout.blocks.map(block).join('\n')}
${cta}
${layout.note?`<p style="margin:0;font-size:13px;line-height:1.55;color:${COLORS.muted}">${esc(layout.note)}</p>`:''}
</td></tr>
<tr><td align="center" style="padding:20px 16px 4px;font-size:12px;line-height:1.6;color:${COLORS.muted}">Rentia · La ganancia real de tu tienda<br>¿Dudas? Respondé este mail o escribinos a <a href="mailto:hola@rentiaapp.com" style="color:${COLORS.accentDark}">hola@rentiaapp.com</a><br><a href="${APP_URL}/terminos" style="color:${COLORS.muted}">Términos</a> · <a href="${APP_URL}/privacidad" style="color:${COLORS.muted}">Privacidad</a></td></tr>
</table></td></tr></table></body></html>`;
  const lines=[layout.title,'',layout.greeting,''];
  for (const item of layout.blocks) {
    if (item.kind==='p') lines.push(item.text,'');
    else if (item.kind==='box') lines.push(`${item.title}: ${item.text}`,'');
    else if (item.kind==='link') lines.push(`${item.label}: ${item.url}`,'');
    else if (item.kind==='rows') lines.push(...item.rows.map(([label,value])=>`${label}: ${value}`),'');
    else lines.push(...item.items.map(text=>`- ${text}`),'');
  }
  if (layout.cta) lines.push(`${layout.cta.label}: ${layout.cta.url}`,'');
  if (layout.note) lines.push(layout.note,'');
  lines.push('—','Rentia · hola@rentiaapp.com');
  return {html,text:lines.join('\n')};
}

const PLAN_URL=`${APP_URL}/panel?section=plan`;
// Lo que incluye el plan Gratis, tomado de los planes para que el mail no quede desactualizado.
const FREE=getPlan('free');
const freePlanRows=():Array<[string,string]>=>[['Órdenes por mes',`Hasta ${FREE.orders}`],['Historial visible',FREE.history],['Usuarios',String(FREE.users)]];

export function trialEndingEmail(input:{ownerName:string|null;storeName:string;daysLeft:number;trialEndsAt:string}):Email {
  const when=input.daysLeft<=1?'mañana':`en ${input.daysLeft} días`;
  return {subject:input.daysLeft<=1?'Tu prueba de Rentia termina mañana':`Tu prueba de Rentia termina en ${input.daysLeft} días`,...render({
    preheader:`El ${longDate(input.trialEndsAt)} termina la prueba de ${input.storeName}. Elegí un plan para seguir con todo.`,
    eyebrow:'Tu prueba gratis',title:`Tu prueba termina ${when}`,greeting:hello(input.ownerName),
    blocks:[
      {kind:'p',text:`La prueba gratis de ${input.storeName} termina el ${longDate(input.trialEndsAt)}. Para seguir viendo la ganancia real de tu tienda sin límites, elegí el plan que mejor te queda.`},
      {kind:'list',items:['Ganancia real de cada venta y producto','Publicidad, envíos y comisiones en un solo lugar','Alertas, cashflow y resumen semanal']},
      {kind:'box',tone:'info',title:'Si no elegís un plan',text:`Pasás al plan Gratis: hasta ${FREE.orders} órdenes por mes y los últimos ${FREE.historyMonths} meses de historial. No perdés ningún dato.`},
    ],
    cta:{label:'Elegir mi plan',url:PLAN_URL},
    note:'Pagás con Mercado Pago, en pesos, y te podés dar de baja cuando quieras desde la app.',
  })};
}

export function trialEndedEmail(input:{ownerName:string|null;storeName:string}):Email {
  return {subject:'Terminó tu prueba de Rentia',...render({
    preheader:`${input.storeName} pasó al plan Gratis. Tus datos siguen ahí.`,
    eyebrow:'Tu prueba gratis',title:'Terminó tu prueba gratis',greeting:hello(input.ownerName),
    blocks:[
      {kind:'p',text:`La prueba de ${input.storeName} terminó y tu cuenta pasó al plan Gratis. Tus datos están intactos.`},
      {kind:'rows',rows:freePlanRows()},
      {kind:'p',text:'Cuando quieras volver a tener todo, elegís un plan y se activa en el momento.'},
    ],
    cta:{label:'Ver los planes',url:PLAN_URL},
  })};
}

export function subscriptionActiveEmail(input:{ownerName:string|null;storeName:string;planName:string;amount:number|null;cycle:string;nextPaymentDate:string|null;provider?:'mercadopago'|'shopify'}):Email {
  const shopify=input.provider==='shopify';
  const payer=shopify?'Shopify':'Mercado Pago';
  const rows:Array<[string,string]>=[['Plan',input.planName],['Facturación',input.cycle==='annual'?'Anual':'Mensual']];
  if (input.amount) rows.push([shopify?'Monto':'Monto de hoy',shopify?`USD ${new Intl.NumberFormat('es-AR',{maximumFractionDigits:2}).format(input.amount)}`:pesos(input.amount)]);
  if (input.nextPaymentDate) rows.push(['Próximo cobro',longDate(input.nextPaymentDate)]);
  return {subject:`¡Listo! Tu plan ${input.planName} está activo`,...render({
    preheader:`${payer} confirmó el pago. ${input.storeName} ya tiene el plan ${input.planName}.`,
    eyebrow:'Suscripción',title:`Tu plan ${input.planName} está activo`,greeting:hello(input.ownerName),
    blocks:[
      {kind:'p',text:`${payer} confirmó el pago y ${input.storeName} ya tiene el plan ${input.planName}. ¡Gracias por confiar en Rentia!`},
      {kind:'rows',rows},
      {kind:'p',text:shopify?'El cobro se suma a tu factura de Shopify. Podés darte de baja cuando quieras desde Plan y facturación.':'El monto en pesos se ajusta al dólar oficial del día anterior a cada cobro. Podés ver tus pagos y darte de baja cuando quieras desde Plan y facturación.'},
    ],
    cta:{label:'Ir a mi panel',url:`${APP_URL}/panel`},
  })};
}

export function paymentFailedEmail(input:{ownerName:string|null;storeName:string;planName:string;graceUntil:string}):Email {
  return {subject:'No pudimos cobrar tu plan de Rentia',...render({
    preheader:`Revisá tu tarjeta en Mercado Pago antes del ${longDate(input.graceUntil)} para no perder el plan.`,
    eyebrow:'Cobro rechazado',title:'No pudimos cobrar tu plan',greeting:hello(input.ownerName),
    blocks:[
      {kind:'p',text:`Mercado Pago rechazó el último cobro del plan ${input.planName} de ${input.storeName}. Suele pasar por una tarjeta vencida o sin saldo.`},
      {kind:'box',tone:'warn',title:`Tenés tiempo hasta el ${longDate(input.graceUntil)}`,text:'Mientras tanto seguís con tu plan. Si el cobro sigue sin pasar, la cuenta pasa a Gratis, sin perder datos.'},
      {kind:'p',text:'Entrá a Mercado Pago, revisá el medio de pago de tu suscripción a Rentia y Mercado Pago lo vuelve a intentar solo.'},
    ],
    cta:{label:'Revisar en Mercado Pago',url:'https://www.mercadopago.com.ar/subscriptions'},
    note:'Si ya lo resolviste, ignorá este mail.',
  })};
}

// refund: devolución de la baja de un plan anual (los meses usados se cobran a precio mensual).
export function subscriptionCanceledEmail(input:{ownerName:string|null;storeName:string;planName:string;until:string|null;refund?:{amount:number;currency:string;provider:string}|null}):Email {
  const refund=input.refund&&input.refund.amount>0?input.refund:null;
  const refundAmount=refund?(refund.currency==='USD'?`USD ${new Intl.NumberFormat('es-AR',{maximumFractionDigits:2}).format(refund.amount)}`:pesos(refund.amount)):'';
  return {subject:'Confirmamos tu baja de Rentia',...render({
    preheader:input.until?`No se te va a cobrar más. Tenés el plan ${input.planName} hasta el ${longDate(input.until)}.`:'No se te va a cobrar más.',
    eyebrow:'Baja confirmada',title:'Tu baja está confirmada',greeting:hello(input.ownerName),
    blocks:[
      {kind:'p',text:`Diste de baja el plan ${input.planName} de ${input.storeName}. No se te va a cobrar más.`},
      {kind:'box',tone:'ok',title:input.until?`Seguís con ${input.planName} hasta el ${longDate(input.until)}`:'Tus datos quedan guardados',text:'Después pasás al plan Gratis y tu información sigue disponible. Si cambiás de idea, volvés a elegir un plan cuando quieras.'},
      ...(refund?[{kind:'box' as const,tone:'info' as const,title:`Te devolvemos ${refundAmount}`,text:refund.provider==='shopify'?'Es lo que no usaste del plan anual: los meses usados se cobran a precio mensual. La devolución la hacemos nosotros por Shopify dentro de los 10 días hábiles y te avisamos por mail.':'Es lo que no usaste del plan anual: los meses usados se cobran a precio mensual. Va a la misma tarjeta con la que pagaste: la hacemos dentro de los 10 días hábiles y después Mercado Pago tarda unos días en acreditarla.'}]:[]),
      {kind:'p',text:'Si pasaron 10 días o menos desde tu primera contratación, podés pedir que te devolvamos el total.'},
      {kind:'link',label:'Pedir la devolución',url:`${APP_URL}/arrepentimiento`},
    ],
    cta:{label:'Ver mi cuenta',url:PLAN_URL},
    note:'Si no fuiste vos, respondé este mail y lo revisamos enseguida.',
  })};
}

export function planExpiredEmail(input:{ownerName:string|null;storeName:string}):Email {
  return {subject:'Tu cuenta de Rentia pasó al plan Gratis',...render({
    preheader:`${input.storeName} ahora tiene el plan Gratis. Tus datos siguen ahí.`,
    eyebrow:'Tu plan',title:'Pasaste al plan Gratis',greeting:hello(input.ownerName),
    blocks:[
      {kind:'p',text:`El plan pago de ${input.storeName} terminó y la cuenta pasó al plan Gratis. No se borró ningún dato.`},
      {kind:'rows',rows:freePlanRows()},
    ],
    cta:{label:'Volver a un plan',url:PLAN_URL},
  })};
}

// Lo manda Tiendanube o Shopify. Solo de Tiendanube se guarda el contacto de los carritos abandonados.
export function customerDataRequestEmail(input:{ownerName:string|null;storeName:string;requestId:string|null;orders:number;carts:number;cartContacts:number;provider?:'tiendanube'|'shopify'}):Email {
  const platform=input.provider==='shopify'?'Shopify':'Tiendanube';
  const rows:Array<[string,string]>=[['Órdenes de ese comprador en Rentia',String(input.orders)],['Carritos abandonados pedidos',String(input.carts)]];
  if(platform==='Tiendanube')rows.push(['Carritos con su contacto guardado',String(input.cartContacts)]);
  return {subject:`Un comprador pidió sus datos (${platform})`,...render({
    preheader:'Te contamos qué datos de ese comprador tiene Rentia.',
    eyebrow:'Privacidad',title:'Un comprador pidió sus datos',greeting:hello(input.ownerName),
    blocks:[
      {kind:'p',text:`${platform} nos avisó que un comprador de ${input.storeName} pidió conocer sus datos personales${input.requestId?` (pedido ${input.requestId})`:''}. Como responsable de la tienda, sos quien le responde.`},
      {kind:'rows',rows},
      {kind:'p',text:platform==='Tiendanube'?'Todo lo que Rentia guarda sale de tu Tiendanube. Además del detalle de esas órdenes, Rentia solo agrega un código seudónimo de cliente, la ciudad de envío y, en los carritos, el contacto que dejó el comprador (se borra a los 90 días).':'Todo lo que Rentia guarda sale de tu Shopify. Además del detalle de esas órdenes, Rentia solo agrega un código seudónimo de cliente y la ciudad de envío.'},
    ],
    cta:{label:'Ver Clientes en Rentia',url:`${APP_URL}/panel?section=clientes`},
    note:'Si necesitás que te mandemos el detalle completo, respondé este mail.',
  })};
}

// La dirección todavía no está verificada: el saludo es fijo y no repite nada de lo que se escribió en el formulario.
export function withdrawalReceivedEmail(input:{code:string}):Email {
  return {subject:`Recibimos tu pedido de arrepentimiento (${input.code})`,...render({
    preheader:`Tu código de trámite es ${input.code}.`,
    eyebrow:'Botón de arrepentimiento',title:'Recibimos tu pedido',greeting:'¡Hola!',
    blocks:[
      {kind:'box',tone:'ok',title:`Código de trámite: ${input.code}`,text:'Guardalo: con este código podés consultar el estado de tu pedido.'},
      {kind:'p',text:'Si contrataste un plan de Rentia hace 10 días corridos o menos, cancelamos la suscripción y te devolvemos el total cobrado, por el mismo medio de pago. Te avisamos por este medio cuando esté hecho.'},
      {kind:'p',text:'Si tenés alguna duda, respondé este mail indicando tu código de trámite.'},
    ],
  })};
}

export function withdrawalInternalEmail(input:{code:string;name:string;email:string;store:string|null;reason:string|null;accountFound:boolean}):Email {
  return {subject:`[Arrepentimiento] ${input.code} · ${input.email}`,...render({
    preheader:'Pedido nuevo del botón de arrepentimiento: hay que resolverlo.',
    eyebrow:'Interno',title:'Nuevo pedido de arrepentimiento',greeting:'Entró un pedido por el botón de arrepentimiento.',
    blocks:[
      {kind:'rows',rows:[['Código',input.code],['Nombre',input.name],['Email',input.email],['Tienda',input.store||'—'],['Cuenta en Rentia',input.accountFound?'Sí, asociada':'No encontrada'],['Motivo',input.reason||'—']]},
      {kind:'box',tone:'warn',title:'Qué hacer',text:input.accountFound
        ?'Escribile al email de su cuenta para confirmar que lo pidió. Después abrí la administración y, en Devoluciones, tocá Resolver: da de baja el plan y devuelve por Mercado Pago lo que corresponda. No lo devuelvas a mano en Mercado Pago. Si paga por Shopify, la devolución sí se hace a mano, en Shopify Partners.'
        :'No hay una cuenta de Rentia con ese email. Escribile para saber con qué email entra a Rentia antes de resolverlo.'},
    ],
    cta:{label:'Abrir administración',url:`${APP_URL}/admin#devoluciones`},
  })};
}

const refundMoney=(amount:number,currency:string)=>currency==='USD'?`USD ${new Intl.NumberFormat('es-AR',{maximumFractionDigits:2}).format(amount)}`:pesos(amount);
const MP_REFUND_TEXT='Va por Mercado Pago, al mismo medio con el que pagaste. Si pagaste con tarjeta, puede tardar unos días en aparecer.';

// Arrepentimiento resuelto: es el aviso que promete el mail del pedido.
export function withdrawalResolvedEmail(input:{ownerName:string|null;storeName:string;code:string;refund:{amount:number;currency:string;done:boolean}|null}):Email {
  const amount=input.refund?refundMoney(input.refund.amount,input.refund.currency):'';
  const box:Block=!input.refund?{kind:'box',tone:'info',title:'No encontramos un cobro para devolver',text:'No hay cobros de una contratación de los últimos 10 días. Si creés que falta algo, respondé este mail con tu código.'}
    :input.refund.done?{kind:'box',tone:'ok',title:`Te devolvimos ${amount}`,text:MP_REFUND_TEXT}
    :{kind:'box',tone:'info',title:`Falta devolverte ${amount}`,text:'La estamos haciendo a mano. Te avisamos por mail cuando esté lista.'};
  return {subject:`Resolvimos tu pedido de arrepentimiento (${input.code})`,...render({
    preheader:!input.refund?'Tu plan quedó cancelado.':input.refund.done?`Te devolvimos ${amount}.`:`Tu plan quedó cancelado. Falta devolverte ${amount}.`,
    eyebrow:'Botón de arrepentimiento',title:'Tu pedido está resuelto',greeting:hello(input.ownerName),
    blocks:[
      box,
      {kind:'p',text:`El plan de ${input.storeName} quedó cancelado y la cuenta pasó al plan Gratis. No se te va a cobrar más y tus datos siguen guardados.`},
      {kind:'rows',rows:[['Código de trámite',input.code]]},
    ],
    cta:{label:'Ver mi cuenta',url:PLAN_URL},
    note:'Si no fuiste vos, respondé este mail y lo revisamos enseguida.',
  })};
}

// Devolución hecha después: la de un plan anual, o una de arrepentimiento que quedó para hacer a mano.
export function refundDoneEmail(input:{ownerName:string|null;storeName:string;amount:number;currency:string;provider:string;manual:boolean}):Email {
  const amount=refundMoney(input.amount,input.currency);
  return {subject:`Te devolvimos ${amount}`,...render({
    preheader:`La devolución de ${input.storeName} está hecha.`,
    eyebrow:'Devolución hecha',title:`Te devolvimos ${amount}`,greeting:hello(input.ownerName),
    blocks:[
      {kind:'p',text:`La devolución de ${input.storeName} está hecha.`},
      {kind:'box',tone:'ok',title:'Cómo la recibís',text:input.provider==='shopify'?'La hicimos por Shopify. Si no la ves en unos días, respondé este mail.':input.manual?'La hicimos a mano, por fuera de Mercado Pago. Si no la ves en unos días, respondé este mail.':MP_REFUND_TEXT},
    ],
    cta:{label:'Ver mi cuenta',url:PLAN_URL},
  })};
}

// Aviso interno: una devolución espera la aprobación de un dueño en /admin.
export function refundInternalEmail(input:{id:number;email:string;store:string|null;provider:string;reason:string;paid:number;refund:number;currency:string;monthsUsed:number|null}):Email {
  const money=(value:number)=>input.currency==='USD'?`USD ${new Intl.NumberFormat('es-AR',{maximumFractionDigits:2}).format(value)}`:pesos(value);
  const manual=input.provider==='shopify';
  return {subject:`[Devolución] ${money(input.refund)} · ${input.email}`,...render({
    preheader:'Hay una devolución para revisar en el panel de administración.',
    eyebrow:'Interno',title:'Devolución para aprobar',greeting:input.reason==='withdrawal'?'Se resolvió un pedido del botón de arrepentimiento.':'Una tienda dio de baja su plan anual.',
    blocks:[
      {kind:'rows',rows:[['Devolución',`#${input.id}`],['Email',input.email],['Tienda',input.store||'—'],['Cobrado',money(input.paid)],['A devolver',money(input.refund)],...(input.monthsUsed?[['Meses usados',String(input.monthsUsed)] as [string,string]]:[])]},
      {kind:'box',tone:'warn',title:'Qué hacer',text:manual?'Se paga por Shopify: hacé la devolución en Shopify Partners y marcala como devuelta a mano en /admin, dentro de los 10 días hábiles.':'Entrá a /admin, en Devoluciones, y aprobala dentro de los 10 días hábiles. Si Mercado Pago ya no la permite, devolvé a mano y marcala.'},
    ],
    cta:{label:'Abrir administración',url:`${APP_URL}/admin`},
  })};
}

export function priceIncreaseEmail(input:{ownerName:string|null;storeName:string;planName:string;previous:number;next:number;rate:number}):Email {
  const percent=Math.round((input.next/input.previous-1)*100);
  return {subject:`Tu plan de Rentia sube a ${pesos(input.next)} por el dólar oficial`,...render({
    preheader:`El monto en pesos de tu plan ${input.planName} se ajustó ${percent} % por la cotización del dólar.`,
    eyebrow:'Tu suscripción',title:'Se ajustó el monto en pesos de tu plan',greeting:hello(input.ownerName),
    blocks:[
      {kind:'p',text:`El precio del plan ${input.planName} de ${input.storeName} está en dólares y se cobra en pesos al dólar oficial del día anterior a cada cobro. Como el dólar subió, el monto del próximo débito cambia.`},
      {kind:'rows',rows:[['Antes',pesos(input.previous)],['Ahora',pesos(input.next)],['Diferencia',`+${percent} %`],['Dólar oficial (venta)',pesos(input.rate)]]},
      {kind:'box',tone:'info',title:'El precio en dólares no cambió',text:'Lo que varía es la cotización. El monto en pesos se actualiza solo y te avisamos cuando sube más de un 10 %.'},
    ],
    cta:{label:'Ver mi suscripción',url:PLAN_URL},
    note:'Podés darte de baja cuando quieras desde Plan y facturación, sin penalidades.',
  })};
}

export function welcomeEmail(input:{ownerName:string|null;storeName:string;trialDays:number}):Email {
  return {subject:'Bienvenido a Rentia',...render({
    preheader:`Tu prueba de ${input.trialDays} días ya empezó. Así sacás el máximo en 3 pasos.`,
    eyebrow:'Bienvenida',title:`¡Bienvenido a Rentia, ${firstName(input.ownerName)||'te esperábamos'}!`,greeting:`Ya creaste ${input.storeName} en Rentia. Tenés ${input.trialDays} días de prueba con todo incluido, sin tarjeta.`,
    blocks:[
      {kind:'p',text:'En tres pasos vas a ver la ganancia real de tu tienda:'},
      {kind:'list',items:['Conectá Tiendanube o Mercado Libre: importamos hasta 12 meses de ventas','Cargá el costo de tus productos (o importalo desde Excel)','Sumá tu publicidad de Meta para ver qué campañas te dejan plata']},
      {kind:'p',text:'Si te trabás en algo, respondé este mail y te ayudamos.'},
    ],
    cta:{label:'Ir a mi panel',url:`${APP_URL}/panel`},
  })};
}

export type WeekMetrics={revenue:number;profit:number;margin:number;orders:number;aov:number;adSpend:number};

// taxes: impuestos en 0 % sin confirmar (lib/tax-setup weeklyTaxNote): cuánto quedaría con un % de ejemplo.
export function weeklySummaryEmail(input:{ownerName:string|null;storeName:string;from:string;to:string;current:WeekMetrics;previous:WeekMetrics;taxes?:{rate:number;profitWith:number}|null}):Email {
  const {current:c,previous:p}=input;
  // Formato argentino: "6,4 %", "1.234 órdenes", "-$ 48.332". Misma regla que el panel (lib/period-compare):
  // con menos de 5 ventas en la semana anterior no se compara, y si alguna semana dio pérdida la ganancia va en pesos.
  const pct1=(value:number)=>Number(value||0).toLocaleString('es-AR',{minimumFractionDigits:1,maximumFractionDigits:1});
  const count=(value:number)=>Math.round(Number(value||0)).toLocaleString('es-AR');
  const money=(value:number)=>`${Math.round(value)<0?'-':''}${pesos(Math.abs(value))}`;
  const base=p.orders>=5&&p.revenue>0,noSales=!c.orders;
  const delta=(now:number,before:number)=>{
    if (!before) return now?'nuevo':'—';
    const change=Math.round((now/before-1)*100);
    if (Math.abs(change)>500) return `${now>before?'▲ +':'▼ −'}${money(Math.abs(now-before))}`;
    return `${change>0?'▲ +':change<0?'▼ −':''}${Math.abs(change)} %`;
  };
  const profitDelta=()=>{
    if (c.profit>=0&&p.profit>=0) return delta(c.profit,p.profit);
    const diff=Math.round(c.profit-p.profit);
    return diff===0?'igual que la semana anterior':`${diff>0?'▲ +':'▼ −'}${money(Math.abs(diff))}`;
  };
  const row=(value:string,change:string)=>base&&change?`${value}  ·  ${change}`:value;
  const fmtDay=(iso:string)=>new Intl.DateTimeFormat('es-AR',{day:'numeric',month:'short',timeZone:'UTC'}).format(new Date(`${iso}T12:00:00Z`));
  const headline=c.profit>p.profit&&c.profit>0?'Ganaste más que la semana anterior':c.revenue>p.revenue?'Vendiste más que la semana anterior':c.orders?'Así le fue a tu tienda esta semana':'Esta semana no hubo ventas';
  return {subject:Math.round(c.profit)<0?`Tu semana en Rentia: perdiste ${pesos(Math.abs(c.profit))}`:`Tu semana en Rentia: ${pesos(c.profit)} de ganancia`,...render({
    preheader:noSales?`Del ${fmtDay(input.from)} al ${fmtDay(input.to)}: no hubo ventas.`:`Del ${fmtDay(input.from)} al ${fmtDay(input.to)}: ${pesos(c.revenue)} facturados, ${count(c.orders)} ${c.orders===1?'orden':'órdenes'}, margen ${pct1(c.margin)} %.`,
    eyebrow:`Resumen semanal · ${fmtDay(input.from)} al ${fmtDay(input.to)}`,title:headline,greeting:hello(input.ownerName),
    blocks:[
      {kind:'p',text:base?`Estos son los números de ${input.storeName} de la semana pasada, comparados con la anterior.`:`Estos son los números de ${input.storeName} de la semana pasada. No los comparamos con la anterior porque ${p.orders?`tuvo solo ${count(p.orders)} ${p.orders===1?'venta':'ventas'}`:'no tuvo ventas'}: con tan pocas, cualquier porcentaje engaña.`},
      {kind:'rows',rows:[
        ['Ganancia real',row(money(c.profit),profitDelta())],
        ['Facturación',row(pesos(c.revenue),noSales?'':delta(c.revenue,p.revenue))],
        ['Margen',noSales?'—':row(`${pct1(c.margin)} %`,`antes ${pct1(p.margin)} %`)],
        ['Órdenes',row(count(c.orders),noSales?'':delta(c.orders,p.orders))],
        ['Ticket promedio',noSales?'—':row(pesos(c.aov),delta(c.aov,p.aov))],
        ['Inversión publicitaria',row(pesos(c.adSpend),delta(c.adSpend,p.adSpend))],
      ]},
      ...(base&&!noSales&&c.margin<p.margin-3?[{kind:'box' as const,tone:'warn' as const,title:'Tu margen bajó',text:'Revisá en Rentia qué productos o campañas lo explican: costos que subieron, más descuentos o publicidad que no rindió.'}]:[]),
      ...(input.taxes?[{kind:'box' as const,tone:'warn' as const,title:'Tus impuestos están en 0 %',text:`Con ${input.taxes.rate.toLocaleString('es-AR')} % de Ingresos Brutos, tu ganancia de la semana sería ${money(input.taxes.profitWith)} en vez de ${money(c.profit)}. Cargá tus impuestos o confirmá que no pagás impuestos por venta en Rentia.`}]:[]),
    ],
    cta:{label:'Ver el detalle en Rentia',url:`${APP_URL}/panel?section=semanal`},
    note:'Recibís este resumen porque lo activaste en Alertas. Lo podés desactivar cuando quieras desde ahí.',
  })};
}

// Despachos de Mercado Libre: a la mañana, los que vencen ese día (y los atrasados); durante el
// día, un aviso cuando alguno se atrasa. El plazo es el que informa Mercado Libre para cada venta.
export type DispatchEmailItem={number:string;title:string|null;shipBy:string|null};
const DISPATCH_URL=`${APP_URL}/panel?section=despachos`;
const dispatchLabel=(item:DispatchEmailItem)=>`Venta #${item.number}${item.title?` · ${item.title}`:''}`;
const shortList=<T,>(items:T[],max=8)=>({shown:items.slice(0,max),rest:Math.max(0,items.length-max)});

export function meliDispatchEmail(input:{ownerName:string|null;storeName:string;today:DispatchEmailItem[];overdue:DispatchEmailItem[];time:(iso:string)=>string}):Email {
  const {today,overdue}=input;
  const blocks:Block[]=[];
  let subject:string,title:string,preheader:string;
  if (today.length) {
    subject=today.length===1?'Hoy vence 1 despacho de Mercado Libre':`Hoy vencen ${today.length} despachos de Mercado Libre`;
    title=today.length===1?'Hoy tenés 1 venta para despachar':`Hoy tenés ${today.length} ventas para despachar`;
    preheader=`Despachalas antes de la hora que pide Mercado Libre para cuidar tu reputación.`;
    blocks.push({kind:'p',text:`Estas ventas de ${input.storeName} en Mercado Libre se tienen que despachar hoy. Si salen después de la hora indicada, cuentan como demora en tu reputación.`});
    const {shown,rest}=shortList(today);
    blocks.push({kind:'rows',rows:shown.map(item=>[dispatchLabel(item),item.shipBy?`antes de las ${input.time(item.shipBy)}`:'Sin hora informada'] as [string,string])});
    if (rest) blocks.push({kind:'p',text:rest===1?'Y 1 venta más en el panel.':`Y ${rest} ventas más en el panel.`});
  } else {
    subject=overdue.length===1?'Tenés 1 venta de Mercado Libre atrasada para despachar':`Tenés ${overdue.length} ventas de Mercado Libre atrasadas para despachar`;
    title=overdue.length===1?'Se pasó el plazo de 1 despacho':`Se pasó el plazo de ${overdue.length} despachos`;
    preheader='Despachalas cuanto antes: cada venta con demora cuenta para tu reputación.';
    blocks.push({kind:'p',text:`Ya pasó la hora que dio Mercado Libre para despachar ${overdue.length===1?'esta venta':'estas ventas'} de ${input.storeName}.`});
  }
  if (overdue.length) {
    const {shown,rest}=shortList(overdue);
    blocks.push({kind:'box',tone:'warn',title:overdue.length===1?'1 despacho atrasado':`${overdue.length} despachos atrasados`,text:'Despachalos cuanto antes: cada venta con demora cuenta para tu reputación en Mercado Libre.'});
    blocks.push({kind:'rows',rows:shown.map(item=>[dispatchLabel(item),item.shipBy?`era hasta las ${input.time(item.shipBy)}`:'Atrasada'] as [string,string])});
    if (rest) blocks.push({kind:'p',text:rest===1?'Y 1 venta más en el panel.':`Y ${rest} ventas más en el panel.`});
  }
  return {subject,...render({
    preheader,eyebrow:'Despachos de Mercado Libre',title,greeting:hello(input.ownerName),blocks,
    cta:{label:'Ver mis despachos',url:DISPATCH_URL},
    note:'El plazo de cada venta es el que informa Mercado Libre. Si ya la despachaste, no tenés que hacer nada.',
  })};
}
