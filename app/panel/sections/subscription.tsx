'use client';

import { useEffect, useState } from 'react';
import { Mail, CalendarDays, Coins, CreditCard, ShieldCheck, Sparkles } from 'lucide-react';
import type { LiveRates } from '../../../lib/exchange-rates';
import { planUsage, recommendedForUsage } from '../../../lib/plan-usage';
import { checkoutProblem } from '../../../lib/checkout-problem';
import { PlanConfigurator, ConfirmPlanDialog, CancelSubscriptionDialog, SubscriptionData } from '../shared';
import { PgTip } from '../../../components/panel/ad-breakeven';
import '../area-cuenta.css';

export function SubscriptionSection() {
  const [data,setData]=useState<SubscriptionData|null>(null);
  const [annual,setAnnual]=useState(false);
  const [message,setMessage]=useState('');
  const [saving,setSaving]=useState<string|null>(null);
  // El motivo de un pago que no se pudo abrir, dentro de la misma ventana (arriba de la página no se veía).
  const [checkoutError,setCheckoutError]=useState('');
  const [pendingPlan,setPendingPlan]=useState<string|null>(null);
  const [cancelOpen,setCancelOpen]=useState(false);
  const [officialRate,setOfficialRate]=useState<{sell:number;updatedAt:string|null}|null>(null);
  useEffect(()=>{fetch('/api/finance/live-rates',{cache:'no-store'}).then(response=>response.ok?response.json() as Promise<LiveRates>:null).then(data=>{const quote=data?.quotes?.official;if(quote?.sell)setOfficialRate({sell:quote.sell,updatedAt:quote.updatedAt});}).catch(()=>undefined);},[]);

  async function loadSubscription() {
    try {
      const response=await fetch('/api/subscription');
      if (!response.ok) {setMessage('No pudimos cargar el plan de la cuenta.');return;}
      const next=await response.json() as SubscriptionData;
      setData(next);setAnnual(next.subscription.billingCycle==='annual');
      // Pagó y cerró la página sin volver: se le pregunta a Mercado Pago, sin esperar su aviso.
      if(next.subscription.providerStatus==='pending'&&next.billingProvider==='mercadopago'&&next.canManage) {
        const check=await fetch('/api/subscription',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'sync'})}).catch(()=>null);
        const synced=check?.ok?await check.json().catch(()=>null) as SubscriptionData|null:null;
        if(synced?.subscription?.status==='active'){setData(synced);setMessage(synced.message||'');}
      }
    } catch {setMessage('No pudimos cargar el plan. Revisá tu conexión e intentá nuevamente.');}
  }
  useEffect(()=>{
    // Al volver de Mercado Pago se confirma el estado real del pago.
    const params=new URLSearchParams(window.location.search);
    // Al volver de Shopify llega charge_id; de Mercado Pago, preapproval_id.
    const fromShopify=params.get('sh')==='volver';
    if(params.get('mp')==='volver'||fromShopify){
      const preapprovalId=params.get('preapproval_id');
      const chargeId=params.get('charge_id');
      window.history.replaceState(null,'','/panel?section=plan');
      queueMicrotask(()=>setMessage(fromShopify?'Confirmando el cobro con Shopify…':'Confirmando el pago con Mercado Pago…'));
      // Mercado Pago confirma la suscripción unos segundos después de volver: se reintenta un rato.
      let cancelled=false;
      const attempt=async(left:number)=>{
        try {
          const response=await fetch('/api/subscription',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'sync',preapprovalId,chargeId})});
          const result=await response.json().catch(()=>({})) as SubscriptionData&{error?:string};
          if(cancelled)return;
          if(response.ok&&result.subscription?.status==='active'){setData(result);setMessage(result.message||'');return;}
          if(response.ok)setData(result);
          if(left>0){window.setTimeout(()=>void attempt(left-1),4000);return;}
          setMessage(response.ok?result.message||'':'No pudimos confirmar el pago todavía. Si lo completaste, el plan se activa solo en unos minutos.');
          if(!response.ok)void loadSubscription();
        } catch {if(!cancelled)void loadSubscription();}
      };
      void attempt(6);
      return ()=>{cancelled=true;};
    }
    void Promise.resolve().then(loadSubscription);
  },[]);

  const payer=data?.billingProvider==='shopify'?'Shopify':'Mercado Pago';
  async function goToCheckout(planId:string,payerEmail?:string) {
    setSaving(planId);setMessage('');setCheckoutError('');
    try {
      const response=await fetch('/api/subscription',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'checkout',planId,billingCycle:annual?'annual':'monthly',acceptTerms:true,payerEmail})});
      const result=await response.json().catch(()=>({})) as {initPoint?:string;error?:string;reason?:string};
      if(response.ok&&result.initPoint){window.location.assign(result.initPoint);return;}
      setCheckoutError(result.error==='exchange_rate_unavailable'?'No pudimos obtener el dólar oficial de hoy. Probá de nuevo en unos minutos.':result.error==='already_subscribed'?'Ya tenés este plan activo.':checkoutProblem(result.reason,payer));
    } catch {setCheckoutError(`No pudimos abrir ${payer}. Revisá tu conexión e intentá nuevamente.`);}
    setSaving(null);
  }

  // Deshacer una bajada agendada antes de que rija.
  async function undoScheduledChange() {
    if (!window.confirm('¿Cancelar el cambio de plan agendado?')) return;
    setSaving('undo');setMessage('');
    try {
      const response=await fetch('/api/subscription',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'undo_change'})});
      const result=await response.json().catch(()=>({})) as SubscriptionData&{error?:string};
      if (!response.ok) {setMessage(result.error==='provider_cancel_failed'?'No pudimos cancelar el cambio en Mercado Pago. Probá de nuevo en unos minutos.':'No pudimos cancelar el cambio. Probá de nuevo.');return;}
      setData(result);setMessage(result.message||'');
    } catch {setMessage('No pudimos cancelar el cambio. Revisá tu conexión e intentá nuevamente.');}
    finally {setSaving(null);}
  }

  async function choosePlan(planId:string,payerEmail?:string) {
    if (!data?.canManage) return;
    // Enterprise no se paga acá: se registra el interés y se conversa la propuesta.
    if (data.checkoutEnabled&&planId!=='enterprise') {await goToCheckout(planId,payerEmail);return;}
    setSaving(planId);setMessage('');
    try {
      const response=await fetch('/api/subscription',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({planId,billingCycle:annual?'annual':'monthly',acceptTerms:true})});
      const result=await response.json().catch(()=>({})) as SubscriptionData&{error?:string};
      if (!response.ok) {setMessage(result.error==='forbidden'?'Solo el propietario o un administrador puede elegir el plan.':'No pudimos guardar tu elección.');return;}
      setData(result);setMessage(result.message||'Elección guardada.');setPendingPlan(null);
    } catch {setMessage('No pudimos guardar tu elección. Revisá tu conexión e intentá nuevamente.');}
    finally {setSaving(null);}
  }

  if (!data) return <div className="p-empty">{message||'Cargando plan y consumo…'}</div>;
  const shopify=data.billingProvider==='shopify';
  // Sin tienda conectada todavía no hay medio de pago: se elige el plan después de conectar la tienda
  // (Shopify cobra por Shopify; Tiendanube y Mercado Libre, por Mercado Pago). No se menciona ningún cobro.
  const noStore=data.billingProvider==='none'&&!data.subscription.complimentary;
  const rate=shopify||noStore?null:officialRate;
  const trial=data.subscription.status==='trialing';
  const currentLabel=trial?'Prueba completa':data.currentPlan.name;
  const requested=data.subscription.requestedPlanId;
  // Plan pago vigente: elegir otro es un cambio de plan.
  // Con una bajada agendada el débito actual ya está cancelado, pero el plan sigue pago hasta el vencimiento.
  const paidPlan=data.subscription.status==='active'&&(data.subscription.providerStatus==='authorized'||Boolean(data.subscription.scheduledPlanId))&&!data.subscription.complimentary;
  const pendingChange=data.plans.find(plan=>plan.id===data.subscription.pendingPlanId);
  const scheduledChange=data.plans.find(plan=>plan.id===data.subscription.scheduledPlanId);
  const scheduledFrom=data.subscription.currentPeriodEnd?new Intl.DateTimeFormat('es-AR',{day:'2-digit',month:'2-digit'}).format(new Date(data.subscription.currentPeriodEnd)):null;
  const number=(value:number)=>new Intl.NumberFormat('es-AR').format(value);
  // Una sola barra: la misma cuenta que el tope (ventas del mes sin canceladas ni reembolsadas).
  const usage=planUsage(data.quota?.used??0,data.quota?data.quota.limit:data.usage.limit);
  // Recomendación con la misma cuenta que la barra (ventas del mes + las guardadas aparte, al ritmo de hoy).
  const skipped=data.quota?.skippedThisMonth??0;
  const pick=data.quota?recommendedForUsage(data.plans,data.quota.used,skipped):null;
  const recommendation=pick?.plan??data.recommendation;
  // El plan que se sugiere en la barra es el mismo recomendado abajo, si queda por encima del tope actual.
  const nextPlan=usage.limit===null?undefined:recommendation.orders!==null&&recommendation.orders>usage.limit?recommendation:data.plans.find(plan=>plan.orders!==null&&plan.orders>usage.limit!);
  const priceLabel=data.subscription.complimentary?'Sin cargo':trial?'Prueba gratis':data.currentPlan.monthlyPrice===null?'A medida':data.currentPlan.monthlyPrice===0?'Gratis':data.subscription.status==='active'&&data.subscription.billingCycle==='annual'?`USD ${number(data.currentPlan.monthlyPrice*10)} por año`:`USD ${number(data.currentPlan.monthlyPrice)} por mes`;
  const usageRule=`Contamos las ventas de ${usage.monthName} (del 1 al último día, hora argentina). Las canceladas, anuladas y reembolsadas no cuentan, y tampoco las ventas que cargás a mano. El contador vuelve a 0 el 1 de cada mes.`;
  const accessUntil=data.subscription.currentPeriodEnd?new Intl.DateTimeFormat('es-AR',{dateStyle:'long'}).format(new Date(data.subscription.currentPeriodEnd)):null;
  const billingText=data.subscription.complimentary?'Regalado por Rentia: todas las funciones, sin vencimiento y sin cobros.':trial?`${data.subscription.trialDaysRemaining} días restantes con acceso completo.`:scheduledChange?`Débito automático de ${scheduledChange.name} desde el ${scheduledFrom||'próximo vencimiento'}.`:data.subscription.status==='active'&&data.subscription.cancelAtPeriodEnd?(accessUntil?`No se te va a cobrar más. Seguís con ${data.currentPlan.name} hasta el ${accessUntil} y después pasás a Gratis.`:'No se te va a cobrar más. Seguís con tu plan hasta el final del período pagado y después pasás a Gratis.'):data.subscription.providerStatus==='authorized'&&shopify?`Se suma a tu factura de Shopify${data.subscription.providerAmount?`: USD ${number(data.subscription.providerAmount)}`:''} ${data.subscription.billingCycle==='annual'?'por año':'por mes'}.`:data.subscription.providerStatus==='authorized'?`Débito automático${data.subscription.providerAmount?` de ARS ${number(data.subscription.providerAmount)}`:''} ${data.subscription.billingCycle==='annual'?'por año':'por mes'}. Se ajusta al dólar oficial.`:data.checkoutEnabled?(shopify?'Elegí tu plan y lo aprobás en Shopify. Se cobra en tu factura de Shopify.':'Elegí tu plan y cargás la tarjeta en Mercado Pago.'):shopify?'Para elegir un plan, abrí Rentia desde el administrador de tu tienda en Shopify.':data.currentPlan.monthlyPrice?'Tu información y tu historial quedan guardados.':'Plan gratuito: tu información y tu historial quedan guardados.';
  const enforced=Boolean(data.quota?.enforced);

  return <section className="p-subscription">
    <div className="p-head"><div><div className="p-eyebrow">PLAN Y FACTURACIÓN</div>{data?.subscription.complimentary?<><h1>Tu plan, <em>sin cargo</em></h1><p>Esta tienda tiene un plan regalado por Rentia: todas las funciones, sin vencimiento y sin cobros.</p></>:<><h1>El próximo paso <em>de tu tienda</em></h1><p>Explorá los planes según tus órdenes mensuales. Vos elegís cuándo avanzar; mover la barra no cambia tu cuenta.</p></>}</div></div>
    <div className="p-card p-planCard p-reveal p-cd-plan">
      <div className="p-cd-planTop">
        <div>
          <span className="p-eyebrowS"><Sparkles size={14} aria-hidden="true"/> {trial?'PRUEBA ACTIVA':'TU PLAN'}</span>
          <h2>{currentLabel} <span>· {priceLabel}</span></h2>
          <span className="p-sub"><CreditCard size={13} aria-hidden="true" style={{verticalAlign:-2}}/> {billingText}</span>
        </div>
        {data.canManage&&!data.subscription.complimentary&&<button type="button" className="p-btn p-small" onClick={()=>document.getElementById('p-cd-plans')?.scrollIntoView({behavior:'smooth',block:'start'})}>Cambiar plan</button>}
      </div>
      <hr className="p-cd-hr"/>
      <div className="p-cd-meterHead">
        <span>Ventas de {usage.monthName} <PgTip label={null} title="Qué ventas cuentan">{usageRule}</PgTip></span>
        <b className="p-mono">{number(usage.used)}{usage.limit!==null&&<span> de {number(usage.limit)}</span>}</b>
      </div>
      {usage.limit===null
        ?<div className="p-cd-unlim">{trial?'Durante la prueba no hay tope de ventas.':'Ilimitado: no hay tope de ventas en tu plan.'}</div>
        :<>
          <div className={`p-cd-meter p-cd-${usage.state}`} role="progressbar" aria-valuemin={0} aria-valuemax={usage.limit} aria-valuenow={Math.min(usage.used,usage.limit)} aria-label={`Ventas de ${usage.monthName}`}><i style={{width:`${usage.percent}%`}}/></div>
          <div className="p-cd-meterFoot">
            <span>{usage.remaining===0?'Sin lugar este mes':usage.remaining===1?'Te queda 1 venta':`Te quedan ${number(usage.remaining!)} ventas`}</span>
            <span>Se reinicia el 1 de {usage.nextMonthName} · {usage.daysToReset===1?'falta 1 día':`faltan ${usage.daysToReset} días`}</span>
          </div>
          {usage.state==='over'
            ?<div className="p-note p-warn" style={{margin:'14px 0 0'}}>Llegaste al tope de {usage.monthName}.{enforced?' Las ventas nuevas quedan guardadas aparte, sin perderse':''}{nextPlan?<>{enforced?': entran apenas pases a ':' Te conviene '}<b>{nextPlan.name}</b> ({number(nextPlan.orders!)} ventas por mes).</>:enforced?'.':''} El 1 de {usage.nextMonthName} el contador vuelve a 0.</div>
            :usage.projected>usage.limit
              ?<div className="p-note p-warn" style={{margin:'14px 0 0'}}>A este ritmo cerrás {usage.monthName} con unas {number(usage.projected)} ventas y te pasarías del tope.{nextPlan?<> Te conviene <b>{nextPlan.name}</b> ({number(nextPlan.orders!)} ventas por mes).</>:''}</div>
              :usage.state==='near'
                ?<div className="p-note p-warn" style={{margin:'14px 0 0'}}>Te queda poco lugar este mes: {usage.remaining===1?'1 venta':`${number(usage.remaining!)} ventas`} hasta el 1 de {usage.nextMonthName}.</div>
                :<p className="p-cd-why">A este ritmo cerrás {usage.monthName} con unas {number(usage.projected)} ventas. Vas bien.</p>}
        </>}
      {usage.limit!==null&&<p className="p-cd-why">Las canceladas no cuentan · el número de esta barra es el mismo que usa el sistema para el tope.</p>}
    </div>
    {message&&<div className="p-note">{message}</div>}
    {scheduledChange&&<div className="p-note">{scheduledFrom?`Desde el ${scheduledFrom} pasás a ${scheduledChange.name}. Hasta entonces seguís con ${data.currentPlan.name}.`:`Al terminar el período pagado pasás a ${scheduledChange.name}. Hasta entonces seguís con ${data.currentPlan.name}.`}{data.canManage&&<> <button type="button" className="p-btn p-ghost" style={{marginLeft:8}} disabled={saving==='undo'} onClick={()=>void undoScheduledChange()}>{saving==='undo'?'Cancelando…':'Cancelar el cambio'}</button></>}</div>}
    {pendingChange&&paidPlan&&<div className="p-note">Tenés un cambio a {pendingChange.name} esperando la aprobación en {payer}. Hasta que lo apruebes, seguís con {data.currentPlan.name}.</div>}
    {data.testMode&&data.checkoutEnabled&&<div className="p-notice p-warning" style={{marginBottom:16}}><div><b>Cobros en modo prueba</b><p>{shopify?'Es una tienda de prueba de Shopify: no se cobra plata real.':'Mercado Pago está conectado con claves de prueba: no se cobra plata real. Solo vos ves esta opción.'}</p></div></div>}
    {data.subscription.status==='past_due'&&<div className="p-notice p-warning" role="alert" style={{marginBottom:16}}><div><b>No pudimos cobrar tu plan</b><p>{payer} rechazó el último cobro. Revisá el medio de pago en {payer}: tu plan sigue activo unos días{data.subscription.pastDueSince?` (hasta el ${new Intl.DateTimeFormat('es-AR',{dateStyle:'long'}).format(new Date(new Date(data.subscription.pastDueSince).getTime()+7*86400000))})`:''} y después pasa a Gratis, sin perder datos.</p></div></div>}
    {(data.payments?.length||0)>0&&<div className="p-card p-reveal" style={{marginBottom:16}}><div className="p-cardHead"><div><span className="p-eyebrowS">PAGOS</span><h3>Historial de cobros</h3><span className="p-sub">Los cobros de tu suscripción en Mercado Pago.</span></div></div><ul className="p-weekList">{data.payments!.map(payment=><li key={payment.id}><span>{new Intl.DateTimeFormat('es-AR',{dateStyle:'long'}).format(new Date(payment.paidAt))}</span><span className={`p-chip ${payment.status==='approved'?'p-g':payment.status==='rejected'?'p-r':'p-n'}`}>{payment.status==='approved'?'Aprobado':payment.status==='rejected'?'Rechazado':'En proceso'}</span><b className="p-mono">ARS {new Intl.NumberFormat('es-AR').format(payment.amount)}</b></li>)}</ul></div>}
    {(data.emails?.length||0)>0&&<div className="p-card p-reveal" style={{marginBottom:16}}><div className="p-cardHead"><div><span className="p-eyebrowS"><Mail size={14} aria-hidden="true"/> AVISOS</span><h3>Mails que te mandamos</h3><span className="p-sub">Los avisos de tu cuenta, al email del propietario.</span></div></div><ul className="p-weekList">{data.emails!.slice(0,10).map(email=><li key={email.kind+email.sentAt}><span>{({welcome:'Bienvenida',trial_ending:'Tu prueba está por terminar',trial_ended:'Terminó tu prueba',subscription_active:'Plan activado',payment_failed:'Cobro rechazado',subscription_canceled:'Baja confirmada',withdrawal_resolved:'Arrepentimiento resuelto',refund_done:'Devolución hecha',plan_expired:'Pasaste al plan Gratis',price_increase:'Ajuste por el dólar',customer_data_request:'Pedido de datos de un comprador',weekly_summary:'Resumen semanal'} as Record<string,string>)[email.kind]||email.kind}</span><span className="p-sub">{new Intl.DateTimeFormat('es-AR',{dateStyle:'medium',timeStyle:'short'}).format(new Date(email.sentAt))}</span></li>)}</ul></div>}
    {(()=>{const sub=data.subscription;const paid=sub.status==='active';const chosen=data.plans.find(plan=>plan.id===(paid?sub.planId:requested));if((!paid&&!chosen)||sub.complimentary)return null;const until=sub.currentPeriodEnd?new Intl.DateTimeFormat('es-AR',{dateStyle:'long'}).format(new Date(sub.currentPeriodEnd)):null;return <div className="p-card p-reveal p-mySub" style={{marginBottom:16}}>
      <div className="p-cardHead"><div><span className="p-eyebrowS">TU SUSCRIPCIÓN</span><h3 style={{margin:'4px 0 2px'}}>{chosen?.name||data.currentPlan.name} · {sub.complimentary?'sin cargo':sub.billingCycle==='annual'?'anual':'mensual'}</h3><span className="p-sub">{sub.complimentary?'Plan sin cargo: no vence y no se cobra nada.':paid?(sub.cancelAtPeriodEnd?`Baja confirmada: no se te va a cobrar más. Tenés acceso hasta el ${until||'final del período pagado'}.`:scheduledChange?`Desde el ${until||'próximo vencimiento'} pasás a ${scheduledChange.name}. Podés darte de baja cuando quieras.`:`Se renueva automáticamente${until?` el ${until}`:''}. Podés darte de baja cuando quieras.`):data.checkoutEnabled?'Elegiste este plan, pero todavía no vimos el pago. Si ya pagaste, se activa solo en unos minutos: no hace falta pagar de nuevo.':'Elegiste este plan. Todavía no hay cobros activos: lo vas a confirmar antes del primer cobro.'}</span></div>
        {/* Un anual con el débito ya cancelado (sin baja pedida) todavía puede darse de baja con devolución. */}
        {data.canManage&&!sub.complimentary&&(!(paid&&sub.cancelAtPeriodEnd)||Boolean(data.annualRefund))&&<button type="button" className="p-btn p-dangerGhost" onClick={()=>setCancelOpen(true)}>{paid?(sub.cancelAtPeriodEnd?'Dar de baja con devolución':'Dar de baja'):'Quitar mi elección'}</button>}</div>
      {!sub.complimentary&&<p className="p-sub" style={{margin:0,fontSize:12.5}}>Darte de baja es inmediato y sin penalidades: lo hacés vos desde acá, sin llamar ni escribir a nadie. Los detalles están en los <a href="/terminos" target="_blank" rel="noopener noreferrer" style={{color:'var(--cyan)'}}>Términos y condiciones</a>.</p>}
      {data.canManage&&paid&&data.withdrawal==='available'&&<div className="p-note" style={{margin:'12px 0 0'}}>Si pasaron 10 días o menos desde tu primera contratación, podés pedir que te devolvamos el total. <a href="/arrepentimiento" target="_blank" rel="noopener noreferrer" style={{color:'var(--cyan)'}}>Pedir la devolución</a></div>}
      {data.canManage&&paid&&data.withdrawal==='requested'&&<div className="p-note" style={{margin:'12px 0 0'}}>Recibimos tu pedido de devolución. Te avisamos por mail cuando esté resuelto.</div>}
    </div>;})()}
    <div id="p-cd-plans" className="p-cd-anchor"/>
    {!data.subscription.complimentary&&<PlanConfigurator plans={data.plans} initialPlanId={requested||recommendation.id} recommendedPlanId={recommendation.id} usage={pick?{used:usage.used,skipped,projected:pick.projected,monthName:pick.monthName}:undefined} annual={annual} onAnnualChange={setAnnual} onChoose={planId=>noStore?setMessage('Primero conectá tu tienda en Integraciones. Después elegís el plan y lo pagás desde ahí.'):setPendingPlan(planId)} checkoutEnabled={Boolean(data.checkoutEnabled)} currentPlanId={trial?undefined:data.subscription.planId} requestedPlanId={data.checkoutEnabled&&data.subscription.providerStatus!=='authorized'?null:requested} requestedBillingCycle={data.subscription.billingCycle} savingPlanId={saving} canManage={data.canManage&&!data.subscription.complimentary} officialRate={rate} shopifyBilling={shopify} needsStore={noStore} trialing={trial} currentBillingCycle={data.subscription.billingCycle} changing={paidPlan}/>}
    {!data.subscription.complimentary&&<div className="p-grid p-g3" style={{marginBottom:16}}>{([[ShieldCheck,'14 días de prueba','Acceso completo, sin tarjeta.'],[CalendarDays,'Renovación transparente','Vas a ver el monto antes de pagar.'],[Coins,'Sin costos escondidos','El precio depende del volumen.']] as const).map(([Icon,title,detail],index)=><div className="p-card p-reveal p-roleCard" style={{'--i':index} as React.CSSProperties} key={title}><Icon className="p-i" aria-hidden="true"/><div><b>{title}</b><p className="p-sub">{detail}</p></div></div>)}</div>}
    {noStore&&<div className="p-card p-reveal" style={{marginBottom:16}}><span className="p-eyebrowS">PRÓXIMO PASO</span><h3 style={{margin:'4px 0 6px'}}>Conectá tu tienda para elegir un plan</h3><p className="p-sub" style={{margin:'0 0 12px'}}>{trial?'Mientras tanto usás Rentia con la prueba gratis.':'Mientras tanto seguís con el plan Gratis.'} Cuando conectes tu tienda vas a poder elegir el plan.</p><a className="p-btn p-primary p-small" href="/panel?section=integraciones">Ir a Integraciones</a></div>}
    {!noStore&&!data.checkoutEnabled&&!data.subscription.complimentary&&<div className="p-card p-reveal" aria-labelledby="billing-roadmap-title"><div className="p-grid p-g2"><div><span className="p-eyebrowS">PRÓXIMO PASO</span><h3 id="billing-roadmap-title" style={{margin:'4px 0 6px'}}>Cobros simples dentro de Rentia</h3><p className="p-sub">La opción recomendada para comenzar en Argentina es integrar pagos recurrentes. Hasta que esté conectada, esta pantalla solo guarda tu preferencia y no solicita una tarjeta.</p><div className="p-note" style={{margin:0}}><CreditCard className="p-i" aria-hidden="true"/> <b>Integración de cobro pendiente</b> · Ningún plan genera cargos hoy</div></div><div>{([['Elegís el plan','Según el volumen real de tu tienda.'],['Confirmás el pago','En un checkout seguro y fuera de Rentia.'],['Rentia se actualiza','Plan, vencimiento y estado quedan sincronizados.']] as const).map(([title,detail],index)=><div className="p-stepRow" key={title}><span>{index+1}</span><div><b>{title}</b><small>{detail}</small></div></div>)}</div></div></div>}
    {pendingPlan&&(()=>{const plan=data.plans.find(item=>item.id===pendingPlan);return plan?<ConfirmPlanDialog plan={plan} annual={annual} saving={saving===plan.id} officialRate={rate} error={checkoutError} checkout={data.checkoutEnabled&&plan.id!=='enterprise'?{trialDays:trial?data.subscription.trialDaysRemaining:0,payerEmail:data.payerEmail||'',testMode:Boolean(data.testMode),provider:data.billingProvider==='shopify'?'shopify':'mercadopago',changeFrom:paidPlan?data.currentPlan.name:null,nextPaymentDate:paidPlan?data.subscription.currentPeriodEnd??null:null}:null} onConfirm={payerEmail=>void choosePlan(plan.id,payerEmail)} onClose={()=>{setPendingPlan(null);setCheckoutError('');}}/>:null;})()}
    {cancelOpen&&<CancelSubscriptionDialog planName={(data.plans.find(plan=>plan.id===(data.subscription.status==='active'?data.subscription.planId:requested))||data.currentPlan).name} paid={data.subscription.status==='active'} periodEnd={data.subscription.currentPeriodEnd??null} canWithdraw={data.withdrawal==='available'} onClose={()=>setCancelOpen(false)} onDone={result=>{setCancelOpen(false);if(result.subscription)setData(result as SubscriptionData);setMessage(result.message||'Baja confirmada.');}}/>}
  </section>;
}

