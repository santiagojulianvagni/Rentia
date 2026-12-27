'use client';

import { useEffect, useRef, useState } from 'react';
import { useReverification } from '@clerk/nextjs';
import { isReverificationCancelledError } from '@clerk/nextjs/errors';
import { CalendarDays, ShieldCheck, X } from 'lucide-react';
import { subscriptionSummary } from '../../lib/terms';
import { formatArs, rateDate, type OfficialRate } from '../plan-configurator';

type Plan={id:string;name:string;monthlyPrice:number|null};
const usd=(value:number)=>new Intl.NumberFormat('es-AR',{maximumFractionDigits:2}).format(value);
const longDate=(value:string|null|undefined)=>value?new Intl.DateTimeFormat('es-AR',{dateStyle:'long'}).format(new Date(value)):null;

// Paso previo a elegir un plan: resumen de cómo se cobra y aceptación de los términos.
// Con el cobro habilitado (checkout), confirmar lleva a Mercado Pago a cargar la tarjeta, o a
// Shopify a aprobar el cobro si la tienda paga por Shopify.
// Lo que calcula el servidor para un cambio con Mercado Pago: subida (se cobra hoy, con crédito) o bajada (desde el vencimiento).
type ChangeQuote={kind:'upgrade'|'downgrade';price:number;credit:number;firstCharge:number;startsAt:string|null};
const pesos=(value:number)=>`$ ${formatArs(value)}`;
const dayMonth=(value:string)=>new Intl.DateTimeFormat('es-AR',{day:'2-digit',month:'2-digit'}).format(new Date(value));

// Qué pasa con el plan actual al elegir otro. Una sola frase para que se traduzca entera.
function changeText(from:string,to:string,annual:boolean,shopify:boolean,quote:ChangeQuote|null) {
  if(shopify)return `Reemplaza tu plan ${from}. Cuando lo apruebes en Shopify, el plan nuevo se activa enseguida y Shopify ajusta en tu factura lo que ya pagaste del anterior. Hasta entonces seguís con ${from}.`;
  if(!quote)return '';
  const every=annual?'por año':'por mes';
  if(quote.kind==='upgrade')return quote.credit>0
    ?`Pasás a ${to} ahora. Hoy se cobra ${pesos(quote.firstCharge)} (el plan nuevo menos lo que te queda del actual) y después ${pesos(quote.price)} ${every}. Damos de baja el débito anterior para que no se cobren los dos.`
    :`Pasás a ${to} ahora. Hoy se cobra ${pesos(quote.firstCharge)} y después ${pesos(quote.price)} ${every}. Damos de baja el débito anterior para que no se cobren los dos.`;
  if(quote.startsAt)return `Seguís con ${from} hasta el ${dayMonth(quote.startsAt)} y desde ahí pasás a ${to} por ${pesos(quote.price)} ${every}. Damos de baja el débito de ${from} para que no se renueve.`;
  return `Pasás a ${to} apenas lo autorices en Mercado Pago, por ${pesos(quote.price)} ${every}. Damos de baja el débito anterior para que no se cobren los dos.`;
}

