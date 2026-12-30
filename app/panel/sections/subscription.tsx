'use client';

import { useEffect, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { EnterpriseDialog } from '../../../components/panel/plan-enterprise';
import { PlanCards, PlanDiff, type PlanAction, type PlanUse } from '../../../components/panel/plan-cards';
import { PlanMails } from '../../../components/panel/plan-mails';
import { PlanMonths } from '../../../components/panel/plan-months';
import { PlanMeter, PlanNow } from '../../../components/panel/plan-now';
import { PlanPayments } from '../../../components/panel/plan-payments';
import { PlanProblem } from '../../../components/panel/plan-problem';
import type { OfficialRate, PlanExtras } from '../../../components/panel/plan-shared';
import { confirmDialog } from '../../../components/panel/rp-confirm';
import { checkoutProblem } from '../../../lib/checkout-problem';
import type { LiveRates } from '../../../lib/exchange-rates';
import { finishedMonths, planUsage, recommendedForUsage } from '../../../lib/plan-usage';
import { getPlan, type RentiaPlan } from '../../../lib/plans';
import { ConfirmPlanDialog, CancelSubscriptionDialog } from '../../../components/panel/subscription-dialogs';
import type { SubscriptionData } from '../shared';
import '../area-cuenta.css';
import '../area-plan.css';

type Answer=SubscriptionData&{error?:string;reason?:string};
const send=(body:Record<string,unknown>)=>fetch('/api/subscription',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});

