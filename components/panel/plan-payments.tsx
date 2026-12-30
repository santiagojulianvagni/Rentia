'use client';

import { useState, type FormEvent } from 'react';
import { Download } from 'lucide-react';
import { formatCuit } from '../../lib/arca/rules';
import { BILLING_CONDITIONS, INVOICE_NAMES, paymentState, type BillingProfile, type PaymentState, type PlanPayment } from '../../lib/plan-billing';
import { amountText, longDay, type Billing } from './plan-shared';
import RpSelect from './rp-select';

const STATES:Record<PaymentState,[string,string]>={paid:['Pagado','p-g'],refunded:['Devuelto','p-n'],partial:['Devuelto en parte','p-n'],refunding:['Devolución en camino','p-a'],rejected:['Rechazado','p-r'],disputed:['Reclamado','p-r'],pending:['En proceso','p-a']};
const FEW=6;

// Lo que pagó, en qué quedó cada cobro y su factura.
export function PlanPayments({payments,shopify,billing,canManage,onSaved}:{payments:PlanPayment[];shopify:boolean;billing:Billing|null;canManage:boolean;onSaved:(billing:Billing)=>void}) {
  const [all,setAll]=useState(false);
  const shown=all?payments:payments.slice(0,FEW);
  return <section className="p-card p-pl-pay">
    <header><div><h2>Pagos y facturas</h2><p>{shopify?'Los pagos por Shopify los ves en tu tienda de Shopify, en Configuración, Facturación.':'Lo que pagaste de tu plan por Mercado Pago.'}</p></div></header>
    {payments.length>0?<ul className="p-pl-list">{shown.map(payment=>{
      const state=paymentState(payment),[label,tone]=STATES[state],back=payment.refunded||payment.refunding;
      return <li key={payment.id}>
        <div><b>{longDay(payment.paidAt)}</b>{back>0&&state!=='refunded'?<small>{state==='refunding'?`Te vamos a devolver ${amountText(back,payment.currency)}`:`Te devolvimos ${amountText(back,payment.currency)}`}</small>:state==='refunded'?<small>Te devolvimos todo</small>:state==='rejected'?<small>No se te cobró</small>:null}</div>
        <b className="p-mono">{amountText(payment.amount,payment.currency)}</b>
        <span className={`p-chip ${tone}`}>{label}</span>
        <div className="p-pl-docs">{payment.invoices.map(kind=><a key={kind} className="p-btn p-small" href={`/api/subscription/invoice?${new URLSearchParams({pago:payment.id,tipo:kind})}`} download><Download className="p-i" aria-hidden="true"/>{INVOICE_NAMES[kind]}</a>)}{!payment.invoices.length&&state==='paid'&&<small>{billing&&!billing.saved?'Faltan tus datos para la factura':'Factura en preparación'}</small>}</div>
      </li>;})}</ul>:!shopify&&<p className="p-pl-say">Todavía no hay pagos.</p>}
    {payments.length>FEW&&<button type="button" className="p-linkBtn" onClick={()=>setAll(value=>!value)}>{all?'Ver menos':`Ver los ${payments.length} pagos`}</button>}
    {canManage&&billing&&<BillingData key={String(billing.saved)} billing={billing} onSaved={onSaved}/>}
  </section>;
}

const PROBLEMS:Record<string,string>={invalid_name:'Escribí el nombre o la razón social.',invalid_cuit:'Revisá el CUIT: tiene que tener 11 números y ser válido.',invalid_condition:'Elegí tu condición frente al IVA.'};
// A nombre de quién va la factura de Rentia.
function BillingData({billing,onSaved}:{billing:Billing;onSaved:(billing:Billing)=>void}) {
  const [open,setOpen]=useState(false),[draft,setDraft]=useState<BillingProfile>({...billing.profile,cuit:formatCuit(billing.profile.cuit)}),[saving,setSaving]=useState(false),[error,setError]=useState('');
  const condition=BILLING_CONDITIONS.find(([id])=>id===billing.profile.condition)?.[1];
  const set=(change:Partial<BillingProfile>)=>{setDraft(value=>({...value,...change}));setError('');};
  async function save(event:FormEvent) {
    event.preventDefault();setSaving(true);setError('');
    try {
      const response=await fetch('/api/subscription/billing-data',{method:'PUT',headers:{'content-type':'application/json'},body:JSON.stringify(draft)});
      const result=await response.json().catch(()=>({})) as {billing?:Billing;error?:string};
      if(!response.ok||!result.billing){setError(PROBLEMS[result.error||'']||'No pudimos guardarlos. Probá de nuevo.');return;}
      onSaved(result.billing);setOpen(false);
    } catch {setError('No pudimos guardarlos. Revisá tu conexión.');}
    finally {setSaving(false);}
  }
  if(!open)return <div className="p-pl-bill"><div><b>A nombre de quién va la factura</b>{billing.saved?<><p>{billing.profile.name}</p><small><span>{`CUIT ${formatCuit(billing.profile.cuit)}`}</span><span>{condition}</span>{billing.profile.address&&<span translate="no">{billing.profile.address}</span>}</small></>:<p className="is-warn">Faltan tus datos. Sin ellos no podemos hacerte la factura.</p>}</div><button type="button" className={`p-btn ${billing.saved?'':'p-primary'}`} onClick={()=>setOpen(true)}>{billing.saved?'Cambiar':'Completar'}</button></div>;
  return <form className="p-pl-form" onSubmit={event=>void save(event)}><b>A nombre de quién va la factura</b>
    <div className="p-pl-fields">
      <label className="p-field"><span className="p-fieldLabel">Nombre o razón social</span><span className="p-input"><input value={draft.name} maxLength={120} autoComplete="organization" onChange={event=>set({name:event.target.value})}/></span></label>
      <label className="p-field"><span className="p-fieldLabel">CUIT o CUIL</span><span className="p-input"><input value={draft.cuit} inputMode="numeric" placeholder="20-12345678-9" onChange={event=>set({cuit:event.target.value})}/></span></label>
      <label className="p-field"><span className="p-fieldLabel">Condición frente al IVA</span><span className="p-input"><RpSelect value={BILLING_CONDITIONS.some(([id])=>id===draft.condition)?draft.condition:''} aria-label="Condición frente al IVA" onChange={event=>set({condition:event.target.value})}><option value="">Elegir</option>{BILLING_CONDITIONS.map(([id,label])=><option key={id} value={id}>{label}</option>)}</RpSelect></span></label>
      <label className="p-field"><span className="p-fieldLabel">Domicilio (opcional)</span><span className="p-input"><input value={draft.address} maxLength={160} autoComplete="street-address" onChange={event=>set({address:event.target.value})}/></span></label>
    </div>
    {error&&<p className="p-warnLine" role="alert">{error}</p>}
    <div className="p-actions"><button type="button" className="p-btn p-ghost" disabled={saving} onClick={()=>{setOpen(false);setError('');}}>Cancelar</button><button type="submit" className="p-btn p-primary" disabled={saving}>{saving?'Guardando…':'Guardar'}</button></div>
  </form>;
}