export function ConfirmPlanDialog({plan,annual,saving,officialRate=null,checkout=null,error='',onConfirm,onClose}:{plan:Plan;annual:boolean;saving:boolean;error?:string;officialRate?:OfficialRate|null;checkout?:{trialDays?:number;payerEmail:string;testMode:boolean;provider?:'mercadopago'|'shopify';changeFrom?:string|null;nextPaymentDate?:string|null}|null;onConfirm:(payerEmail?:string)=>void;onClose:()=>void}) {
  const [accepted,setAccepted]=useState(false);
  const [payerEmail,setPayerEmail]=useState(checkout?.payerEmail||'');
  const price=plan.monthlyPrice===null?null:annual?plan.monthlyPrice*10:plan.monthlyPrice;
  const shopify=checkout?.provider==='shopify';
  // Cambio con Mercado Pago: antes de confirmar se muestra cuánto se cobra hoy o desde cuándo rige.
  const needsQuote=Boolean(checkout?.changeFrom)&&!shopify;
  const [quote,setQuote]=useState<ChangeQuote|null>(null);
  const [quoteError,setQuoteError]=useState(false);
  useEffect(()=>{
    if(!needsQuote)return;
    let cancelled=false;
    fetch('/api/subscription',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action:'quote',planId:plan.id,billingCycle:annual?'annual':'monthly'})})
      .then(response=>response.ok?response.json() as Promise<{change?:ChangeQuote|null}>:Promise.reject(new Error(String(response.status))))
      .then(result=>{if(!cancelled){setQuote(result.change??null);setQuoteError(!result.change);}})
      .catch(()=>{if(!cancelled)setQuoteError(true);});
    return ()=>{cancelled=true;};
  },[needsQuote,plan.id,annual]);
  const quoteMissing=needsQuote&&!quote;
  // El botón no se apaga sin explicación: si falta algo, al tocarlo se dice qué.
  const [tried,setTried]=useState(false);
  const emailOk=/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(payerEmail.trim());
  const blocked=!accepted?'Para seguir, tildá que aceptás los Términos y condiciones.':checkout&&!shopify&&!emailOk?'Escribí el email de tu cuenta de Mercado Pago.':'';
  const problem=tried?blocked:'';
  // La ventana es larga: se baja hasta lo que hay que completar o corregir.
  const termsRef=useRef<HTMLLabelElement>(null),emailRef=useRef<HTMLLabelElement>(null);
  const show=(target:React.RefObject<HTMLLabelElement|null>)=>target.current?.scrollIntoView({block:'center',behavior:'smooth'});
  useEffect(()=>{if(error)emailRef.current?.scrollIntoView({block:'center',behavior:'smooth'});},[error]);
  return <><button type="button" className="p-scrim p-open" onClick={onClose} aria-label="Cerrar"/>
    <div className="p-modal p-open" role="dialog" aria-modal="true" aria-labelledby="confirm-plan-title">
      <div className="p-drawerHead"><div><span className="p-eyebrowS">CONFIRMAR PLAN</span><h3 id="confirm-plan-title">{plan.name} · {annual?'anual':'mensual'}</h3><span className="p-sub">{price===null?'Precio a medida':`USD ${usd(price)} ${annual?'por año':'por mes'}${shopify?', cobrado por Shopify en dólares':', cobrado en pesos al dólar oficial del día'}`}</span></div><button type="button" className="p-iconBtn" onClick={onClose} aria-label="Cerrar"><X className="p-i" aria-hidden="true"/></button></div>
      <div className="p-drawerBody">
        {checkout&&!shopify&&(checkout.trialDays||0)>0&&<p className="p-note p-warn" style={{margin:'0 0 14px'}}>{checkout.trialDays===1?'Todavía te queda 1 día de prueba gratis.':`Todavía te quedan ${checkout.trialDays} días de prueba gratis.`} Si pagás ahora, el primer cobro se hace en el momento y la prueba termina. Si preferís usarla completa, volvé cuando termine.</p>}
        {price!==null&&officialRate&&!shopify&&<div className="p-arsCalc"><span>Referencia de hoy</span><b className="p-mono">USD {usd(price)} × ${formatArs(officialRate.sell)} = ARS {formatArs(price*officialRate.sell)}</b><small>Dólar oficial, venta{rateDate(officialRate.updatedAt)?`, del ${rateDate(officialRate.updatedAt)}`:''}. Cada cobro usa la cotización del día anterior, así que el monto en pesos puede variar.</small></div>}
        <b style={{display:'block',marginBottom:8}}>Antes de confirmar</b>
        <ul className="p-incl">{subscriptionSummary(checkout?.provider).map(item=><li key={item}><ShieldCheck aria-hidden="true"/>{item}</li>)}</ul>
        <label className="p-check" ref={termsRef}><input type="checkbox" checked={accepted} onChange={event=>setAccepted(event.target.checked)}/> <span>Leí y acepto los <a href="/terminos" target="_blank" rel="noopener noreferrer" style={{color:'var(--cyan)'}}>Términos y condiciones</a> y la <a href="/privacidad" target="_blank" rel="noopener noreferrer" style={{color:'var(--cyan)'}}>Política de privacidad</a>.</span></label>
        {checkout?.changeFrom&&<p className="p-note" style={{margin:'14px 0 0'}}><b>Cambio de plan.</b> {quoteMissing?(quoteError?'No pudimos calcular el monto del cambio. Probá de nuevo en unos minutos.':'Calculando el monto del cambio…'):changeText(checkout.changeFrom,plan.name,annual,shopify,quote)}</p>}
        {checkout&&shopify?<>
          <p className="p-note" style={{margin:'14px 0 0'}}>Te llevamos a Shopify para aprobar el cobro. Se suma a tu factura de Shopify, en dólares, y se renueva solo {annual?'cada año':'cada mes'}. Si todavía te quedan días de prueba, el primer cobro llega cuando terminan. Podés darte de baja cuando quieras desde acá.</p>
          {checkout.testMode&&<p className="p-note p-warn" style={{margin:'10px 0 0'}}><b>Modo prueba:</b> es una tienda de prueba de Shopify. No se cobra plata real.</p>}
        </>:checkout?<>
          <label className="p-field" ref={emailRef} style={{marginTop:14}}><span className="p-fieldLabel">Email de tu cuenta de Mercado Pago</span><span className="p-input"><input type="email" value={payerEmail} onChange={event=>setPayerEmail(event.target.value)} autoComplete="email" style={{flex:1,border:0,outline:0,background:'none',color:'var(--text)',font:'inherit'}}/></span><small className="p-sub">Con ese email vas a entrar a Mercado Pago para cargar la tarjeta.</small></label>
          <p className="p-note" style={{margin:'12px 0 0'}}>Te llevamos a Mercado Pago para cargar la tarjeta. El plan se activa cuando Mercado Pago confirma el pago, y después se renueva solo {annual?'cada año':'cada mes'}. Podés darte de baja cuando quieras desde acá.</p>
          {checkout.testMode&&<p className="p-note p-warn" style={{margin:'10px 0 0'}}><b>Modo prueba:</b> usá la cuenta compradora de prueba y una tarjeta de prueba. No se cobra plata real.</p>}
        </>:plan.monthlyPrice===null?<p className="p-note" style={{margin:'12px 0 0'}}>Enterprise tiene un precio a medida. Hoy guardamos tu elección y no se te cobra nada: escribinos a hola@rentiaapp.com y armamos la propuesta.</p>:<p className="p-note" style={{margin:'12px 0 0'}}>Todavía no hay cobros activos en Rentia: hoy se guarda tu elección y no se te cobra nada. Antes del primer cobro te vamos a pedir confirmarlo.</p>}
      </div>
      {(problem||error)&&<p className="p-warnLine" role="alert" style={{margin:0,padding:'12px 20px 0'}}>{problem||error}</p>}
      <div className="p-drawerFoot"><button type="button" className="p-btn p-ghost" onClick={onClose}>Cancelar</button><button type="button" className="p-btn p-primary" disabled={saving||quoteMissing} onClick={()=>{setTried(true);if(blocked)show(accepted?emailRef:termsRef);else onConfirm(checkout&&!shopify?payerEmail.trim():undefined);}}>{saving?(checkout?`Abriendo ${shopify?'Shopify':'Mercado Pago'}…`:'Guardando…'):checkout?`Ir a ${shopify?'Shopify':'Mercado Pago'}`:`Elegir ${plan.name}`}</button></div>
    </div></>;
}