export function SubscriptionSection() {
  const [data,setData]=useState<SubscriptionData|null>(null);
  // Ventas por mes, mails y datos para la factura: se leen al entrar y no vuelven con cada acción.
  const [extras,setExtras]=useState<PlanExtras>({});
  const [annual,setAnnual]=useState(false);
  const [message,setMessage]=useState('');
  const [saving,setSaving]=useState<string|null>(null);
  // El motivo de un pago que no se pudo abrir, dentro de la misma ventana (arriba de la página no se veía).
  const [checkoutError,setCheckoutError]=useState('');
  const [pendingPlan,setPendingPlan]=useState<string|null>(null);
  const [cancelOpen,setCancelOpen]=useState(false);
  const [enterpriseOpen,setEnterpriseOpen]=useState(false);
  const [people,setPeople]=useState<number|null>(null);
  const [officialRate,setOfficialRate]=useState<OfficialRate|null>(null);
  useEffect(()=>{
    fetch('/api/finance/live-rates',{cache:'no-store'}).then(response=>response.ok?response.json() as Promise<LiveRates>:null).then(data=>{const quote=data?.quotes?.official;if(quote?.sell)setOfficialRate({sell:quote.sell,updatedAt:quote.updatedAt});}).catch(()=>undefined);
    // Cuánta gente hay, para avisar si no entra en otro plan. Quien no ve Equipo no lo recibe: la pantalla sigue igual.
    fetch('/api/team',{cache:'no-store'}).then(response=>response.ok?response.json() as Promise<{capacity?:{active?:number}}>:null).then(data=>{if(data?.capacity?.active)setPeople(data.capacity.active);}).catch(()=>undefined);
  },[]);
  // Lo que se cuenta después de una acción va arriba de todo: se sube para que se vea.
  const tell=(text:string)=>{setMessage(text);window.scrollTo({top:0,behavior:'smooth'});};

  async function loadSubscription() {
    try {
      const response=await fetch('/api/subscription');
      if (!response.ok) {setMessage('No pudimos cargar el plan de la cuenta.');return;}
      const next=await response.json() as SubscriptionData&PlanExtras;
      setData(next);setExtras({months:next.months,emails:next.emails,billing:next.billing,enterpriseAskedAt:next.enterpriseAskedAt});setAnnual(next.subscription.billingCycle==='annual');
      // Pagó y cerró la página sin volver: se le pregunta a Mercado Pago, sin esperar su aviso.
      if(next.subscription.providerStatus==='pending'&&next.billingProvider==='mercadopago'&&next.canManage) {
        const check=await send({action:'sync'}).catch(()=>null);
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
          const response=await send({action:'sync',preapprovalId,chargeId});
          const result=await response.json().catch(()=>({})) as Answer;
          if(cancelled)return;
          if(response.ok&&result.subscription?.status==='active'){await loadSubscription();setMessage(result.message||'');return;}
          if(response.ok)setData(result);
          if(left>0){window.setTimeout(()=>void attempt(left-1),4000);return;}
          await loadSubscription();
          setMessage(response.ok?result.message||'':'No pudimos confirmar el pago todavía. Si lo completaste, el plan se activa solo en unos minutos.');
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
      const response=await send({action:'checkout',planId,billingCycle:annual?'annual':'monthly',acceptTerms:true,payerEmail});
      const result=await response.json().catch(()=>({})) as {initPoint?:string;error?:string;reason?:string};
      if(response.ok&&result.initPoint){window.location.assign(result.initPoint);return;}
      setCheckoutError(result.error==='exchange_rate_unavailable'?'No pudimos obtener el dólar oficial de hoy. Probá de nuevo en unos minutos.':result.error==='already_subscribed'?'Ya tenés este plan activo.':checkoutProblem(result.reason,payer));
    } catch {setCheckoutError(`No pudimos abrir ${payer}. Revisá tu conexión e intentá nuevamente.`);}
    setSaving(null);
  }

  // Deshacer una bajada agendada antes de que rija.
  async function undoScheduledChange() {
    if (!await confirmDialog({title:'¿Deshacer el cambio de plan?',message:'Seguís con el plan de ahora hasta el final de lo que ya pagaste. Para que siga después, vas a tener que elegirlo de nuevo.',confirmLabel:'Deshacer el cambio'})) return;
    setSaving('undo');setMessage('');
    try {
      const response=await send({action:'undo_change'});
      const result=await response.json().catch(()=>({})) as Answer;
      if (!response.ok) {tell(result.error==='provider_cancel_failed'?'No pudimos cancelar el cambio en Mercado Pago. Probá de nuevo en unos minutos.':'No pudimos cancelar el cambio. Probá de nuevo.');return;}
      setData(result);tell(result.message||'');
    } catch {tell('No pudimos cancelar el cambio. Revisá tu conexión e intentá nuevamente.');}
    finally {setSaving(null);}
  }

  // Cambió la tarjeta después de un cobro rechazado: se mira en el momento cómo está.
  async function checkPayment() {
    setSaving('check');setMessage('');
    try {
      const response=await send({action:'sync'});
      const result=await response.json().catch(()=>({})) as Answer;
      if(response.ok&&result.subscription)setData(result);
      tell(!response.ok||!result.subscription?'No pudimos revisarlo ahora. Lo volvemos a mirar solos todos los días.':result.subscription.status==='active'?'¡Listo! Ya se pudo cobrar y tu plan sigue activo.':`${payer} todavía no pudo cobrar. Suele volver a intentarlo solo y nosotros lo miramos todos los días.`);
    } catch {tell('No pudimos revisarlo ahora. Revisá tu conexión.');}
    finally {setSaving(null);}
  }

  async function choosePlan(planId:string,payerEmail?:string) {
    if (!data?.canManage) return;
    if (data.checkoutEnabled) {await goToCheckout(planId,payerEmail);return;}
    setSaving(planId);setMessage('');
    try {
      const response=await send({planId,billingCycle:annual?'annual':'monthly',acceptTerms:true});
      const result=await response.json().catch(()=>({})) as Answer;
      if (!response.ok) {setCheckoutError(result.error==='forbidden'?'Solo el propietario o un administrador puede elegir el plan.':'No pudimos guardar tu elección.');return;}
      setData(result);setPendingPlan(null);tell(result.message||'Elección guardada.');
    } catch {setCheckoutError('No pudimos guardar tu elección. Revisá tu conexión e intentá nuevamente.');}
    finally {setSaving(null);}
  }

  if (!data) return <div className="p-empty">{message||'Cargando tu plan…'}</div>;
  const sub=data.subscription,shopify=data.billingProvider==='shopify',trial=sub.status==='trialing';
  // Sin tienda conectada todavía no hay medio de pago: se elige el plan después de conectar la tienda
  // (Shopify cobra por Shopify; Tiendanube y Mercado Libre, por Mercado Pago). No se menciona ningún cobro.
  const noStore=data.billingProvider==='none'&&!sub.complimentary;
  const rate=shopify||noStore?null:officialRate,months=extras.months??[];
  // Plan pago (también con un cobro pendiente o dado de baja hasta el vencimiento). Elegir otro es un cambio de plan.
  const paying=['active','past_due'].includes(sub.status)&&!sub.complimentary&&sub.planId!=='free';
  // Con una bajada agendada el débito actual ya está cancelado, pero el plan sigue pago hasta el vencimiento.
  const paidPlan=sub.status==='active'&&(sub.providerStatus==='authorized'||Boolean(sub.scheduledPlanId))&&!sub.complimentary;
  const pendingChange=data.plans.find(plan=>plan.id===sub.pendingPlanId);
  // La recomendación usa la misma cuenta que el tope: los últimos meses y cómo viene este.
  const skipped=data.quota?.skippedThisMonth??0,used=data.quota?.used??0;
  const usage=planUsage(used+skipped,null,undefined,months),advice=data.quota&&!sub.complimentary?recommendedForUsage(data.plans,used,skipped,undefined,months):null;
  const sure=Boolean(advice?.need),finished=finishedMonths(months);
  const use:PlanUse={people,usualSales:finished.length||usage.known?Math.max(advice?.need??0,0):null};
  const seePlans=()=>document.getElementById('p-pl-plans')?.scrollIntoView({behavior:'smooth',block:'start'});
  const seen=trial?null:sub.planId,currentPlan=data.currentPlan;

  const action=(plan:RentiaPlan):PlanAction=>{
    const mine=plan.id===seen,sameCycle=sub.billingCycle===(annual?'annual':'monthly');
    if(!data.canManage)return {label:mine?'Es tu plan':'Lo elige quien maneja la cuenta',disabled:true};
    if(mine&&(!paying||sameCycle||plan.id==='free')&&!(paying&&sub.cancelAtPeriodEnd))return {label:'Es tu plan',disabled:true};
    if(plan.id==='enterprise')return {label:'Pedir una propuesta',disabled:false};
    if(plan.id==='free')return paying&&!sub.cancelAtPeriodEnd?{label:'Pasar a Gratis',disabled:false}:{label:trial?'Pasás solo al terminar la prueba':'Pasás solo al terminar tu plan',disabled:true};
    if(noStore)return {label:'Conectar mi tienda',disabled:false,href:'/panel?section=integraciones'};
    if(shopify&&!data.checkoutEnabled)return {label:'Se elige desde Shopify',disabled:true};
    return {label:mine?(sub.cancelAtPeriodEnd?'Seguir con este plan':annual?'Pasar a pago por año':'Pasar a pago por mes'):paying?'Cambiar a este plan':'Elegir este plan',disabled:Boolean(saving)};
  };
  const choose=(plan:RentiaPlan)=>{setCheckoutError('');if(plan.id==='enterprise')setEnterpriseOpen(true);else if(plan.id==='free')setCancelOpen(true);else setPendingPlan(plan.id);};
  const chosen=data.plans.find(item=>item.id===pendingPlan);

  return <section className="p-pl">
    <div className="p-head"><div><div className="p-eyebrow">PLAN Y FACTURACIÓN</div><h1>Tu plan <em>y tus pagos</em></h1><p>Qué plan tenés, cuánto pagás y qué otros hay.</p></div></div>
    {message&&<div className="p-note" role="status">{message}</div>}
    {sub.status==='past_due'&&<PlanProblem shopify={shopify} since={sub.pastDueSince??null} canManage={data.canManage} checking={saving==='check'} onCheck={()=>void checkPayment()}/>}
    {pendingChange&&paidPlan&&<div className="p-note"><span>Pediste cambiar a</span> <b>{pendingChange.name}</b><span>{shopify?': falta que lo apruebes en Shopify. Hasta entonces seguís con el plan de ahora.':': falta que lo apruebes en Mercado Pago. Hasta entonces seguís con el plan de ahora.'}</span></div>}
    {data.testMode&&data.checkoutEnabled&&<div className="p-notice p-warning"><div><b>Cobros en modo prueba</b><p>{shopify?'Es una tienda de prueba de Shopify: no se cobra plata real.':'Mercado Pago está conectado con claves de prueba: no se cobra plata real. Solo vos ves esta opción.'}</p></div></div>}
    {noStore&&<div className="p-notice"><div><b>Conectá tu tienda para elegir un plan</b><p>{trial?'Mientras tanto seguís con la prueba gratis.':'Mientras tanto seguís con el plan Gratis.'}</p></div><a className="p-btn p-primary p-small" href="/panel?section=integraciones">Ir a Integraciones<ArrowRight className="p-i" aria-hidden="true"/></a></div>}
    {shopify&&!data.checkoutEnabled&&!sub.complimentary&&<div className="p-note">Para elegir un plan, abrí Rentia desde el administrador de tu tienda en Shopify.</div>}
    <div className="p-pl-top"><PlanNow data={data} payer={payer} onChange={seePlans} onCancel={()=>setCancelOpen(true)} onUndo={()=>void undoScheduledChange()} undoing={saving==='undo'}/><PlanMeter data={data} months={months}/></div>
    <PlanMonths months={months} limit={data.quota?data.quota.limit:data.usage.limit} projected={usage.known?usage.projected:null} advice={advice} current={currentPlan} onSee={seePlans}/>
    {!sub.complimentary&&<PlanCards plans={data.plans} annual={annual} onAnnual={setAnnual} rate={rate} shopify={shopify} currentId={seen} recommendedId={sure?advice!.plan.id:null} use={use} action={action} onChoose={choose} enterpriseAsked={extras.enterpriseAskedAt??null}/>}
    {data.canManage&&!noStore&&((data.payments?.length??0)>0||paying)&&<PlanPayments payments={data.payments??[]} shopify={shopify&&!data.payments?.length} billing={shopify&&!data.payments?.length?null:extras.billing??null} canManage={data.canManage} onSaved={billing=>setExtras(value=>({...value,billing}))}/>}
    {data.canManage&&extras.emails&&<PlanMails emails={extras.emails}/>}
    {chosen&&<ConfirmPlanDialog plan={chosen} annual={annual} saving={saving===chosen.id} officialRate={rate} error={checkoutError} checkout={data.checkoutEnabled?{trialDays:trial?sub.trialDaysRemaining:0,payerEmail:data.payerEmail||'',testMode:Boolean(data.testMode),provider:shopify?'shopify':'mercadopago',changeFrom:paidPlan?currentPlan.name:null,nextPaymentDate:paidPlan?sub.currentPeriodEnd??null:null}:null} onConfirm={payerEmail=>void choosePlan(chosen.id,payerEmail)} onClose={()=>{setPendingPlan(null);setCheckoutError('');}}><PlanDiff from={trial?null:currentPlan} to={chosen} use={use}/></ConfirmPlanDialog>}
    {enterpriseOpen&&<EnterpriseDialog onClose={()=>setEnterpriseOpen(false)} onDone={askedAt=>{setEnterpriseOpen(false);setExtras(value=>({...value,enterpriseAskedAt:askedAt}));tell('Listo, nos llegó tu pedido. Te escribimos por mail.');}}/>}
    {cancelOpen&&<CancelSubscriptionDialog planName={(paying?currentPlan:data.plans.find(plan=>plan.id===sub.requestedPlanId)??currentPlan).name} paid={paying} periodEnd={sub.currentPeriodEnd??null} canWithdraw={data.withdrawal==='available'} onClose={()=>setCancelOpen(false)} onDone={result=>{setCancelOpen(false);if(result.subscription)setData(result as SubscriptionData);tell(result.message||'Baja confirmada.');}}>{paying&&<PlanDiff from={currentPlan} to={getPlan('free')} use={use}/>}</CancelSubscriptionDialog>}
  </section>;
}