type CancelResult={error?:string;message?:string;subscription?:unknown};

// Baja en tres pasos: qué pasa, confirmación escrita y verificación de identidad (Clerk).
export function CancelSubscriptionDialog({planName,paid,periodEnd,canWithdraw=false,onDone,onClose}:{planName:string;paid:boolean;periodEnd:string|null;canWithdraw?:boolean;onDone:(result:CancelResult)=>void;onClose:()=>void}) {
  const [step,setStep]=useState<1|2>(1);
  const [typed,setTyped]=useState('');
  const [working,setWorking]=useState(false);
  const [error,setError]=useState('');
  const cancel=useReverification(()=>fetch('/api/subscription',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action:'cancel',confirmation:'DAR DE BAJA'})}).then(response=>response.json() as Promise<CancelResult>));
  async function confirm() {
    setWorking(true);setError('');
    try {
      const result=await cancel();
      if(result?.error){setError(result.error==='provider_cancel_failed'?'No pudimos confirmar la baja con el medio de pago. No se canceló nada: probá de nuevo en unos minutos.':'No pudimos completar la baja. Probá de nuevo.');return;}
      onDone(result);
    } catch(problem) {
      setError(isReverificationCancelledError(problem)?'La baja no se completó porque no se confirmó tu identidad.':'No pudimos completar la baja. Revisá tu conexión y probá de nuevo.');
    } finally {setWorking(false);}
  }
  // Plan anual: se cobran los meses usados a precio mensual y el resto se devuelve.
  const [refund,setRefund]=useState<{refund:number;currency:string;provider:string;accessUntil:string}|null>(null);
  useEffect(()=>{
    if(!paid)return;
    let cancelled=false;
    fetch('/api/subscription',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action:'quote'})})
      .then(response=>response.ok?response.json() as Promise<{cancel?:{refund:number;currency:string;provider:string;accessUntil:string}|null}>:null)
      .then(result=>{if(!cancelled&&result?.cancel)setRefund(result.cancel);}).catch(()=>undefined);
    return ()=>{cancelled=true;};
  },[paid]);
  const until=longDate(refund?.accessUntil??periodEnd);
  const refundAmount=refund?(refund.currency==='USD'?`USD ${usd(refund.refund)}`:pesos(refund.refund)):'';
  return <><button type="button" className="p-scrim p-open" onClick={working?undefined:onClose} aria-label="Cerrar"/>
    <div className="p-modal p-open" role="dialog" aria-modal="true" aria-labelledby="cancel-title">
      <div className="p-drawerHead"><div><span className="p-eyebrowS" style={{color:'var(--coral)'}}>PASO {step} DE 2 · DAR DE BAJA</span><h3 id="cancel-title">{paid?`¿Dar de baja ${planName}?`:'¿Quitar el plan que elegiste?'}</h3></div><button type="button" className="p-iconBtn" onClick={onClose} disabled={working} aria-label="Cerrar"><X className="p-i" aria-hidden="true"/></button></div>
      <div className="p-drawerBody">
        {step===1?<>
          <ul className="p-incl">{(paid&&refund?[
            'No se te va a cobrar más. La baja corta las renovaciones automáticas.',
            `Seguís usando ${planName} hasta el ${until}, el final del mes en curso de tu plan anual.`,
            refund.provider==='shopify'
              ?`Los meses usados se cobran a precio mensual y te devolvemos ${refundAmount}. Lo procesamos nosotros por Shopify dentro de los 10 días hábiles.`
              :`Los meses usados se cobran a precio mensual y te devolvemos ${refundAmount} a la misma tarjeta, dentro de los 10 días hábiles. Después Mercado Pago tarda unos días en acreditarlo.`,
            'Después pasás al plan Gratis. Tus datos, costos e historial se conservan.',
          ]:paid?[
            'No se te va a cobrar más. La baja corta las renovaciones automáticas.',
            until?`Seguís usando ${planName} hasta el ${until}, que es el final del período ya pagado.`:`Seguís usando ${planName} hasta el final del período ya pagado.`,
            'Después pasás al plan Gratis. Tus datos, costos e historial se conservan.',
            'Podés volver a suscribirte cuando quieras desde esta misma sección.',
          ]:[
            'Se quita el plan que habías elegido. No hubo ni habrá ningún cobro.',
            'Tus datos, costos e historial se conservan.',
            'Podés elegir un plan de nuevo cuando quieras.',
          ]).map(item=><li key={item}><CalendarDays aria-hidden="true"/>{item}</li>)}</ul>
          {paid&&canWithdraw&&<div className="p-note" style={{margin:0}}>Si pasaron 10 días o menos desde tu primera contratación, podés pedir que te devolvamos el total. <a href="/arrepentimiento" target="_blank" rel="noopener noreferrer" style={{color:'var(--cyan)'}}>Pedir la devolución</a></div>}
        </>:<>
          <label className="p-field"><span className="p-fieldLabel">Para confirmar, escribí DAR DE BAJA</span><span className="p-input"><input autoFocus value={typed} onChange={event=>setTyped(event.target.value.toUpperCase())} autoComplete="off" disabled={working} aria-label="Escribí DAR DE BAJA"/></span></label>
          <p className="p-sub" style={{margin:'10px 0 0',fontSize:12.5}}>Por seguridad, después te vamos a pedir que confirmes tu identidad con tu contraseña o un código, así nadie puede dar de baja la suscripción sin querer o sin tu permiso.</p>
        </>}
        {error&&<p className="p-warnLine" role="alert">{error}</p>}
      </div>
      <div className="p-drawerFoot">{step===1?<><button type="button" className="p-btn p-primary" onClick={onClose}>{paid?`Seguir con ${planName}`:'Mantener mi elección'}</button><button type="button" className="p-btn p-ghost" onClick={()=>setStep(2)}>Continuar con la baja</button></>:<><button type="button" className="p-btn p-ghost" onClick={()=>setStep(1)} disabled={working}>Volver</button><button type="button" className="p-btn p-danger" disabled={typed.trim()!=='DAR DE BAJA'||working} onClick={()=>void confirm()}>{working?'Confirmando…':'Dar de baja'}</button></>}</div>
    </div></>;
}
